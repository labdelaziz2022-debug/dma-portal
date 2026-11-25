const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {stage}=require('../scripts/stage-service.cjs');
const base=fs.mkdtempSync(path.join(os.tmpdir(),'dma-service-package-'));
try{
 const names=['frontend','backend'];
 const tracked=names.flatMap(service=>[
  'README.md','deploy/Dockerfile','deploy/render.cjs','deploy/preflight.cjs','deploy/inventory.example.json',
  ...(service==='frontend'?['deploy/app.config.json','deploy/app.config.defaults.json']:['deploy/appsettings.Openshift.json'])
 ].map(file=>service+'/'+file));
 for(const file of tracked){
  const location=path.join(base,'source',file);
  fs.mkdirSync(path.dirname(location),{recursive:true});
  fs.writeFileSync(location,file);
 }
 for(const service of names){
  const out=path.join(base,'out',service);
  const files=stage(path.join(base,'source'),out,service,tracked,'reviewed-sha');
  const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));
  assert.equal(manifest.service,service);
  assert.equal(manifest.sourceCommit,'reviewed-sha');
  assert.equal(files.length,service==='frontend'?7:6);
  assert.equal(manifest.files.find(file=>file.path==='README.md').sha256,crypto.createHash('sha256').update(service+'/README.md').digest('hex'));
  assert(!fs.existsSync(path.join(out,'frontend'))&&!fs.existsSync(path.join(out,'backend')));
  assert.throws(()=>stage(path.join(base,'source'),out,service,tracked,'reviewed-sha'),/empty/);
 }
 assert.throws(()=>stage(path.join(base,'source'),path.join(base,'secret'),'backend',[...tracked,'backend/deploy/production.keytab'],'reviewed-sha'),/Private/);
}finally{fs.rmSync(base,{recursive:true,force:true});}
console.log('Passed: independent service packages, commit and hashes, private input rejection and clean output.');
