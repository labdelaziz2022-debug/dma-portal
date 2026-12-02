const assert=require('node:assert/strict');
const fs=require('node:fs');
const frontendRenderer=require('../../frontend/deploy/render.cjs');
const backendRenderer=require('../deploy/render.cjs');
const frontendPreflight=require('../../frontend/deploy/preflight.cjs');
const backendPreflight=require('../deploy/preflight.cjs');
const frontendExample=require('../../frontend/deploy/inventory.example.json');
const backendExample=require('../deploy/inventory.example.json');
const frontendTemplate=require('../../frontend/deploy/app.config.json');
const backendTemplate=require('../deploy/appsettings.Openshift.json');

const host='portal-uat.apps.corp.test';
const frontendInventory={...frontendExample,host,frontendImage:'registry.corp.test/frontend@sha256:'+'a'.repeat(64)};
const backendInventory={...backendExample,host,apiImage:'registry.corp.test/api@sha256:'+'b'.repeat(64),compatImage:'registry.corp.test/compat@sha256:'+'c'.repeat(64),ldapServer:'dc.corp.test',sqlServer:'sql.corp.test',atdlServer:'atdl.corp.test'};
const substitute=(template,values)=>JSON.parse(JSON.stringify(template).replace(/##\{(\w+)\}##/g,(token,key)=>values[key]??token));
const frontendSettings=substitute(frontendTemplate,{RequestTimeoutMs:'95000'});
const backendSettings=substitute(backendTemplate,{PortalHost:host,ReferenceDatabase:'DMA_UAT',ConnectionStrings__Reporting:'synthetic-secret-fixture'});
const frontend=frontendRenderer.build(frontendInventory,true,frontendSettings);
const backend=backendRenderer.build(backendInventory,true,backendSettings);
const front=frontendPreflight.inspect(frontend);
const back=backendPreflight.inspect(backend);
assert.equal(front.host,back.host);
assert.equal(front.namespace,back.namespace);
assert(!backend.items.some(item=>item.kind==='Route'));
assert.equal(frontend.items.find(item=>item.kind==='Route').spec.to.name,'dma-portal-frontend');
const apiConfig=backend.items.find(item=>item.metadata.name==='dma-portal-config').data;
assert.equal(apiConfig.Authentication__Ldap__Server,'dc.corp.test');
assert.equal(apiConfig.Legacy__BaseUrl,'http://127.0.0.1:4001');
assert.equal(backendTemplate.LegacySql.SQL_PORT,'1433');
assert.equal(apiConfig.SQL_PORT,'1433');
assert.throws(()=>backendRenderer.build({...backendInventory,sqlPort:1434},true,backendSettings),/Match SQL_PORT/);
assert.equal(apiConfig.SQL_SERVER,backendInventory.sqlServer);
assert.equal(apiConfig.SQL_ATDL_SERVER,backendInventory.atdlServer);
assert.equal(apiConfig.SQL_DATABASE_ROUTER_BLPIN,'OrderRouter_BlpIn');
assert.equal(apiConfig.SQL_DATABASE_STREAM_ARCHIVE,'Arch_dmastream');
assert.equal(apiConfig.SQL_BROKERAGE_LINKED_SERVER,'EGY-BROKDBN3');
assert.equal(apiConfig.SQL_BROKERAGE_DATABASE,'Brok-H');
assert(!Object.keys(backendTemplate.LegacySql).some(key=>key.includes('VIEW')));
assert.equal(apiConfig.SQL_DMA_ET_VIEWS_ENABLED,'true');
assert.equal(apiConfig.SQL_DMA_STREAM_ET_VIEW_ENABLED,'true');
assert.equal(apiConfig.SQL_DMA_ARCHIVE_EXECUTION_VIEW_ENABLED,'true');
assert.throws(()=>backendRenderer.build(backendInventory,true,{
 ...backendSettings,LegacySql:{...backendSettings.LegacySql,SQL_SERVER:'different.sql.test'}
}),/backend inventory/);
assert.throws(()=>backendRenderer.build(backendInventory,true,{
 ...backendSettings,LegacySql:{...backendSettings.LegacySql,SQL_PASSWORD:'fixture'}
}),/invalid LegacySql setting/);
assert.equal(apiConfig.Reporting__ReferenceDatabase,'DMA_UAT');
assert.equal(apiConfig.Reporting__ArchiveCommandTimeoutSeconds,'900');
assert(!JSON.stringify(backend).includes('synthetic-secret-fixture'));
assert(!Object.keys(apiConfig).some(key=>key.startsWith('ConnectionStrings__')||key==='Authentication__DemoSecret'||key==='Legacy__GatewaySecret'));
const runtime=frontend.items.find(item=>item.metadata.name==='dma-portal-frontend-runtime').data;
assert.deepEqual(JSON.parse(runtime['app.config.json']),{apiBaseUrl:'',requestTimeoutMs:95000});
assert.throws(()=>frontendRenderer.build(frontendInventory),/RequestTimeoutMs/);
assert.throws(()=>frontendRenderer.build(frontendInventory,true,{...frontendSettings,password:'fixture'}),/browser settings/);
assert.throws(()=>backendRenderer.build(backendInventory),/ReferenceDatabase/);
assert.throws(()=>backendRenderer.build(backendInventory,true,{...backendSettings,Reporting:{...backendSettings.Reporting,ArchiveCommandTimeoutSeconds:901}}),/ArchiveCommandTimeoutSeconds/);
assert.throws(()=>backendRenderer.build(backendInventory,true,{...backendSettings,AllowedHosts:'prod.apps.corp.test'}),/backend inventory/);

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
rejects(backend,backendPreflight,items=>items.find(item=>item.metadata.name==='dma-portal-config').data.Reporting__ArchiveCommandTimeoutSeconds='##{ArchiveCommandTimeoutSeconds}##');

const nginx=fs.readFileSync('frontend/deploy/nginx.conf.template','utf8');
assert(nginx.includes('proxy_ssl_verify on'));
assert(nginx.includes('proxy_set_header Host ${PORTAL_PUBLIC_HOST}'));
assert(fs.readFileSync('backend/deploy/Dockerfile','utf8').includes('Portal__ServeFrontend=false'));

for(const [name,renderer,inventory] of [['frontend',frontendRenderer,frontendExample],['backend',backendRenderer,backendExample]]){
 assert.deepEqual(JSON.parse(fs.readFileSync(`${name}/deploy/openshift.example.yaml`,'utf8')),renderer.build(inventory,false));
}
console.log('Passed: independently rendered frontend and backend, shared hostname and namespace, TLS, private backend and runtime configuration.');
