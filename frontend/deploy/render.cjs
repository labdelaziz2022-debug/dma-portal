const fs=require('node:fs'),crypto=require('node:crypto');
const browserDefaults=require('./app.config.defaults.json');
const frontendName='dma-portal-frontend',backendName='dma-portal-backend';

function readJson(file){
 try{return JSON.parse(fs.readFileSync(file,'utf8'));}
 catch{throw Error('Could not read valid frontend inventory or settings JSON.');}
}

function resolveBrowserSettings(settings){
 if(!settings||Object.keys(settings).length!==2||settings.apiBaseUrl!=='')throw Error('Use only the same-origin API base URL and request timeout in browser settings.');
 const input=settings.requestTimeoutMs;
 const timeout=typeof input==='string'&&/^[0-9]+$/.test(input)?Number(input):input;
 if(!Number.isInteger(timeout)||timeout<1||timeout>310000)throw Error('Set RequestTimeoutMs to an integer between 1 and 310000.');
 return {apiBaseUrl:'',requestTimeoutMs:timeout};
}

function build(c,check=true,settings=readJson(__dirname+'/app.config.json')){
 if(!/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(c.namespace??''))throw Error('Set a valid target namespace.');
 if(check&&(!/^[a-zA-Z0-9.-]+$/.test(c.host??'')||!c.host.includes('.')||/example|REPLACE|\.invalid$/i.test(c.host)))throw Error('Set the real public portal hostname.');
 if(check&&(!/^\S+@sha256:[a-f0-9]{64}$/.test(c.frontendImage??'')||/@sha256:0{64}$/.test(c.frontendImage)))throw Error('frontendImage must use a reviewed immutable image digest.');
 const count=c.frontendReplicas??2;
 if(!Number.isInteger(count)||count<1||count>4)throw Error('frontendReplicas must be between 1 and 4.');
 const frontendLabels={app:frontendName},backendLabels={app:backendName},meta={name:frontendName,namespace:c.namespace,labels:frontendLabels};
 const security={allowPrivilegeEscalation:false,readOnlyRootFilesystem:true,runAsNonRoot:true,capabilities:{drop:['ALL']}};
 const frontendConfig={PORTAL_PUBLIC_HOST:c.host,PORTAL_BACKEND_HOST:backendName,PORTAL_BACKEND_TLS_NAME:c.host};
 const browserRuntime={'app.config.json':JSON.stringify(check?resolveBrowserSettings(settings):browserDefaults,null,2)+'\n'};
 const probe=path=>({httpGet:{path,port:'https',scheme:'HTTPS',httpHeaders:[{name:'Host',value:c.host}]},periodSeconds:10,timeoutSeconds:5,failureThreshold:3});
 const route={apiVersion:'route.openshift.io/v1',kind:'Route',metadata:{...meta,annotations:{'haproxy.router.openshift.io/timeout':'310s','haproxy.router.openshift.io/timeout-tunnel':'310s'}},spec:{host:c.host,to:{kind:'Service',name:frontendName},port:{targetPort:'https'},tls:{termination:'passthrough',insecureEdgeTerminationPolicy:'Redirect'}}};
 const dnsEgress={to:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'openshift-dns'}}}],ports:[{protocol:'UDP',port:53},{protocol:'TCP',port:53},{protocol:'UDP',port:5353},{protocol:'TCP',port:5353}]};
 const frontend={apiVersion:'v1',kind:'List',items:[
  {apiVersion:'v1',kind:'ServiceAccount',metadata:meta,automountServiceAccountToken:false},
  {apiVersion:'v1',kind:'ConfigMap',metadata:{...meta,name:'dma-portal-frontend-config'},data:frontendConfig},
  {apiVersion:'v1',kind:'ConfigMap',metadata:{...meta,name:'dma-portal-frontend-runtime'},data:browserRuntime},
  {apiVersion:'apps/v1',kind:'Deployment',metadata:meta,spec:{replicas:count,strategy:{type:'RollingUpdate',rollingUpdate:{maxSurge:1,maxUnavailable:0}},selector:{matchLabels:frontendLabels},template:{metadata:{labels:frontendLabels,annotations:{'checksum/config':crypto.createHash('sha256').update(JSON.stringify([frontendConfig,browserRuntime])).digest('hex')}},spec:{nodeSelector:{'kubernetes.io/os':'linux','kubernetes.io/arch':'amd64'},serviceAccountName:frontendName,automountServiceAccountToken:false,enableServiceLinks:false,imagePullSecrets:[{name:c.imagePullSecret??'dma-portal-registry'}],securityContext:{runAsNonRoot:true,seccompProfile:{type:'RuntimeDefault'}},containers:[{name:'frontend',image:c.frontendImage,ports:[{name:'https',containerPort:8443}],envFrom:[{configMapRef:{name:'dma-portal-frontend-config'}}],securityContext:security,resources:{requests:{cpu:'50m',memory:'64Mi'},limits:{cpu:'500m',memory:'256Mi'}},startupProbe:{...probe('/frontend-health'),failureThreshold:30},readinessProbe:probe('/health/ready'),livenessProbe:probe('/frontend-health'),volumeMounts:[{name:'tls',mountPath:'/etc/portal-tls',readOnly:true},{name:'ca-bundle',mountPath:'/etc/company-ca',readOnly:true},{name:'frontend-tmp',mountPath:'/tmp'},{name:'browser-runtime',mountPath:'/usr/share/nginx/html/app.config.json',subPath:'app.config.json',readOnly:true}]}],volumes:[{name:'tls',secret:{secretName:'dma-portal-tls',defaultMode:288}},{name:'ca-bundle',configMap:{name:'dma-portal-ca-bundle'}},{name:'frontend-tmp',emptyDir:{sizeLimit:'128Mi'}},{name:'browser-runtime',configMap:{name:'dma-portal-frontend-runtime'}}]}}}},
  {apiVersion:'v1',kind:'Service',metadata:meta,spec:{selector:frontendLabels,ports:[{name:'https',port:8443,targetPort:'https'}]}},route,
  {apiVersion:'networking.k8s.io/v1',kind:'NetworkPolicy',metadata:meta,spec:{podSelector:{matchLabels:frontendLabels},policyTypes:['Ingress','Egress'],ingress:[{from:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'openshift-ingress'}}}],ports:[{protocol:'TCP',port:8443}]}],egress:[dnsEgress,{to:[{podSelector:{matchLabels:backendLabels}}],ports:[{protocol:'TCP',port:8443}]}]}}
 ]};
 return frontend;
}
if(require.main===module){try{
 const [inventoryFile,settingsFile]=process.argv.slice(2);
 if(!inventoryFile)throw Error('Usage: node deploy/render.cjs /protected/frontend.inventory.json [/protected/app.config.json]');
 const inventory=readJson(inventoryFile);
 const settings=settingsFile?readJson(settingsFile):undefined;
 console.log(JSON.stringify(build(inventory,true,settings),null,2));
}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={build};
