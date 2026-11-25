const fs=require('node:fs'),{isDeepStrictEqual:equal}=require('node:util');
const frontendName='dma-portal-frontend',backendName='dma-portal-backend';
const fail=message=>{throw Object.assign(Error(message),{safe:true});};
function inspect(manifest){
 const items=manifest?.items;if(manifest?.kind!=='List'||!Array.isArray(items))fail('Render the frontend deployment List first.');
 if(JSON.stringify(manifest).includes('##{'))fail('Resolve deployment tokens before applying the frontend manifest.');
 const expected=new Set(['ServiceAccount/dma-portal-frontend','ConfigMap/dma-portal-frontend-config','ConfigMap/dma-portal-frontend-runtime','Deployment/dma-portal-frontend','Service/dma-portal-frontend','Route/dma-portal-frontend','NetworkPolicy/dma-portal-frontend']);
 const seen=new Set();for(const item of items){const key=`${item.kind}/${item.metadata?.name}`;if(!expected.has(key)||seen.has(key))fail('Unexpected or duplicate frontend resource.');seen.add(key);}
 if(seen.size!==expected.size)fail('The frontend release is incomplete.');
 const get=(kind,name=frontendName)=>items.find(item=>item.kind===kind&&item.metadata.name===name);
 const front=get('Deployment'),route=get('Route'),fp=front.spec.template.spec,fc=get('ConfigMap','dma-portal-frontend-config').data;
 const labels={app:frontendName};
 if(!front.metadata.namespace||items.some(item=>item.metadata.namespace!==front.metadata.namespace))fail('All resources must target one explicit namespace.');
 if(!equal(get('Service').spec.selector,labels)||!equal(front.spec.selector.matchLabels,labels)||!equal(front.spec.template.metadata.labels,labels)||fp.serviceAccountName!==frontendName||get('ServiceAccount').automountServiceAccountToken!==false)fail('Frontend selectors and service account must agree.');
 if(fp.hostNetwork||fp.hostPID||fp.hostIPC||fp.volumes.some(volume=>volume.hostPath))fail('Host namespace sharing is prohibited.');
 if(fp.automountServiceAccountToken!==false||fp.securityContext?.seccompProfile?.type!=='RuntimeDefault'||fp.containers?.length!==1||fp.initContainers?.length||fp.volumes.some(volume=>volume.persistentVolumeClaim||volume.hostPath)||front.spec.strategy?.type!=='RollingUpdate'||front.spec.strategy?.rollingUpdate?.maxUnavailable!==0||!Number.isInteger(front.spec.replicas)||front.spec.replicas<1||front.spec.replicas>4)fail('Retain the stateless restricted frontend and its rolling strategy.');
 const expectedVolumes=[{name:'tls',secret:{secretName:'dma-portal-tls',defaultMode:288}},{name:'ca-bundle',configMap:{name:'dma-portal-ca-bundle'}},{name:'frontend-tmp',emptyDir:{sizeLimit:'128Mi'}},{name:'browser-runtime',configMap:{name:'dma-portal-frontend-runtime'}}];
 const expectedMounts=[{name:'tls',mountPath:'/etc/portal-tls',readOnly:true},{name:'ca-bundle',mountPath:'/etc/company-ca',readOnly:true},{name:'frontend-tmp',mountPath:'/tmp'},{name:'browser-runtime',mountPath:'/usr/share/nginx/html/app.config.json',subPath:'app.config.json',readOnly:true}];
 if(!equal(fp.volumes,expectedVolumes)||!equal(fp.containers[0].volumeMounts,expectedMounts))fail('Frontend mounts must match the reviewed TLS, CA, temporary and public configuration paths.');
 const container=fp.containers[0],security=container.securityContext;
 if(!/^\S+@sha256:[a-f0-9]{64}$/.test(container.image)||/@sha256:0{64}$/.test(container.image)||security?.readOnlyRootFilesystem!==true||security?.allowPrivilegeEscalation!==false||security?.runAsNonRoot!==true||!security?.capabilities?.drop?.includes('ALL')||!equal(container.envFrom,[{configMapRef:{name:'dma-portal-frontend-config'}}])||container.env?.length||fp.volumes.some(volume=>volume.secret&&volume.secret.secretName!=='dma-portal-tls'))fail('The frontend needs a reviewed digest, restricted security and no application authentication/database Secrets.');
 if(!equal(Object.keys(fc).sort(),['PORTAL_BACKEND_HOST','PORTAL_BACKEND_TLS_NAME','PORTAL_PUBLIC_HOST'])||fc.PORTAL_BACKEND_HOST!==backendName||fc.PORTAL_PUBLIC_HOST!==route.spec.host||fc.PORTAL_BACKEND_TLS_NAME!==route.spec.host||route.spec.to.name!==frontendName||route.spec.port.targetPort!=='https')fail('Preserve the same-origin public frontend and verified private backend TLS target.');
 const runtime=get('ConfigMap','dma-portal-frontend-runtime').data;
 let browserSettings;
 try{if(!equal(Object.keys(runtime),['app.config.json']))fail('Frontend runtime config requires one public JSON file.');browserSettings=JSON.parse(runtime['app.config.json']);}catch{fail('Frontend runtime config must be valid JSON.');}
 if(!browserSettings||!equal(Object.keys(browserSettings).sort(),['apiBaseUrl','requestTimeoutMs'])||browserSettings.apiBaseUrl!==''||!Number.isInteger(browserSettings.requestTimeoutMs)||browserSettings.requestTimeoutMs<1||browserSettings.requestTimeoutMs>310000)fail('Keep the split frontend same-origin with a positive request timeout within the proxy limit.');
 const fpolicy=get('NetworkPolicy').spec;
 const frontToBack={to:[{podSelector:{matchLabels:{app:backendName}}}],ports:[{protocol:'TCP',port:8443}]};
 const routerIngress=[{from:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'openshift-ingress'}}}],ports:[{protocol:'TCP',port:8443}]}];
 const dnsEgress={to:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'openshift-dns'}}}],ports:[{protocol:'UDP',port:53},{protocol:'TCP',port:53},{protocol:'UDP',port:5353},{protocol:'TCP',port:5353}]};
 if(!equal(fpolicy.podSelector,{matchLabels:labels})||!equal(fpolicy.policyTypes,['Ingress','Egress'])||!equal(fpolicy.ingress,routerIngress)||!equal(fpolicy.egress,[dnsEgress,frontToBack]))fail('Frontend ingress must come through the router and egress must be backend plus DNS.');
 if(route.spec.tls?.termination!=='passthrough'||route.spec.tls?.insecureEdgeTerminationPolicy!=='Redirect'||/example|REPLACE|\.invalid$/i.test(route.spec.host))fail('Set the real frontend hostname and retain its TLS Route.');
 for(const [key,path]of [['startupProbe','/frontend-health'],['readinessProbe','/health/ready'],['livenessProbe','/frontend-health']])if(container[key]?.httpGet?.path!==path||container[key]?.httpGet?.scheme!=='HTTPS'||!equal(container[key]?.httpGet?.httpHeaders,[{name:'Host',value:fc.PORTAL_PUBLIC_HOST}]))fail('Frontend probes must preserve the HTTPS virtual host and backend readiness.');
 return {namespace:front.metadata.namespace,host:route.spec.host};
}
if(require.main===module){try{
 if(!process.argv[2])fail('Usage: node deploy/preflight.cjs frontend.release.json');
 inspect(JSON.parse(fs.readFileSync(process.argv[2],'utf8')));
 console.log('Frontend manifest checks passed.');
}catch(error){console.error(error.safe?error.message:'Frontend preflight failed.');process.exitCode=1;}}
module.exports={inspect};
