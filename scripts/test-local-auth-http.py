"""Validate the local SQL launch authentication profile without contacting SQL."""
import json,os,pathlib,subprocess,time,urllib.request,urllib.error
root=pathlib.Path(__file__).resolve().parents[1]
env=dict(os.environ,ASPNETCORE_ENVIRONMENT='Development',ASPNETCORE_URLS='http://127.0.0.1:4402',Authentication__Mode='Local',Authentication__DemoEnabled='false',Authentication__SuperAdmin__InitialPassword='Local-profile-test-password!',Legacy__Enabled='false',Reporting__DataSource='Demo')
process=subprocess.Popen([os.environ.get('DOTNET_COMMAND','dotnet'),str(root/'backend/DmaPortal.Api/bin/Release/net10.0/DmaPortal.Api.dll')],cwd=root/'backend/DmaPortal.Api',env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def request(path,body=None,token=None):
 headers={'Content-Type':'application/json'}
 if path=='/api/auth/admin-login':headers.update({'Origin':'http://127.0.0.1:4402','X-DMA-Admin-Login':'1'})
 if token:headers['Authorization']='Bearer '+token
 req=urllib.request.Request('http://127.0.0.1:4402'+path,headers=headers,data=None if body is None else json.dumps(body).encode())
 try:
  with urllib.request.urlopen(req,timeout=10) as r:return r.status,json.loads(r.read())
 except urllib.error.HTTPError as e:return e.code,{}
try:
 for _ in range(150):
  if process.poll() is not None:raise RuntimeError('Local profile startup failed')
  try:
   if request('/api/health')[0]==200:break
  except OSError:pass
  time.sleep(.2)
 else:raise RuntimeError('Startup timed out')
 assert request('/api/auth/config')[1]['mode']=='local'
 assert request('/api/auth/dev-login',{'email':'admin@dma.local'})[0]==404
 assert request('/api/auth/users')[0]==404
 assert request('/api/admin/users')[0]==401
 status,login=request('/api/auth/admin-login',{'username':'superadmin','password':'Local-profile-test-password!'})
 assert status==200 and login['user']['isSuperAdmin']
 assert request('/api/admin/users',token=login['token'])[0]==200
 print('Passed: local-only startup without OIDC, no demo-user login and authorized super-admin access.')
finally:
 process.terminate()
 try:process.wait(timeout=10)
 except subprocess.TimeoutExpired:process.kill();process.wait()
