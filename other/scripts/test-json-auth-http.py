"""Isolated JSON-backed account/settings restart test; no AD, SQL or trading calls."""
import json, os, pathlib, subprocess, tempfile, time, urllib.request, urllib.error
root=pathlib.Path(__file__).resolve().parents[2]
base='http://127.0.0.1:4492'
with tempfile.TemporaryDirectory(prefix='portal-json-http-') as folder:
 env=dict(os.environ,ASPNETCORE_ENVIRONMENT='Development',ASPNETCORE_URLS=base,Authentication__Mode='Local',Authentication__DemoEnabled='false',Authentication__SuperAdmin__Username='admin',Authentication__SuperAdmin__InitialPassword='admin123',Authentication__SuperAdmin__AllowLocalTestPassword='true',Legacy__Enabled='false',Reporting__DataSource='Demo',Portal__StateDirectory=folder,Portal__ServeFrontend='false')
 def start():
  process=subprocess.Popen([os.environ.get('DOTNET_COMMAND','dotnet'),str(root/'backend/DmaPortal.Api/bin/Release/net10.0/DmaPortal.Api.dll')],cwd=root/'backend/DmaPortal.Api',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
  for _ in range(100):
   if process.poll() is not None:raise RuntimeError('JSON profile startup failed')
   try:
    if request('/health/ready')[0]==200:return process
   except OSError:pass
   time.sleep(.1)
  process.terminate();raise RuntimeError('Startup timed out')
 def request(path,method='GET',body=None,token=None,marker=True):
  headers={'Content-Type':'application/json','Origin':base}
  if marker:headers['X-DMA-Portal-Login']='1'
  if token:headers['Authorization']='Bearer '+token
  req=urllib.request.Request(base+path,method=method,headers=headers,data=None if body is None else json.dumps(body).encode())
  try:
   with urllib.request.urlopen(req,timeout=15) as response:return response.status,json.loads(response.read())
  except urllib.error.HTTPError as error:return error.code,json.loads(error.read())
 credentials={'username':'admin','password':'admin123'}
 process=start()
 try:
  try:
   urllib.request.urlopen(base+'/orders',timeout=10)
   raise AssertionError('Backend-only profile unexpectedly served a SPA route')
  except urllib.error.HTTPError as error:assert error.code==404
  assert request('/api/auth/portal-login','POST',credentials,marker=False)[0]==403
  status,session=request('/api/auth/portal-login','POST',credentials);assert status==200 and session['user']['isSuperAdmin'];token=session['token']
  assert request('/api/auth/portal-login','POST',{'username':'admin','password':'incorrect'})[0]==401
  assert request('/api/auth/portal-login','POST',{'username':'DOMAIN\\person','password':'not-a-real-password'})[0]==400
  status,desk=request('/api/admin/desks','POST',{'name':'Persistent operations','scopes':['egypt'],'revision':''},token);assert status==200
  assert request('/api/screens/user-settings','PUT',{'monitoringView':{'search':'persistent-filter'}},token)[0]==200
  process.terminate();process.wait(timeout=15)
  process=start()
  assert request('/api/auth/me',token=token)[1]['user']['isSuperAdmin']
  assert any(item['id']==desk['id'] for item in request('/api/admin/desks',token=token)[1]['desks'])
  assert request('/api/screens/user-settings',token=token)[1]['data'][0]['monitoringView']['search']=='persistent-filter'
  account_file=pathlib.Path(folder)/'accounts.json';state=account_file.read_text();assert 'admin123' not in state and token not in state
  assert request('/api/auth/portal-login','POST',credentials)[0]==200
  print('Passed: unified admin form endpoint, same-origin marker, wrong-password rejection, JSON-backed accounts/desks/filter persistence and opaque-session restart without plaintext credentials.')
 finally:
  process.terminate();process.wait(timeout=15)
