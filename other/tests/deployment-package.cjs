const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {stage}=require('../scripts/stage-deployment.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dma-package-'));
function write(file,value='fixture'){const full=path.join(root,file);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,value);}
try{
 for(const file of ['published/DmaPortal.Api.dll','published/appsettings.json','published/appsettings.Development.json','published/appsettings.Local.json','published/DmaPortal.Api.pdb','published/wwwroot/old.html','frontend/client/dist/index.html','frontend/client/dist/assets/app.js','backend/server/dist/index.js','backend/server/package.json','backend/server/package-lock.json','other/scripts/productionPreflight.cjs','other/docs/AZURE_DEPLOYMENT.md','frontend/client/node_modules/deep/development.js','backend/server/node_modules/ignored.js'])write(file);
 const out=path.join(root,'out');stage(root,path.join(root,'published'),out);
 for(const file of ['api/DmaPortal.Api.dll','api/wwwroot/index.html','compat/dist/index.js','compat/package-lock.json','checks/productionPreflight.cjs','DEPLOYMENT.md','manifest.json'])assert(fs.existsSync(path.join(out,file)),file);
 for(const file of ['api/appsettings.Development.json','api/appsettings.Local.json','api/DmaPortal.Api.pdb','api/wwwroot/old.html','compat/node_modules'])assert(!fs.existsSync(path.join(out,file)),file);
 const manifest=JSON.parse(fs.readFileSync(path.join(out,'manifest.json'),'utf8'));assert(manifest.files.every(file=>/^[a-f\d]{64}$/.test(file.sha256)&&!file.path.includes('node_modules')));
 assert.throws(()=>stage(root,path.join(root,'published'),out),/must be empty/);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('Passed: curated runtime package, fresh frontend, excluded local/development state, manifest checksums and overwrite guard.');
