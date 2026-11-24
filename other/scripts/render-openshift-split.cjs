const fs=require('node:fs'),crypto=require('node:crypto');
const legacy=require('./render-openshift.cjs');
const apiSettings=require('../deploy/split/appsettings.Openshift.json');
const browserSettings=require('../deploy/split/app.config.json');
const inventoryKeys=new Set(['AllowedHosts','Cors__Origins__0','Authentication__Ldap__Server','Authentication__Ldap__Domain','Authentication__Ldap__BaseDn','Authentication__Windows__AllowedDomains__0']);

function applyApiSettings(config, settings, prefix=''){
 for(const [name,value] of Object.entries(settings)){
  const key=prefix?prefix+'__'+name:name;
  if(value && typeof value==='object')applyApiSettings(config,value,key);
  else if(key.includes('__')&&Object.hasOwn(config,key)&&!inventoryKeys.has(key))config[key]=String(value);
 }
}
const frontendName='dma-portal-frontend',backendName='dma-portal-backend';
const digest=value=>/^\S+@sha256:[a-f0-9]{64}$/.test(value??'')&&!/@sha256:0{64}$/.test(value);
function build(c,check=true){
 if(check){legacy.validate(c);if(!digest(c.frontendImage))throw Error('frontendImage must use a reviewed immutable image digest.');}
 const count=c.frontendReplicas??2;if(!Number.isInteger(count)||count<1||count>4)throw Error('frontendReplicas must be between 1 and 4.');
 const base=legacy.build(c,check),backend={apiVersion:'v1',kind:'List',items:base.items.filter(item=>item.kind!=='Route')};
 const backendLabels={app:backendName},frontendLabels={app:frontendName},meta={name:frontendName,namespace:c.namespace,labels:frontendLabels};
 for(const item of backend.items){item.metadata.labels=backendLabels;if(item.metadata.name==='dma-portal')item.metadata.name=backendName;}
 const deployment=backend.items.find(item=>item.kind==='Deployment'),pod=deployment.spec.template.spec;
 deployment.spec.selector.matchLabels=backendLabels;deployment.spec.template.metadata.labels=backendLabels;pod.serviceAccountName=backendName;
 const config=backend.items.find(item=>item.kind==='ConfigMap'&&item.metadata.name==='dma-portal-config');applyApiSettings(config.data,apiSettings);config.data.Portal__ServeFrontend='false';
 deployment.spec.template.metadata.annotations={'checksum/config':crypto.createHash('sha256').update(JSON.stringify(config.data)).digest('hex')};
 backend.items.find(item=>item.kind==='Service').spec.selector=backendLabels;
 const backendPolicy=backend.items.find(item=>item.kind==='NetworkPolicy');backendPolicy.spec.podSelector.matchLabels=backendLabels;
 backendPolicy.spec.ingress=[{from:[{podSelector:{matchLabels:frontendLabels}}],ports:[{protocol:'TCP',port:8443}]}];
 const security={allowPrivilegeEscalation:false,readOnlyRootFilesystem:true,runAsNonRoot:true,capabilities:{drop:['ALL']}};
 const frontendConfig={PORTAL_PUBLIC_HOST:c.host,PORTAL_BACKEND_HOST:backendName,PORTAL_BACKEND_TLS_NAME:c.host};
 const browserRuntime={'app.config.json':JSON.stringify(browserSettings,null,2)+'\n'};
 const probe=path=>({httpGet:{path,port:'https',scheme:'HTTPS',httpHeaders:[{name:'Host',value:c.host}]},periodSeconds:10,timeoutSeconds:5,failureThreshold:3});
 const route=base.items.find(item=>item.kind==='Route');route.metadata={...meta,annotations:route.metadata.annotations};route.spec.to.name=frontendName;
 const frontend={apiVersion:'v1',kind:'List',items:[
  {apiVersion:'v1',kind:'ServiceAccount',metadata:meta,automountServiceAccountToken:false},
  {apiVersion:'v1',kind:'ConfigMap',metadata:{...meta,name:'dma-portal-frontend-config'},data:frontendConfig},
  {apiVersion:'v1',kind:'ConfigMap',metadata:{...meta,name:'dma-portal-frontend-runtime'},data:browserRuntime},
  {apiVersion:'apps/v1',kind:'Deployment',metadata:meta,spec:{replicas:count,strategy:{type:'RollingUpdate',rollingUpdate:{maxSurge:1,maxUnavailable:0}},selector:{matchLabels:frontendLabels},template:{metadata:{labels:frontendLabels,annotations:{'checksum/config':crypto.createHash('sha256').update(JSON.stringify([frontendConfig,browserRuntime])).digest('hex')}},spec:{nodeSelector:{'kubernetes.io/os':'linux','kubernetes.io/arch':'amd64'},serviceAccountName:frontendName,automountServiceAccountToken:false,enableServiceLinks:false,imagePullSecrets:[{name:c.imagePullSecret??'dma-portal-registry'}],securityContext:{runAsNonRoot:true,seccompProfile:{type:'RuntimeDefault'}},containers:[{name:'frontend',image:c.frontendImage,ports:[{name:'https',containerPort:8443}],envFrom:[{configMapRef:{name:'dma-portal-frontend-config'}}],securityContext:security,resources:{requests:{cpu:'50m',memory:'64Mi'},limits:{cpu:'500m',memory:'256Mi'}},startupProbe:{...probe('/frontend-health'),failureThreshold:30},readinessProbe:probe('/health/ready'),livenessProbe:probe('/frontend-health'),volumeMounts:[{name:'tls',mountPath:'/etc/portal-tls',readOnly:true},{name:'ca-bundle',mountPath:'/etc/company-ca',readOnly:true},{name:'frontend-tmp',mountPath:'/tmp'},{name:'browser-runtime',mountPath:'/usr/share/nginx/html/app.config.json',subPath:'app.config.json',readOnly:true}]}],volumes:[{name:'tls',secret:{secretName:'dma-portal-tls',defaultMode:288}},{name:'ca-bundle',configMap:{name:'dma-portal-ca-bundle'}},{name:'frontend-tmp',emptyDir:{sizeLimit:'128Mi'}},{name:'browser-runtime',configMap:{name:'dma-portal-frontend-runtime'}}]}}}},
  {apiVersion:'v1',kind:'Service',metadata:meta,spec:{selector:frontendLabels,ports:[{name:'https',port:8443,targetPort:'https'}]}},route,
  {apiVersion:'networking.k8s.io/v1',kind:'NetworkPolicy',metadata:meta,spec:{podSelector:{matchLabels:frontendLabels},policyTypes:['Ingress','Egress'],ingress:[{from:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'openshift-ingress'}}}],ports:[{protocol:'TCP',port:8443}]}],egress:[structuredClone(backendPolicy.spec.egress[0]),{to:[{podSelector:{matchLabels:backendLabels}}],ports:[{protocol:'TCP',port:8443}]}]}}
 ]};
 return {frontend,backend,combined:{apiVersion:'v1',kind:'List',items:[...backend.items,...frontend.items]}};
}
if(require.main===module){try{const file=process.argv[2];if(!file)throw Error('Usage: node other/scripts/render-openshift-split.cjs inventory.json [--frontend|--backend]');if(process.argv.includes('--frontend')&&process.argv.includes('--backend'))throw Error('Choose one component.');const result=build(JSON.parse(fs.readFileSync(file,'utf8')));console.log(JSON.stringify(process.argv.includes('--frontend')?result.frontend:process.argv.includes('--backend')?result.backend:result.combined,null,2));}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={build,frontendName,backendName};
