const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
function stage(root,published,output){
 for(const file of [path.join(published,'DmaPortal.Api.dll'),path.join(root,'frontend/client/dist/index.html'),path.join(root,'backend/server/dist/index.js')])if(!fs.existsSync(file))throw Error(`Build output is missing: ${path.relative(root,file)}`);
 if(fs.existsSync(output)&&fs.readdirSync(output).length)throw Error('Deployment output must be empty; use a fresh staging directory.');
 fs.mkdirSync(output,{recursive:true});
 fs.cpSync(published,path.join(output,'api'),{recursive:true,filter:file=>{const relative=path.relative(published,file),name=path.basename(file);return !relative.split(path.sep).includes('wwwroot')&&!name.endsWith('.pdb')&&!(name.startsWith('appsettings.')&&name!=='appsettings.json')&&name!=='web.config';}});
 fs.cpSync(path.join(root,'frontend/client/dist'),path.join(output,'api/wwwroot'),{recursive:true});
 fs.mkdirSync(path.join(output,'compat'),{recursive:true});
 for(const file of ['package.json','package-lock.json'])fs.copyFileSync(path.join(root,'backend/server',file),path.join(output,'compat',file));
 fs.cpSync(path.join(root,'backend/server/dist'),path.join(output,'compat/dist'),{recursive:true});
 fs.mkdirSync(path.join(output,'checks'),{recursive:true});
 fs.copyFileSync(path.join(root,'other/scripts/productionPreflight.cjs'),path.join(output,'checks/productionPreflight.cjs'));
 fs.copyFileSync(path.join(root,'other/docs/AZURE_DEPLOYMENT.md'),path.join(output,'DEPLOYMENT.md'));
 // This template contains no placeholders/secrets that override protected host settings.
 fs.writeFileSync(path.join(output,'api/web.config'),'<?xml version="1.0" encoding="utf-8"?>\n<configuration><location path="." inheritInChildApplications="false"><system.webServer><handlers><add name="aspNetCore" path="*" verb="*" modules="AspNetCoreModuleV2" resourceType="Unspecified" /></handlers><aspNetCore processPath="dotnet" arguments=".\\DmaPortal.Api.dll" hostingModel="inprocess" stdoutLogEnabled="false" /></system.webServer></location></configuration>\n');
 const files=[];
 function walk(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isSymbolicLink())throw Error('Deployment output must not contain symbolic links.');if(entry.isDirectory())walk(file);else{const relative=path.relative(output,file).split(path.sep).join('/');if(relative.split('/').includes('node_modules')||/(^|\/)\.env(?:\.|$)|\.(?:log|tsbuildinfo)$/.test(relative))throw Error(`Unexpected private/development file in package: ${relative}`);files.push({path:relative,sha256:crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')});}}}
 walk(output);files.sort((a,b)=>a.path.localeCompare(b.path));
 const commit=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
 const state=spawnSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'});
 fs.writeFileSync(path.join(output,'manifest.json'),JSON.stringify({target:'Windows x64 / IIS with local compatibility service',commit:commit.status===0?commit.stdout.trim():null,sourceState:state.status===0?(state.stdout.trim()?'working-tree-changes':'clean'):'unknown',nodeDependencies:'Install on Windows with npm ci --omit=dev in compat; node_modules intentionally excluded.',files},null,2)+'\n');
 return files.length;
}
if(require.main===module){try{const root=path.resolve(__dirname, '../..');console.log(`Staged ${stage(root,path.join(root,'artifacts/api-build'),path.join(root,'artifacts/EFG-ET-Portal'))} runtime files. See artifacts/EFG-ET-Portal/DEPLOYMENT.md.`);}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={stage};
