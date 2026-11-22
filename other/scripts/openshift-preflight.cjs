const fs=require('node:fs'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const fail=message=>{const error=Error(message);error.safe=true;throw error;};
function inspect(manifest){
 const items=manifest?.items;if(manifest?.kind!=='List'||!Array.isArray(items))fail('Render an OpenShift resource List first.');
 const find=(kind,name='dma-portal')=>{const item=items.find(item=>item.kind===kind&&item.metadata?.name===name);if(!item)fail(`Missing ${kind} ${name}.`);return item;};
 const deployment=find('Deployment'),pod=deployment.spec.template.spec,config=find('ConfigMap','dma-portal-config').data,route=find('Route'),namespace=deployment.metadata.namespace;
 if(!namespace||items.some(item=>item.metadata?.namespace!==namespace))fail('All resources must target one explicit namespace.');
 if(deployment.spec.replicas!==1||deployment.spec.strategy?.type!=='Recreate')fail('One authoritative compatibility scheduler with Recreate strategy is required.');
 if(pod.automountServiceAccountToken!==false||pod.securityContext?.seccompProfile?.type!=='RuntimeDefault')fail('Disable API-token mounting and require the runtime seccomp profile.');
 if(items.some(item=>['RoleBinding','ClusterRoleBinding','ClusterRole','Secret'].includes(item.kind)))fail('Do not embed privileges or secret values in deployment manifests.');
 for(const container of [...pod.containers,...pod.initContainers]){
  const security=container.securityContext;if(security?.allowPrivilegeEscalation!==false||security?.readOnlyRootFilesystem!==true||security?.runAsNonRoot!==true||!security?.capabilities?.drop?.includes('ALL'))fail('Every container must retain restricted security settings.');
  if(!/^\S+@sha256:[a-f0-9]{64}$/.test(container.image)||/@sha256:0{64}$/.test(container.image))fail('Replace template images with reviewed digests.');
  if(container.envFrom?.at(-1)?.configMapRef?.name!=='dma-portal-config')fail('Public security configuration must take precedence over extra Secret keys.');
 }
 if(config.SQL_AUTH_MODE!=='kerberos'||config.SQL_TRUSTED_CONNECTION!=='true'||config.SQL_ENCRYPT!=='true'||config.SQL_TRUST_SERVER_CERTIFICATE!=='false'||config.SQL_UPDATES_ENABLED!=='false'||config.ROUTING_WRITES_ENABLED!=='false'||config.Authentication__DemoEnabled!=='false'||config.Authentication__Mode!=='Ldap'||config.Legacy__BaseUrl!=='http://127.0.0.1:4001'||config.HOST!=='127.0.0.1')fail('Authentication, TLS, loopback or SQL write safeguards were changed.');
 if(route.spec.tls?.termination!=='passthrough'||route.spec.tls?.insecureEdgeTerminationPolicy!=='Redirect'||route.spec.host!==config.AllowedHosts||/example|REPLACE|\.invalid$/i.test(route.spec.host))fail('Set the real hostname and retain end-to-end HTTPS.');
 const policy=find('NetworkPolicy');if(!policy.spec.policyTypes.includes('Egress')||policy.spec.egress.some(rule=>!rule.to?.length||rule.to.some(peer=>peer.ipBlock&&/\/0$/.test(peer.ipBlock.cidr))))fail('Bounded explicit network egress is required.');
 if(config.Portal__StateDirectory!=='/data/native'||config.Authentication__SuperAdmin__Username!=='admin'||!pod.containers.find(container=>container.name==='portal')?.volumeMounts.some(mount=>mount.name==='data'&&mount.mountPath==='/data'))fail('Native JSON state must use the private persistent volume and the configured administrator identity.');
 if(config.ALLOW_DEMO_AUTH!=='false'||config.Migration__NativeOrders!=='false')fail('Retain the reviewed production gateway/migration profile.');
 if(!pod.volumes.some(volume=>volume.persistentVolumeClaim?.claimName==='dma-portal-data')||!pod.volumes.some(volume=>volume.name==='tickets'&&volume.emptyDir?.medium==='Memory'))fail('Persistent state and a memory-only ticket cache are required.');
 return {namespace,config,host:route.spec.host,pullSecret:pod.imagePullSecrets?.[0]?.name};
}
function checkCluster(info,get){
 if(!info.pullSecret||!get('secret',info.pullSecret).data?.['.dockerconfigjson'])fail('Provision the private-registry image pull secret.');
 const secret=name=>{const data=get('secret',name).data;if(!data)fail(`Secret ${name} has no data.`);return Object.fromEntries(Object.entries(data).map(([key,value])=>[key,Buffer.from(value,'base64')]));};
 const api=secret('dma-portal-api-secrets'),compat=secret('dma-portal-compat-secrets');
 const apiKeys=['ConnectionStrings__Portal','ConnectionStrings__Reporting','ConnectionStrings__Archive','Authentication__DemoSecret','Legacy__GatewaySecret','Authentication__SuperAdmin__InitialPassword','Authentication__SuperAdmin__Username'];
 if(Object.keys(api).some(key=>!apiKeys.includes(key))||Object.keys(compat).some(key=>!['SESSION_SIGNING_SECRET','GATEWAY_SIGNING_SECRET'].includes(key)&&!/^(?:PORTAL_API|FORCE_CANCEL|SERVICE_MONITOR)_TOKEN_[A-Z0-9_]+$/.test(key)))fail('Remove unexpected runtime/debug/security settings from Secrets; use the reviewed public configuration.');
 for(const [left,right] of [['Authentication__DemoSecret','SESSION_SIGNING_SECRET'],['Legacy__GatewaySecret','GATEWAY_SIGNING_SECRET']])if(!api[left]||api[left].length<32||!compat[right]||!api[left].equals(compat[right]))fail('Compatibility signing secrets are missing, short or mismatched.');
 for(const key of ['ConnectionStrings__Portal','ConnectionStrings__Reporting']){
  if(key==='ConnectionStrings__Portal'&&!api[key]&&info.config.Portal__StateDirectory==='/data/native')continue;
  const value=api[key]?.toString()??'';
  if(!/(?:^|;)\s*(?:Integrated Security|Trusted_Connection)\s*=\s*(?:true|yes|sspi)(?:;|$)/i.test(value)||!/(?:^|;)\s*Encrypt\s*=\s*(?:true|yes|mandatory|strict)(?:;|$)/i.test(value)||/(?:^|;)\s*(?:User ID|UID|Password|PWD)\s*=/i.test(value)||/(?:^|;)\s*TrustServerCertificate\s*=\s*(?:true|yes)(?:;|$)/i.test(value))fail('Native SQL connection strings must use encrypted integrated authentication with certificate validation, without SQL credentials.');
 }
 if(api.Authentication__SuperAdmin__InitialPassword&&(api.Authentication__SuperAdmin__InitialPassword.length<14||api.Authentication__SuperAdmin__InitialPassword.length>128))fail('The bootstrap passphrase must meet the existing length policy.');
 const kerberos=secret('dma-portal-kerberos');if(!/^[A-Za-z0-9][A-Za-z0-9._/-]*@[A-Z0-9.-]+$/.test(kerberos.principal?.toString()??'')||!(kerberos['service.keytab']?.length>=16)||kerberos['service.keytab']?.[0]!==5||![1,2].includes(kerberos['service.keytab']?.[1]))fail('Provision an AD service principal and recognized keytab format; staging must verify authentication.');
 const tls=secret('dma-portal-tls'),certificate=new crypto.X509Certificate(tls['tls.crt']);
 if(!certificate.checkHost(info.host)||Date.parse(certificate.validTo)<=Date.now()||Date.parse(certificate.validFrom)>Date.now())fail('The portal certificate must be current and match its public hostname.');
 if(!certificate.publicKey.export({type:'spki',format:'der'}).equals(crypto.createPublicKey(crypto.createPrivateKey(tls['tls.key'])).export({type:'spki',format:'der'})))fail('Portal TLS certificate and key do not match.');
 for(const name of ['dma-portal-ad-ca','dma-portal-ca-bundle']){const data=get('configmap',name).data??{};if(!Object.values(data).some(value=>String(value).includes('BEGIN CERTIFICATE'))||Object.values(data).some(value=>String(value).includes('PRIVATE KEY')))fail('Provision public trust bundles without private keys.');}
}
if(require.main===module){try{
 const file=process.argv[2];if(!file)fail('Usage: node other/scripts/openshift-preflight.cjs release.json [--cluster]');
 const info=inspect(JSON.parse(fs.readFileSync(file,'utf8')));
 if(process.argv.includes('--cluster'))checkCluster(info,(kind,name)=>{const result=spawnSync('oc',['-n',info.namespace,'get',kind,name,'-o','json'],{encoding:'utf8',maxBuffer:4*1024*1024});if(result.status!==0)fail(`Cannot read required ${kind} ${name}.`);return JSON.parse(result.stdout);});
 console.log(process.argv.includes('--cluster')?'Manifest and private configuration checks passed; run the staged connectivity and authorization smoke tests.':'Offline manifest checks passed. Secrets, corporate connectivity and cluster admission are not verified.');
}catch(error){console.error(error.safe?error.message:'Deployment validation failed. Check the input/resources; no secret values were logged.');process.exitCode=1;}}
module.exports={inspect,checkCluster};
