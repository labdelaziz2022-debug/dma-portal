const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const files=['Dockerfile','Dockerfile.compat','frontend/Dockerfile','frontend/start.sh','frontend/nginx.conf.template','backend/Dockerfile','deploy/split/frontend.yaml','deploy/split/backend.yaml','deploy/split/inventory.example.json','scripts/render-openshift-split.cjs','scripts/openshift-split-preflight.cjs','docs/OPENSHIFT_SPLIT_UAT.md','docs/EFG-ET-Portal-Split-UAT-Architecture.pdf','deploy/openshift.yaml','deploy/openshift.inventory.example.json','deploy/build-with-ca.sh','deploy/install-odbc.sh','deploy/kerberos-ticket.sh','scripts/render-openshift.cjs','scripts/openshift-preflight.cjs','scripts/security-report-gate.cjs','docs/OPENSHIFT_DEPLOYMENT.md','docs/DEVOPS_DEPLOYMENT_REQUEST.md','docs/EFG-ET-Portal-Architecture.pdf','docs/SECURITY_REVIEW_HANDOFF.md','backend/DmaPortal.Api/Sql/PortalSchema.sql'];
try{
 const root=path.resolve(__dirname,'..'),out=path.join(root,'artifacts/openshift-review');
 if(fs.existsSync(out)&&fs.readdirSync(out).length)throw Error('OpenShift review staging directory must be empty.');
 for(const file of files){const target=path.join(out,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.copyFileSync(path.join(root,file),target);}
 const commit=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim();
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify({purpose:'OpenShift operational/security review kit; build from the matching full repository, not this subset.',commit,files:files.map(file=>({path:file,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(out,file))).digest('hex')}))},null,2)+'\n');
 console.log('OpenShift review kit staged without secrets or installed dependencies.');
}catch(error){console.error(error.message);process.exitCode=1;}
