const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {stage,selected,common}=require('../scripts/stage-split-deployment.cjs');
assert(selected('frontend','client/src/App.tsx'));assert(!selected('frontend','backend/DmaPortal.Api/Program.cs'));assert(!selected('frontend','server/src/index.ts'));assert(!selected('frontend','client/e2e/portal-shell.spec.ts'));
assert(!selected('backend','server/data/.gitkeep'));assert(selected('backend','backend/DmaPortal.Api/Program.cs'));assert(selected('backend','server/src/index.ts'));assert(!selected('backend','client/src/App.tsx'));
const root=fs.mkdtempSync(path.join(os.tmpdir(),'split-package-test-'));
try{
 const tracked=[...common,'frontend/README.md','frontend/Dockerfile','client/package.json','client/src/App.tsx','backend/README.md','backend/Dockerfile','backend/DmaPortal.Api/Program.cs','server/src/index.ts','Dockerfile.compat','deploy/install-odbc.sh','deploy/kerberos-ticket.sh'];
 for(const file of tracked){fs.mkdirSync(path.dirname(path.join(root,file)),{recursive:true});fs.writeFileSync(path.join(root,file),'fixture '+file);}
 for(const component of ['frontend','backend']){const out=path.join(root,'out',component);const files=stage(root,out,component,tracked,'reviewed-sha');const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json')));assert.equal(manifest.sourceCommit,'reviewed-sha');for(const item of manifest.files)assert.equal(item.sha256,crypto.createHash('sha256').update(fs.readFileSync(path.join(out,item.path))).digest('hex'));assert(files.includes('README.md'));assert(!files.some(file=>component==='frontend'?file.startsWith('backend/')||file.startsWith('server/'):file.startsWith('client/')));assert.throws(()=>stage(root,out,component,tracked,'sha'),/empty/);}
 const bad='client/node_modules/private.js';fs.mkdirSync(path.dirname(path.join(root,bad)),{recursive:true});fs.writeFileSync(path.join(root,bad),'bad');assert.throws(()=>stage(root,path.join(root,'unsafe'),'frontend',[...tracked,bad],'sha'),/private|dependency/);
 const key='frontend/tls.key';fs.writeFileSync(path.join(root,key),'fixture private key');assert.throws(()=>stage(root,path.join(root,'private'),'frontend',[...tracked,key],'sha'),/private/);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('Passed: independently buildable frontend/backend selections, source manifests/hashes, no opposite-side source and rejection of dependency/private paths or nonempty staging folders.');
