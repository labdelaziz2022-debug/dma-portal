const fs=require('node:fs'),net=require('node:net'),crypto=require('node:crypto');
const inventoryTokens=new Map([
 ['AllowedHosts','##{PortalHost}##'],
 ['Cors__Origins__0','https://##{PortalHost}##'],
 ['Authentication__Ldap__Server','##{LdapServer}##'],
 ['Authentication__Ldap__Domain','##{AdDomain}##'],
 ['Authentication__Ldap__BaseDn','##{LdapBaseDn}##'],
 ['Authentication__Windows__AllowedDomains__0','##{AdDomain}##']
]);

function readJson(file){
 try{return JSON.parse(fs.readFileSync(file,'utf8'));}
 catch{throw Error('Could not read valid backend inventory or settings JSON.');}
}

function applyApiSettings(config, settings, check, prefix=''){
 for(const [name,value] of Object.entries(settings)){
  const key=prefix?prefix+'__'+name:name;
  if(value && typeof value==='object')applyApiSettings(config,value,check,key);
  else if(inventoryTokens.has(key)){
   if(check&&value!==inventoryTokens.get(key)&&value!==config[key])throw Error(`Match ${key} to the backend inventory.`);
  }else if(key.includes('__')&&Object.hasOwn(config,key)){
   if(!check&&typeof value==='string'&&value.startsWith('##{'))continue;
   config[key]=String(value);
  }
 }
}
const sqlInventoryTokens = new Map([
 ['SQL_SERVER', '##{SqlServer}##'],
 ['SQL_PORT', '##{SqlPort}##'],
 ['SQL_ATDL_SERVER', '##{AtdlServer}##'],
 ['SQL_ATDL_PORT', '##{AtdlPort}##']
]);
const sqlCatalogKey = /^(SQL_DATABASE(?:_(?:ORDERS(?:_ARCHIVE)?|TRADE_(?:TODAY|ARCHIVE)|STREAM_(?:TODAY|ARCHIVE)|ROUTER_(?:RORIN|BLPIN|FDSIN)))?|SQL_CLIENTS_LOCAL_DATABASE|SQL_ATDL_DATABASE|SQL_CLIENT_ANALYSIS_(?:HISTORICAL_)?DATABASE|SQL_BROKERAGE_(?:LINKED_SERVER|DATABASE))$/;
const sqlViewKey = /^(SQL_CLIENT_ANALYSIS_(?:HISTORICAL_)?VIEW|SQL_CURRENCY_RATES_VIEW|SQL_SPECIAL_ROUTING_VIEW)$/;
const sqlViewToggle = /^(SQL_DMA_ET_VIEWS_ENABLED|SQL_DMA_STREAM_ET_VIEW_ENABLED|SQL_DMA_ARCHIVE_EXECUTION_VIEW_ENABLED)$/;

function applySqlSettings(config, settings){
 for(const [key,value] of Object.entries(settings??{})){
  if(sqlInventoryTokens.has(key)){
   if(value!==sqlInventoryTokens.get(key)&&String(value)!==config[key])
    throw Error(`Match ${key} to the backend inventory.`);
  }else if(sqlCatalogKey.test(key)&&typeof value==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(value)){
   config[key]=value;
  }else if(sqlViewKey.test(key)&&typeof value==='string'&&(value===''||value.split('.').length>=2&&value.split('.').length<=4&&value.split('.').every(part=>/^(?:[A-Za-z0-9_-]+|\[[A-Za-z0-9_-]+\])$/.test(part)))){
   config[key]=value;
  }else if(sqlViewToggle.test(key)&&typeof value==='boolean'){
   config[key]=String(value);
  }else throw Error(`Unsupported or invalid LegacySql setting: ${key}`);
 }
}

