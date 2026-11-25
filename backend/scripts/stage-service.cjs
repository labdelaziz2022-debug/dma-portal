const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');

function selected(service,file){
 if(!file.startsWith(service+'/'))return false;
 const relative=file.slice(service.length+1);
 if(service==='frontend')return !relative.startsWith('e2e/')&&!relative.startsWith('scripts/')&&!relative.endsWith('playwright.config.ts');
 return !/^(?:tests|scripts|DmaPortal.Tests)\//.test(relative)&&!relative.startsWith('data/');
}

function stage(root,out,service,tracked,commit){
 if(!['frontend','backend'].includes(service))throw Error('Choose frontend or backend.');
 if(fs.existsSync(out)&&fs.readdirSync(out).length)throw Error('Use an empty release output directory.');
 const sources=tracked.filter(file=>selected(service,file));
 const settings=service==='frontend'?['deploy/app.config.json','deploy/app.config.defaults.json']:['deploy/appsettings.Openshift.json'];
 const required=['README.md','deploy/Dockerfile','deploy/render.cjs','deploy/preflight.cjs','deploy/inventory.example.json',...settings];
 for(const file of required)if(!sources.includes(service+'/'+file))throw Error(`Required service source is missing: ${file}`);
 const files=[];
 for(const file of sources){
  const relative=file.slice(service.length+1);
  if(relative.split('/').some(segment=>['..','node_modules','.git','bin','obj','dist','data','test-results'].includes(segment))||/\.(?:key|keytab|pfx|p12|pem|crt|cer)$/i.test(relative)||/(?:^|\/)\.env(?:$|\.(?!example$))/.test(relative)||/\.(?:local|release)\.json$/i.test(relative))throw Error('Private, generated and dependency files are excluded from releases.');
  const source=path.join(root,file);
  if(!fs.lstatSync(source).isFile())throw Error('Release sources must be regular files.');
  const target=path.join(out,relative),contents=fs.readFileSync(source);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.writeFileSync(target,contents);
  files.push({path:relative,sha256:crypto.createHash('sha256').update(contents).digest('hex')});
 }
 files.sort((left,right)=>left.path.localeCompare(right.path));
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({service,sourceCommit:commit,files},null,2)+'\n');
 return files;
}

if(require.main===module){try{
 const [service,out]=process.argv.slice(2);
 if(!out)throw Error('Usage: node backend/scripts/stage-service.cjs frontend|backend /path/to/output');
 const root=path.resolve(__dirname,'../..');
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
 if(git('status','--porcelain').trim())throw Error('Commit the reviewed source before staging a release.');
 stage(root,path.resolve(out),service,git('ls-files','-z').split('\0').filter(Boolean),git('rev-parse','HEAD').trim());
 console.log(`Staged the standalone ${service} source package.`);
}catch(error){console.error(error.message);process.exitCode=1;}}

module.exports={stage,selected};
