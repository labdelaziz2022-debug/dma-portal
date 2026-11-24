const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const common=['.dockerignore','other/deploy/build-with-ca.sh','other/deploy/split/inventory.example.json','other/deploy/split/app.config.json','other/deploy/split/appsettings.Openshift.json','other/deploy/split/frontend.yaml','other/deploy/split/backend.yaml','other/scripts/render-openshift.cjs','other/scripts/render-openshift-split.cjs','other/scripts/openshift-preflight.cjs','other/scripts/openshift-split-preflight.cjs','other/scripts/security-report-gate.cjs','other/docs/OPENSHIFT_SPLIT_UAT.md','other/docs/SECURITY_REVIEW_HANDOFF.md','other/docs/DEVOPS_DEPLOYMENT_REQUEST.md','other/docs/EFG-ET-Portal-Split-UAT-Architecture.pdf'];
function selected(component,file){
 if(common.includes(file))return true;
 if(component==='frontend'){
  if(file.startsWith('frontend/client/'))return !file.startsWith('frontend/client/e2e/')&&!file.endsWith('playwright.config.ts');
  return file.startsWith('frontend/');
 }
 if(file.startsWith('backend/DmaPortal.Tests/'))return false;
 if(file.startsWith('backend/server/data/'))return false;
 return file.startsWith('backend/')||file.startsWith('other/docs/sql/')&&!file.endsWith('B2BROKER_UPDATE_QUERIES.sql')||['Dockerfile.compat','other/deploy/install-odbc.sh','other/deploy/kerberos-ticket.sh'].includes(file);
}
function stage(root,out,component,tracked,commit){
 if(!['frontend','backend'].includes(component))throw Error('Unknown component.');
 if(fs.existsSync(out)&&fs.readdirSync(out).length)throw Error('Use an empty split staging directory.');
 const sourceFiles=tracked.filter(file=>selected(component,file));for(const file of common)if(!sourceFiles.includes(file))throw Error(`Required deployment source is not tracked: ${file}`);
 const files=[];
 for(const file of sourceFiles){
  if(file.split('/').some(part=>['node_modules','.git','bin','obj','dist','data'].includes(part))||/\.(?:key|keytab|pfx|p12|pem|crt|cer)$/i.test(file)||/(?:^|\/)\.env(?:$|\.(?!example$))/.test(file)||path.isAbsolute(file)||file.split('/').includes('..'))throw Error('A private, generated or dependency path cannot enter a release package.');
  const source=path.join(root,file);
  if(fs.lstatSync(source).isSymbolicLink())throw Error('Release sources cannot be symbolic links.');
  const relativeClientPath=file.slice('frontend/client/'.length);
  const releasePath=component==='frontend'&&file.startsWith('frontend/client/')
   ? 'frontend/'+(relativeClientPath==='README.md'?'APP_README.md':relativeClientPath)
   : file;
  const target=path.join(out,releasePath);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  let contents=fs.readFileSync(source);
  if(component==='frontend'&&file==='frontend/Dockerfile'){
   contents=Buffer.from(contents.toString('utf8').replace('COPY frontend/client/package*.json ./','COPY frontend/package*.json ./').replace('COPY frontend/client/ ./','COPY frontend/ ./'));
  }
  if(component==='frontend'&&file==='frontend/README.md'){
   contents=Buffer.from(contents.toString('utf8').replace('This package contains the React/TypeScript source under `frontend/client/`, an independent Nginx Dockerfile under `frontend/`, and the shared split-deployment release files.','This package contains the React/TypeScript app and Nginx frontend service together under `frontend/`, plus shared split-deployment release files.'));
  }
  fs.writeFileSync(target,contents);files.push(releasePath);
 }
 let readme=fs.readFileSync(path.join(root,component,'README.md'),'utf8');
 if(component==='frontend')readme=readme.replace('This package contains the React/TypeScript source under `frontend/client/`, an independent Nginx Dockerfile under `frontend/`, and the shared split-deployment release files.','This package contains the React/TypeScript app and Nginx frontend service together under `frontend/`, plus shared split-deployment release files.');
 fs.writeFileSync(path.join(out,'README.md'),readme);files.push('README.md');
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({component,sourceCommit:commit,purpose:'Independent source/build handoff for OpenShift UAT; provide reviewed image digests and external Secrets before deployment.',files:files.sort().map(file=>({path:file,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(out,file))).digest('hex')}))},null,2)+'\n');
 return files;
}
if(require.main===module){try{
 const root=path.resolve(__dirname, '../..'),result=spawnSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'});if(result.status!==0||result.stdout.trim())throw Error('Commit the reviewed source and use a clean checkout before staging release archives.');
 const commit=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim(),listing=spawnSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'});if(listing.status!==0)throw Error('Cannot enumerate tracked release sources.');
 const out=path.resolve(process.argv[2]??path.join(root,'artifacts/split-uat'));
 for(const component of ['frontend','backend'])stage(root,path.join(out,component),component,listing.stdout.split('\0').filter(Boolean),commit);
 console.log('Separate frontend/backend source packages staged without installed dependencies or runtime secrets.');
}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={stage,selected,common};