function validate(c){
 if(c.serviceMonitorAllowedHosts!==undefined&&(!Array.isArray(c.serviceMonitorAllowedHosts)||c.serviceMonitorAllowedHosts.length>100||c.serviceMonitorAllowedHosts.some(host=>typeof host!=='string'||host.length>253||(!net.isIP(host)&&!/^[A-Za-z0-9.-]+$/.test(host)))))throw Error('Service monitor hosts must be an explicit list of exact hostnames or IPs; wildcards and URLs are not allowed.');
 if(!/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/.test(c.namespace??''))throw Error('Set a valid target namespace.');
 for(const key of ['host','sqlServer','atdlServer','ldapServer'])if(!/^[a-zA-Z0-9.-]+$/.test(c[key]??'')||!c[key].includes('.')||/example|REPLACE|\.invalid$/i.test(c[key]))throw Error(`Set the real ${key} FQDN.`);
 for(const key of ['apiImage','compatImage'])if(!/^\S+@sha256:[a-f0-9]{64}$/.test(c[key]??'')||/@sha256:0{64}$/.test(c[key]))throw Error(`${key} must use a reviewed immutable image digest.`);
 if(!/^[A-Z0-9.-]+$/.test(c.realm??'')||!c.realm.includes('.')||!/^[A-Za-z0-9_-]+$/.test(c.domain??'')||!c.baseDn||/[\r\n]/.test(c.baseDn))throw Error('Set the AD realm, NetBIOS domain and base DN.');
 if(!Array.isArray(c.kdcs)||!c.kdcs.length||c.kdcs.some(host=>!/^[A-Za-z0-9.-]+$/.test(host)))throw Error('Set fixed KDC FQDNs.');
 for(const key of ['sqlPort','atdlPort'])if(!Number.isInteger(c[key])||c[key]<1||c[key]>65535)throw Error(`Set the explicit ${key}; SQL Browser discovery is not used.`);
 if(!Array.isArray(c.egress)||!c.egress.length||c.egress.length>64)throw Error('Provide the reviewed destination IP/CIDR and port inventory.');
 for(const rule of c.egress){const [ip,bits]=String(rule.cidr).split('/'),family=net.isIP(ip);if(!family||!/^\d+$/.test(bits??'')||Number(bits)<1||Number(bits)>(family===4?32:128)||!Array.isArray(rule.ports)||!rule.ports.length||rule.ports.some(p=>!['TCP','UDP'].includes(p.protocol)||!Number.isInteger(p.port)||p.port<1||p.port>65535))throw Error('Egress entries require a bounded IP CIDR and explicit TCP/UDP ports; unrestricted egress is rejected.');}
}
const security={allowPrivilegeEscalation:false,readOnlyRootFilesystem:true,runAsNonRoot:true,capabilities:{drop:['ALL']}};
function build(c,check=true,settings=readJson(__dirname+'/appsettings.Openshift.json')){
 if(check)validate(c);
 const name='dma-portal-backend',labels={app:name},meta={name,namespace:c.namespace,labels};
 const mount=(name,mountPath)=>({name,mountPath,readOnly:true});
 const envFrom=secret=>[...(secret?[{secretRef:{name:secret}}]:[]),{configMapRef:{name:'dma-portal-config'}}];
 const shared=[mount('kerberos-config','/etc/kerberos'),{name:'tickets',mountPath:'/var/run/krb5'},mount('ca-bundle','/etc/company-ca')];
 const resources=(memory,limit)=>({requests:{cpu:'100m',memory},limits:{cpu:'1',memory:limit}});
 const ticket={name:'kerberos',image:c.compatImage,command:['/usr/local/bin/kerberos-ticket.sh'],envFrom:envFrom(),env:[{name:'KRB5_PRINCIPAL',valueFrom:{secretKeyRef:{name:'dma-portal-kerberos',key:'principal'}}}],securityContext:security,resources:resources('32Mi','128Mi'),volumeMounts:[...shared,mount('keytab','/run/kerberos-key'),{name:'ticket-tmp',mountPath:'/tmp'}]};
 const config={ASPNETCORE_ENVIRONMENT:'Production',Authentication__Mode:'Ldap',Authentication__DemoEnabled:'false',Authentication__Ldap__Server:c.ldapServer,Authentication__Ldap__Domain:c.domain,Authentication__Ldap__BaseDn:c.baseDn,Authentication__Ldap__CertificateFolder:'/etc/ad-ca',Authentication__Windows__AllowedDomains__0:c.domain,AllowedHosts:c.host,Cors__Origins__0:`https://${c.host}`,Legacy__Enabled:'true',Legacy__BaseUrl:'http://127.0.0.1:4001',Migration__NativeOrders:'false',Reporting__DataSource:'SqlServer',Reporting__ReferenceDatabase:'DMA',Reporting__ArchiveCommandTimeoutSeconds:'900',Kestrel__Endpoints__Https__Url:'https://0.0.0.0:8443',Kestrel__Endpoints__Https__Certificate__Path:'/etc/portal-tls/tls.crt',Kestrel__Endpoints__Https__Certificate__KeyPath:'/etc/portal-tls/tls.key',NODE_ENV:'production',HOST:'127.0.0.1',PORT:'4001',SQL_AUTH_MODE:'kerberos',SQL_TRUSTED_CONNECTION:'true',SQL_ENCRYPT:'true',SQL_TRUST_SERVER_CERTIFICATE:'false',SQL_UPDATES_ENABLED:'false',ROUTING_WRITES_ENABLED:'false',SQL_DMA_ET_VIEWS_ENABLED:'true',SQL_DMA_STREAM_ET_VIEW_ENABLED:'true',SQL_DMA_ARCHIVE_EXECUTION_VIEW_ENABLED:'true',ORDERS_DATA_SOURCE:'sqlserver',TRADE_ANALYSIS_DATA_SOURCE:'sqlserver',STREAM_ANALYSIS_DATA_SOURCE:'sqlserver',ATDL_DATA_SOURCE:'sqlserver',SQL_SERVER:c.sqlServer,SQL_PORT:String(c.sqlPort),SQL_DATABASE:'DMA',SQL_DATABASE_ORDERS:'DMA',SQL_DATABASE_ORDERS_ARCHIVE:'Arch_dma',SQL_DATABASE_TRADE_TODAY:'DMA',SQL_DATABASE_TRADE_ARCHIVE:'Arch_dma',SQL_DATABASE_STREAM_TODAY:'DMAstream',SQL_DATABASE_STREAM_ARCHIVE:'Arch_dmastream',SQL_ATDL_SERVER:c.atdlServer,SQL_ATDL_PORT:String(c.atdlPort),SQL_ATDL_DATABASE:'PostTrade',SQL_CLIENTS_LOCAL_DATABASE:'BS',SQL_ARCHIVE_REQUEST_TIMEOUT_MS:'180000',PORTAL_DATA_DIR:'/data',Portal__StateDirectory:'/data/native',Authentication__SuperAdmin__Username:'admin',MONITORING_PORTAL_URL:`https://${c.host}`,KRB5_CONFIG:'/etc/kerberos/krb5.conf',KRB5CCNAME:'FILE:/var/run/krb5/ccache',SSL_CERT_FILE:'/etc/company-ca/ca-bundle.crt',NODE_EXTRA_CA_CERTS:'/etc/company-ca/ca-bundle.crt'};
 applyApiSettings(config,settings,check);
 applySqlSettings(config,settings.LegacySql);
 if(check){
  const reference=settings?.Reporting?.ReferenceDatabase;
  if(typeof reference!=='string'||!/^[A-Za-z0-9_]+$/.test(reference))throw Error('Set ReferenceDatabase to a SQL database identifier using letters, digits and underscores.');
  const timeout=settings.Reporting.ArchiveCommandTimeoutSeconds;
  if((!Number.isInteger(timeout)&&(typeof timeout!=='string'||!/^[0-9]+$/.test(timeout)))||Number(timeout)<1||Number(timeout)>900)throw Error('Set ArchiveCommandTimeoutSeconds to an integer between 1 and 900.');
 }
 config.Portal__ServeFrontend='false';
 config.SERVICE_MONITOR_ALLOWED_HOSTS=(c.serviceMonitorAllowedHosts??[]).join(',');
 Object.assign(config,c.reporting??{});
 config.ALLOW_DEMO_AUTH='false';
 // Configuration overrides cannot change authentication or write safeguards.
 for(const key of Object.keys(c.reporting??{}))if(!/^SQL_(?:DATABASE_|CLIENT_ANALYSIS_|CURRENCY_RATES_VIEW|SPECIAL_ROUTING_VIEW|BROKERAGE_|ATDL_|CLIENTS_LOCAL_DATABASE)/.test(key))throw Error(`Unsupported reporting override: ${key}`);
 const probe=path=>({httpGet:{path,port:'https',scheme:'HTTPS'},timeoutSeconds:5,periodSeconds:10,failureThreshold:3});
 return {apiVersion:'v1',kind:'List',items:[
  {apiVersion:'v1',kind:'ServiceAccount',metadata:meta,automountServiceAccountToken:false},
  {apiVersion:'v1',kind:'ConfigMap',metadata:{...meta,name:'dma-portal-config'},data:config},
  {apiVersion:'v1',kind:'ConfigMap',metadata:{...meta,name:'dma-portal-kerberos-config'},data:{'krb5.conf':`[libdefaults]\n default_realm = ${c.realm}\n dns_lookup_realm = false\n dns_lookup_kdc = false\n rdns = false\n forwardable = false\n udp_preference_limit = 1\n[realms]\n ${c.realm} = {\n${c.kdcs.map(host=>`  kdc = ${host}`).join('\n')}\n }\n`}},
  {apiVersion:'v1',kind:'PersistentVolumeClaim',metadata:{...meta,name:'dma-portal-data'},spec:{accessModes:['ReadWriteOnce'],resources:{requests:{storage:'5Gi'}},...(c.storageClass?{storageClassName:c.storageClass}:{})}},
  {apiVersion:'apps/v1',kind:'Deployment',metadata:meta,spec:{replicas:1,strategy:{type:'Recreate'},selector:{matchLabels:labels},template:{metadata:{labels,annotations:{'checksum/config':crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex')}},spec:{nodeSelector:{'kubernetes.io/os':'linux','kubernetes.io/arch':'amd64'},imagePullSecrets:[{name:c.imagePullSecret??'dma-portal-registry'}],serviceAccountName:name,automountServiceAccountToken:false,enableServiceLinks:false,terminationGracePeriodSeconds:150,securityContext:{runAsNonRoot:true,seccompProfile:{type:'RuntimeDefault'}},initContainers:[{...ticket,name:'initial-ticket',args:['once']}],containers:[
   {name:'portal',image:c.apiImage,ports:[{name:'https',containerPort:8443}],envFrom:envFrom('dma-portal-api-secrets'),securityContext:security,resources:resources('256Mi','1Gi'),startupProbe:{...probe('/health/live'),failureThreshold:30},readinessProbe:probe('/health/ready'),livenessProbe:probe('/health/live'),volumeMounts:[...shared,mount('ad-ca','/etc/ad-ca'),mount('tls','/etc/portal-tls'),{name:'data',mountPath:'/data'},{name:'api-tmp',mountPath:'/tmp'}]},
   {name:'compatibility',image:c.compatImage,envFrom:envFrom('dma-portal-compat-secrets'),securityContext:security,resources:resources('256Mi','1Gi'),startupProbe:{exec:{command:['node','-e',"fetch('http://127.0.0.1:4001/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]},periodSeconds:10,timeoutSeconds:5,failureThreshold:30},volumeMounts:[...shared,{name:'data',mountPath:'/data'},{name:'compat-tmp',mountPath:'/tmp'}]},
   {...ticket,readinessProbe:{exec:{command:['klist','-s']},periodSeconds:30,timeoutSeconds:5}}
  ],volumes:[{name:'data',persistentVolumeClaim:{claimName:'dma-portal-data'}},{name:'tickets',emptyDir:{medium:'Memory',sizeLimit:'8Mi'}},{name:'kerberos-config',configMap:{name:'dma-portal-kerberos-config'}},{name:'keytab',secret:{secretName:'dma-portal-kerberos',items:[{key:'service.keytab',path:'service.keytab'}],defaultMode:288}},{name:'tls',secret:{secretName:'dma-portal-tls',defaultMode:288}},{name:'ad-ca',configMap:{name:'dma-portal-ad-ca'}},{name:'ca-bundle',configMap:{name:'dma-portal-ca-bundle'}},...['api-tmp','compat-tmp','ticket-tmp'].map(name=>({name,emptyDir:{sizeLimit:'128Mi'}}))]}}}},
  {apiVersion:'v1',kind:'Service',metadata:meta,spec:{selector:labels,ports:[{name:'https',port:8443,targetPort:'https'}]}},
  {apiVersion:'networking.k8s.io/v1',kind:'NetworkPolicy',metadata:meta,spec:{podSelector:{matchLabels:labels},policyTypes:['Ingress','Egress'],ingress:[{from:[{podSelector:{matchLabels:{app:'dma-portal-frontend'}}}],ports:[{protocol:'TCP',port:8443}]}],egress:[{to:[{namespaceSelector:{matchLabels:{'kubernetes.io/metadata.name':'openshift-dns'}}}],ports:[{protocol:'UDP',port:53},{protocol:'TCP',port:53},{protocol:'UDP',port:5353},{protocol:'TCP',port:5353}]},...c.egress.map(rule=>({to:[{ipBlock:{cidr:rule.cidr}}],ports:rule.ports}))]}}
 ]};
}
if(require.main===module){try{
 const [inventoryFile,settingsFile]=process.argv.slice(2);
 if(!inventoryFile)throw Error('Usage: node deploy/render.cjs /protected/backend.inventory.json [/protected/appsettings.Openshift.json]');
 const inventory=readJson(inventoryFile);
 const settings=settingsFile?readJson(settingsFile):undefined;
 console.log(JSON.stringify(build(inventory,true,settings),null,2));
}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={build,validate};
