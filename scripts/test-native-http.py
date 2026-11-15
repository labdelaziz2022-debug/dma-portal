"""Real HTTP checks against the compiled ASP.NET Core API; no live SQL required."""
import json, os, pathlib, subprocess, time, urllib.request, urllib.error
root=pathlib.Path(__file__).resolve().parents[1]
command=[os.environ.get('DOTNET_COMMAND','dotnet'),str(root/'backend/DmaPortal.Api/bin/Release/net10.0/DmaPortal.Api.dll')]
env=dict(os.environ,ASPNETCORE_ENVIRONMENT='Development',ASPNETCORE_URLS='http://127.0.0.1:4400',Authentication__DemoSecret='http-test-secret-abcdefghijklmnopqrstuvwxyz',Legacy__Enabled='false',Reporting__DataSource='Demo',Authentication__SuperAdmin__InitialPassword='HTTP-test-only-long-password!')
process=subprocess.Popen(command,cwd=root/"backend/DmaPortal.Api",env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
base='http://127.0.0.1:4400'
def protected_headers(headers):
 assert headers.get('X-Content-Type-Options')=='nosniff'
 assert headers.get('X-Frame-Options')=='DENY'
 assert headers.get('Referrer-Policy')=='no-referrer'
 assert headers.get('Cache-Control')=='no-store'
def request(path,method='GET',body=None,token=None,credential_headers=True):
 headers={'Content-Type':'application/json'}
 if path=='/api/auth/admin-login' and credential_headers:
  headers.update({'Origin':base,'X-DMA-Admin-Login':'1'})
 if token: headers['Authorization']='Bearer '+token
 req=urllib.request.Request(base+path,data=None if body is None else json.dumps(body).encode(),method=method,headers=headers)
 try:
  with urllib.request.urlopen(req,timeout=10) as response:
   protected_headers(response.headers)
   return response.status,json.loads(response.read()) if response.status!=204 else {}
 except urllib.error.HTTPError as error:
  protected_headers(error.headers)
  raw=error.read()
  try: parsed=json.loads(raw) if raw else {}
  except ValueError: raise RuntimeError(raw.decode(errors="replace"))
  return error.code,parsed
try:
 for _ in range(150):
  if process.poll() is not None: raise RuntimeError('API startup failed')
  try:
   if request('/api/health')[0]==200: break
  except OSError: pass
  time.sleep(.2)
 else: raise RuntimeError('API startup timeout')
 assert request('/api/screens/orders')[0]==401
 status,login=request('/api/auth/dev-login','POST',{'email':'admin@dma.local'})
 assert status==200; token=login['token']
 assert request('/api/auth/me',token=token)[1]['user']['id']=='u-admin'
 rows=[]
 for page in [1,2,3]:
  status,response=request(f'/api/screens/orders?page={page}&pageSize=5&sortKey=quantity&sortDirection=asc',token=token)
  assert status==200; assert response['totalCount']==240; rows+=response['data']
 assert len(rows)==15 and [r['quantity'] for r in rows]==sorted(r['quantity'] for r in rows)
 assert all(r['bloombergCode']=='DEMO EY Equity' for r in rows)
 assert request('/api/screens/orders?fromUtc=2026-10-01&toUtc=2026-10-09',token=token)[0]==400
 assert request('/api/screens/orders',token=token+'x')[0]==401
 status,settings=request('/api/screens/user-settings','PUT',{'savedViews':[{'id':'test','path':'/orders'}]},token)
 assert status==200 and settings['data'][0]['savedViews'][0]['path']=='/orders'
 assert request('/api/screens/user-settings','PUT',{'savedViews':[{'path':'//evil.test'}]},token)[0]==400
 assert request('/api/screens/user-settings',token=token)[1]['data'][0]['savedViews'][0]['path']=='/orders'
 _,member=request('/api/auth/dev-login','POST',{'email':'brokerage.support@dma.local'})
 assert request('/api/screens/orders',token=member['token'])[0]==403
 assert request('/api/screens/user-settings',token=member['token'])[1]['data'][0]['savedViews']==[]
 assert request('/api/screens/monitoring/cards',token=token)[0]==503
 assert request('/api/screens/market-readiness')[0]==401
 status,readiness=request('/api/screens/market-readiness',token=token)
 assert status==200 and [m['marketId'] for m in readiness['data']]==[1,3,4,9,14,7,11,10]
 assert all(m['phase']=='unknown' and m['revision']=='0' for m in readiness['data'])
 update={'phase':'open','session':'pass','reference':'pending','routing':'pass','notes':'Verified session status','revision':'0'}
 status,confirmed=request('/api/screens/market-readiness/9','PUT',update,token)
 assert status==200 and confirmed['data'][0]['updatedBy']=='DMA Admin' and confirmed['data'][0]['phase']=='open'
 assert request('/api/screens/market-readiness/9','PUT',update,token)[0]==409
 latest=confirmed['data'][0]['revision']
 assert request('/api/screens/market-readiness/9','PUT',{**update,'revision':latest,'phase':'invented'},token)[0]==400
 assert request('/api/screens/market-readiness/9','PUT',{**update,'revision':latest},member['token'])[0]==403
 assert request('/api/screens/market-readiness',token=member['token'])[1]['data'][3]['phase']=='open'
 _,et=request('/api/auth/dev-login','POST',{'email':'et.member@dma.local'})
 assert request('/api/screens/market-readiness/9','PUT',{**update,'revision':latest,'phase':'auction'},et['token'])[0]==200
 assert request('/api/screens/market-readiness/999','PUT',update,token)[0]==400
 assert request('/api/screens/market-schedules')[0]==401
 status,schedules=request('/api/screens/market-schedules',token=token)
 assert status==200 and schedules['canEdit'] and len(schedules['data'])==8
 schedule=schedules['data'][0]
 assert request('/api/screens/market-schedules',token=member['token'])[1]['canEdit']==False
 assert request('/api/screens/market-schedules/1','PUT',schedule,member['token'])[0]==403
 assert request('/api/screens/market-schedules/1','PUT',{**schedule,'tradingDays':[]},token)[0]==400
 assert request('/api/screens/market-schedules/1','PUT',{**schedule,'phases':None},token)[0]==400
 assert request('/api/screens/market-schedules/1','PUT',{**schedule,'sourceUrl':'javascript:alert(1)'},token)[0]==400
 status,saved=request('/api/screens/market-schedules/1','PUT',{**schedule,'notes':'Edited timetable','updatedBy':'Spoofed'},token)
 assert status==200 and saved['data'][0]['updatedBy']=='DMA Admin'
 assert request('/api/screens/market-schedules/1','PUT',schedule,token)[0]==409
 assert request('/api/screens/market-schedules',token=member['token'])[1]['data'][0]['notes']=='Edited timetable'
 assert request('/api/screens/market-schedules/1','PUT',saved['data'][0],et['token'])[0]==200
 print('Passed: schedule HTTP auth, shared edits, role permissions, invalid input, trusted actor stamping and revision conflicts.')
 assert request('/api/admin/users')[0]==401
 assert request('/api/admin/users',token=token)[0]==403
 assert request('/api/auth/admin-login','POST',{'username':'superadmin','password':'incorrect'},credential_headers=False)[0]==403
 assert request('/api/auth/admin-login','POST',{'username':'superadmin','password':'incorrect'})[0]==401
 status,super_login=request('/api/auth/admin-login','POST',{'username':'superadmin','password':'HTTP-test-only-long-password!'})
 assert status==200 and super_login['user']['isSuperAdmin']
 super_token=super_login['token']
 assert request('/api/auth/me',token=super_token)[1]['user']['isSuperAdmin']
 assert request('/api/admin/desks',token=token)[0]==403
 assert request('/api/admin/desks')[0]==401
 assert len(request('/api/admin/desks',token=super_token)[1]['desks'])==3
 status,desk=request('/api/admin/desks','POST',{'name':'Operations desk','scopes':['egypt'],'revision':''},super_token)
 assert status==200
 assert request('/api/admin/desks/'+desk['id'],'PUT',{'name':'Updated desk','scopes':['gcc'],'revision':'stale'},super_token)[0]==409
 assert request('/api/admin/desks/'+desk['id']+'?revision='+desk['revision'],'DELETE',token=super_token)[0]==204
 new_user={'username':'alice@company.test','displayName':'Alice Test','role':'et_member','desks':['egypt'],'canRevealNin':False,'enabled':True,'revision':''}
 status,created=request('/api/admin/users','POST',new_user,super_token)
 assert status==200 and created['subject'] is None
 assert request('/api/admin/users','POST',new_user,super_token)[0]==409
 assert request('/api/admin/users','POST',{**new_user,'username':'other','role':'admin'},super_token)[0]==400
 assert request('/api/admin/users/'+created['id'],'PUT',{**new_user,'revision':'stale'},super_token)[0]==409
 assert request('/api/admin/users/'+created['id'],'PUT',{**new_user,'revision':created['revision'],'enabled':False},super_token)[0]==200
 assert request('/api/auth/admin-password','POST',{'currentPassword':'HTTP-test-only-long-password!','newPassword':'HTTP-new-long-password!'},super_token)[0]==204
 assert request('/api/admin/users',token=super_token)[0]==401
 status,relogin=request('/api/auth/admin-login','POST',{'username':'superadmin','password':'HTTP-new-long-password!'})
 assert status==200
 assert request('/api/auth/logout','POST',{},relogin['token'])[0]==204
 assert request('/api/auth/me',token=relogin['token'])[0]==401
 print('Passed: super-admin HTTP login, account CRUD restrictions, duplicate/stale writes, password rotation and logout revocation.')
 assert request('/api/auth/windows-login','POST',{})[0]==404
 assert request('/api/not-a-route',token=token)[0]==404
 print('Passed: native HTTP auth, cross-page sorting, Bloomberg display, range guard, per-user settings isolation, invalid-write rollback, permissions, shared market phases, stale-write rejection and explicit unmigrated endpoint response.')
finally:
 process.terminate()
 try: process.wait(timeout=10)
 except subprocess.TimeoutExpired: process.kill(); process.wait()
