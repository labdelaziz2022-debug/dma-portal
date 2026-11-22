"""Verify ASP.NET Core-to-Node compatibility without a live SQL database."""
import json,os,pathlib,subprocess,tempfile,time,urllib.request,urllib.error
root=pathlib.Path(__file__).resolve().parents[2]; secret='bridge-test-signing-key-abcdefghijklmnopqrstuvwxyz'
processes=[]
with tempfile.TemporaryDirectory(prefix='dma-bridge-') as temporary:
 env=dict(os.environ,SESSION_SIGNING_SECRET=secret,GATEWAY_SIGNING_SECRET=secret,NODE_ENV='development',PORT='4491',HOST='127.0.0.1',ORDERS_DATA_SOURCE='mock',TRADE_ANALYSIS_DATA_SOURCE='mock',STREAM_ANALYSIS_DATA_SOURCE='mock',TEAM_TASKS_FILE=temporary+'/tasks.json',USER_SETTINGS_FILE=temporary+'/settings.json',MONITORING_STATE_FILE=temporary+'/monitoring.json',PORTAL_API_STATE_FILE=temporary+'/portal-apis.json',PORTAL_API_ALLOWED_HOSTS='')
 processes.append(subprocess.Popen(['node','dist/index.js'],cwd=root/'backend/server',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL))
 env=dict(os.environ,ASPNETCORE_ENVIRONMENT='Development',ASPNETCORE_URLS='http://127.0.0.1:4490',Authentication__DemoSecret=secret,Legacy__Enabled='true',Legacy__GatewaySecret=secret,Authentication__SuperAdmin__InitialPassword='Bridge-test-only-password!',Legacy__BaseUrl='http://127.0.0.1:4491',Migration__NativeOrders='false',Reporting__DataSource='Demo')
 processes.append(subprocess.Popen([os.environ.get('DOTNET_COMMAND','dotnet'),str(root/'backend/DmaPortal.Api/bin/Release/net10.0/DmaPortal.Api.dll')],cwd=root/'backend/DmaPortal.Api',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL))
 def request(path,token=None,body=None,method='GET'):
  headers={'Content-Type':'application/json'}
  if path=='/api/auth/admin-login':headers.update({'Origin':'http://127.0.0.1:4490','X-DMA-Admin-Login':'1'})
  if token:headers['Authorization']='Bearer '+token
  req=urllib.request.Request('http://127.0.0.1:4490'+path,headers=headers,data=None if body is None else json.dumps(body).encode(),method=method)
  try:
   with urllib.request.urlopen(req,timeout=15) as res:return res.status,json.loads(res.read())
  except urllib.error.HTTPError as error:
   body=error.read();return error.code,json.loads(body) if body else {}
 try:
  for _ in range(150):
   if any(p.poll() is not None for p in processes):raise RuntimeError('Compatibility startup failed')
   try:
    if request('/health/ready')[0]==200:break
   except OSError:pass
   time.sleep(.2)
  else:raise RuntimeError('Compatibility startup timed out')
  _,login=request('/api/auth/dev-login',body={'email':'admin@dma.local'},method='POST');token=login['token']
  assert request('/api/screens/monitoring/cards',token)[0]==200
  api_settings=request('/api/screens/portal-apis',token)
  assert api_settings[0]==200 and len(api_settings[1]['data'])==3,api_settings
  assert all(not item['enabled'] and not item['url'] for item in api_settings[1]['data'])
  endpoint={**api_settings[1]['data'][0],'url':'https://reports.internal/OrderFIXMessages'}
  saved_api=request('/api/screens/portal-apis/order-fix-messages',token,endpoint,'PUT')
  assert saved_api[0]==200 and saved_api[1]['data']['revision']==1,saved_api
  assert request('/api/screens/monitoring/api-rejected-orders',token)[1]['configured'] is False

  events_response=request('/api/screens/monitoring/events',token);assert events_response[0]==200,events_response
  scope_response=request('/api/screens/orders/scope',token);assert scope_response[0]==200,scope_response
  rows=[]
  for page in [1,2]:
   status,response=request(f'/api/screens/orders?source=today&page={page}&pageSize=5&sortKey=quantity&sortDirection=asc',token)
   assert status==200;rows+=response['data']
  assert len(rows)>5 and [r['quantity'] for r in rows]==sorted(r['quantity'] for r in rows)
  assert request('/api/screens/user-settings',token,{'savedViews':[{'path':'/orders'}]},'PUT')[0]==200
  assert request('/api/screens/user-settings',token)[1]['data'][0]['savedViews'][0]['path']=='/orders'
  _,member=request('/api/auth/dev-login',body={'email':'brokerage.support@dma.local'},method='POST')
  assert request('/api/screens/orders',member['token'])[0]==403
  assert request('/api/screens/access-control/role-matrix',member['token'])[0]==403
  assert request('/api/screens/portal-apis',member['token'])[0]==403
  assert request('/api/screens/tasks',token)[0]==200
  _,super_login=request('/api/auth/admin-login',body={'username':'admin','password':'Bridge-test-only-password!'},method='POST')
  super_token=super_login['token']
  assert request('/api/screens/access-control/database/connection',token)[0]==403
  assert request('/api/screens/access-control/database/connection',super_token)[0]==400
  assert request('/api/screens/monitoring/cards',super_token)[0]==200
  assert request('/api/screens/access-control/role-matrix',super_token)[0]==200
  assert request('/api/screens/orders?source=today&pageSize=5',super_token)[0]==200
  reference=request('/api/screens/tasks/reference',super_token)
  assert reference[0]==200 and reference[1]['data'][0]['teamMembers'][0]['id']=='local-superadmin'
  task={'title':'Managed reminder test','description':'','assignee':'Super administrator','status':'todo','priority':'normal','dueAtUtc':None,'followUp':{'mode':'hourly','audience':'user','userId':'local-superadmin','hours':1,'atUtc':None}}
  created=request('/api/screens/tasks',super_token,task,'POST')
  assert created[0]==201,created
  assert created[1]['data'][0]['createdById']=='local-superadmin'
  assert request('/api/screens/tasks',super_token,{**task,'followUp':{**task['followUp'],'userId':'u-admin'}},'POST')[0]==400
  print('Passed: real super-admin session forwarded to compatibility screens without demo identity mapping.')
  print('Passed: bridged cards/events, Orders scope, global mock sorting, native settings and legacy permission enforcement.')
 finally:
  for process in processes:process.terminate()
  for process in processes:
   try:process.wait(timeout=10)
   except subprocess.TimeoutExpired:process.kill();process.wait()
