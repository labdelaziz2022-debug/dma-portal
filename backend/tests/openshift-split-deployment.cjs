const assert=require('node:assert/strict');
const fs=require('node:fs');
const frontendRenderer=require('../../frontend/deploy/render.cjs');
const backendRenderer=require('../deploy/render.cjs');
const frontendPreflight=require('../../frontend/deploy/preflight.cjs');
const backendPreflight=require('../deploy/preflight.cjs');
const frontendExample=require('../../frontend/deploy/inventory.example.json');
const backendExample=require('../deploy/inventory.example.json');

const host='portal.apps.corp.test';
const frontend=frontendRenderer.build({...frontendExample,host,frontendImage:'registry.corp.test/frontend@sha256:'+'a'.repeat(64)});
const backend=backendRenderer.build({...backendExample,host,apiImage:'registry.corp.test/api@sha256:'+'b'.repeat(64),compatImage:'registry.corp.test/compat@sha256:'+'c'.repeat(64),ldapServer:'dc.corp.test',sqlServer:'sql.corp.test',atdlServer:'atdl.corp.test'});
const front=frontendPreflight.inspect(frontend);
const back=backendPreflight.inspect(backend);
assert.equal(front.host,back.host);
assert.equal(front.namespace,back.namespace);
assert(!backend.items.some(item=>item.kind==='Route'));
assert.equal(frontend.items.find(item=>item.kind==='Route').spec.to.name,'dma-portal-frontend');
const apiConfig=backend.items.find(item=>item.metadata.name==='dma-portal-config').data;
assert.equal(apiConfig.Authentication__Ldap__Server,'dc.corp.test');
assert.equal(apiConfig.Legacy__BaseUrl,'http://127.0.0.1:4001');
assert(!Object.keys(apiConfig).some(key=>key.startsWith('ConnectionStrings__')||key==='Authentication__DemoSecret'||key==='Legacy__GatewaySecret'));
const runtime=frontend.items.find(item=>item.metadata.name==='dma-portal-frontend-runtime').data;
assert.deepEqual(JSON.parse(runtime['app.config.json']),require('../../frontend/deploy/app.config.json'));

function rejects(manifest,preflight,change){
 const candidate=structuredClone(manifest);
 change(candidate.items);
 assert.throws(()=>preflight.inspect(candidate));
}

rejects(frontend,frontendPreflight,items=>items.find(item=>item.kind==='Route').spec.to.name='dma-portal-backend');
rejects(frontend,frontendPreflight,items=>items.find(item=>item.kind==='Deployment').spec.template.spec.containers[0].envFrom.push({secretRef:{name:'dma-portal-api-secrets'}}));
rejects(frontend,frontendPreflight,items=>items.find(item=>item.metadata.name==='dma-portal-frontend-runtime').data['app.config.json']='{"apiBaseUrl":"https://external.corp.test","requestTimeoutMs":180000}');
rejects(backend,backendPreflight,items=>items.find(item=>item.kind==='NetworkPolicy').spec.ingress=[{}]);
rejects(backend,backendPreflight,items=>items.find(item=>item.kind==='Deployment').spec.replicas=2);

const nginx=fs.readFileSync('frontend/deploy/nginx.conf.template','utf8');
assert(nginx.includes('proxy_ssl_verify on'));
assert(nginx.includes('proxy_set_header Host ${PORTAL_PUBLIC_HOST}'));
assert(fs.readFileSync('backend/deploy/Dockerfile','utf8').includes('Portal__ServeFrontend=false'));

for(const [name,renderer,inventory] of [['frontend',frontendRenderer,frontendExample],['backend',backendRenderer,backendExample]]){
 assert.deepEqual(JSON.parse(fs.readFileSync(`${name}/deploy/openshift.example.yaml`,'utf8')),renderer.build(inventory,false));
}
console.log('Passed: independently rendered frontend and backend, shared hostname and namespace, TLS, private backend and runtime configuration.');
