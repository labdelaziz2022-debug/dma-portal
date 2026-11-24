"""Isolated Docker TLS/proxy smoke; synthetic certificates/API, no SQL/AD/trading calls."""
import json, os, pathlib, shutil, subprocess, sys, tempfile, time, uuid
image=sys.argv[1] if len(sys.argv)>1 else 'dma-portal-frontend:ci'
prefix='efg-split-'+uuid.uuid4().hex[:10];network=prefix+'-net';volume=prefix+'-tls';fixture_image=prefix+'-fixture';containers=[]
def run(*args,check=True):return subprocess.run(args,check=check,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
with tempfile.TemporaryDirectory(prefix='efg-split-proxy-') as folder:
 root=pathlib.Path(folder);context=root/'fixture';context.mkdir()
 try:
  run('openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=EFG isolated UAT smoke CA','-keyout',str(root/'ca.key'),'-out',str(context/'ca.crt'))
  run('openssl','req','-newkey','rsa:2048','-nodes','-subj','/CN=portal.split.test','-keyout',str(context/'tls.key'),'-out',str(root/'server.csr'))
  (root/'server.ext').write_text('subjectAltName=DNS:portal.split.test\nextendedKeyUsage=serverAuth\n')
  run('openssl','x509','-req','-days','1','-in',str(root/'server.csr'),'-CA',str(context/'ca.crt'),'-CAkey',str(root/'ca.key'),'-CAcreateserial','-out',str(context/'tls.crt'),'-extfile',str(root/'server.ext'))
  (context/'server.js').write_text("const fs=require('node:fs'),https=require('node:https');https.createServer({key:fs.readFileSync('/fixture/tls.key'),cert:fs.readFileSync('/fixture/tls.crt')},(req,res)=>{res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');if(req.url==='/health/ready')return res.end(JSON.stringify({status:'ready'}));if(req.url!=='/api/echo'){res.statusCode=404;return res.end(JSON.stringify({error:'fixture missing'}));}res.end(JSON.stringify({host:req.headers.host,origin:req.headers.origin,marker:req.headers['x-dma-portal-login'],authorized:req.headers.authorization==='Bearer isolated-smoke',path:req.url}));}).listen(8443,'0.0.0.0');")
  (context/'Dockerfile').write_text('FROM node:22-bookworm-slim\nWORKDIR /fixture\nCOPY --chmod=644 . /fixture/\nUSER 1001230000:0\nENTRYPOINT ["node","/fixture/server.js"]\n')
  run('docker','build','-t',fixture_image,str(context));run('docker','network','create',network);run('docker','volume','create',volume)
  # Only synthetic leaf material enters this private temporary Docker volume.
  copy="const fs=require('node:fs');for(const name of ['tls.crt','tls.key','ca.crt']){fs.copyFileSync('/fixture/'+name,'/out/'+name);fs.chmodSync('/out/'+name,0o440)}"
  run('docker','run','--rm','--read-only','--network','none','--user','0:0','--cap-drop','ALL','--mount',f'type=volume,src={volume},dst=/out','--entrypoint','node',fixture_image,'-e',copy)
  backend=run('docker','run','-d','--read-only','--user','1001230000:0','--cap-drop','ALL','--security-opt','no-new-privileges','--network',network,'--network-alias','dma-portal-backend',fixture_image).stdout.strip();containers.append(backend)
  # CA directory uses the production file name while sharing a synthetic volume.
  rename="const fs=require('node:fs');fs.copyFileSync('/out/ca.crt','/out/ca-bundle.crt');fs.chmodSync('/out/ca-bundle.crt',0o440)"
  run('docker','run','--rm','--read-only','--network','none','--user','0:0','--cap-drop','ALL','--mount',f'type=volume,src={volume},dst=/out','--entrypoint','node',fixture_image,'-e',rename)
  def frontend(tls_name):
   cid=run('docker','run','-d','--read-only','--memory','256m','--cpus','0.5','--pids-limit','64','--user','1001230000:0','--cap-drop','ALL','--security-opt','no-new-privileges','--tmpfs','/tmp:uid=1001230000,gid=0,mode=0700','--network',network,'-p','127.0.0.1::8443','--mount',f'type=volume,src={volume},dst=/etc/portal-tls,readonly','--mount',f'type=volume,src={volume},dst=/etc/company-ca,readonly','-e','PORTAL_PUBLIC_HOST=portal.split.test','-e','PORTAL_BACKEND_HOST=dma-portal-backend','-e','PORTAL_BACKEND_TLS_NAME='+tls_name,image).stdout.strip();containers.append(cid)
   binding=run('docker','port',cid,'8443/tcp',check=False)
   if binding.returncode:raise RuntimeError('Isolated frontend startup failed: '+run('docker','logs',cid,check=False).stderr)
   port=binding.stdout.strip().rsplit(':',1)[1]
   return cid,port
  def request(port,path,headers=()):
   args=['curl','--noproxy','*','--silent','--show-error','--max-time','10','--cacert',str(context/'ca.crt'),'--resolve',f'portal.split.test:{port}:127.0.0.1','-D',str(root/'headers'),'-o',str(root/'body'),'-w','%{http_code}']
   for header in headers:args+=['-H',header]
   result=run(*args,f'https://portal.split.test:{port}{path}',check=False)
   return int(result.stdout) if result.returncode==0 and result.stdout.isdigit() else 0,(root/'body').read_text() if (root/'body').exists() else '',(root/'headers').read_text() if (root/'headers').exists() else ''
  cid,port=frontend('portal.split.test')
  for _ in range(40):
   if request(port,'/frontend-health')[0]==200:break
   time.sleep(.2)
  else:raise RuntimeError('Frontend did not start under an arbitrary UID/read-only root.')
  assert request(port,'/health/ready')[0]==200
  status,body,headers=request(port,'/api/echo',('Origin: https://portal.split.test','X-DMA-Portal-Login: 1','Authorization: Bearer isolated-smoke'))
  assert status==200;report=json.loads(body);assert report['host']=='portal.split.test' and report['origin']=='https://portal.split.test' and report['marker']=='1' and report['authorized'];assert 'no-store' in headers.lower()
  status,body,headers=request(port,'/orders');assert status==200 and 'text/html' in headers.lower();assert 'content-security-policy:' in headers.lower() and 'x-frame-options: DENY'.lower() in headers.lower()
  status,body,headers=request(port,'/app.config.json');assert status==200 and json.loads(body)=={'apiBaseUrl':'','requestTimeoutMs':180000};assert 'no-store' in headers.lower()
  assert request(port,'/assets/does-not-exist.js')[0]==404;assert request(port,'/api/not-a-spa')[0]==404
  assert request(port,'/',('Host: unexpected.split.test',))[0]==421
  bad,bad_port=frontend('wrong.split.test')
  for _ in range(40):
   if request(bad_port,'/frontend-health')[0]==200:break
   time.sleep(.2)
  assert request(bad_port,'/api/echo')[0]==502,'Backend certificate-name validation must remain enabled.'
  malformed=run('docker','run','--rm','--read-only','--network','none','--user','1001230000:0','--tmpfs','/tmp','-e','PORTAL_PUBLIC_HOST=bad;injected',image,check=False);assert malformed.returncode!=0
  print('Passed: non-root read-only frontend, verified upstream TLS, same-origin Host/Origin/auth marker, API-versus-SPA routing, security headers, readiness and invalid-host/certificate rejection.')
 finally:
  for container in reversed(containers):run('docker','rm','-f',container,check=False)
  run('docker','network','rm',network,check=False);run('docker','volume','rm',volume,check=False);run('docker','image','rm','-f',fixture_image,check=False)
