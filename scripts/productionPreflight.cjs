const fs=require('node:fs'),path=require('node:path');
const fail=[];
if(!process.env.ConnectionStrings__Portal&&!process.env.Portal__StateDirectory)fail.push('Configure persistent native JSON state or Portal SQL storage');
const required=['Authentication__Ldap__Server','Authentication__Ldap__Domain','Authentication__Ldap__BaseDn','Authentication__DemoSecret','Legacy__GatewaySecret','SESSION_SIGNING_SECRET','GATEWAY_SIGNING_SECRET','SQL_SERVER','AllowedHosts','PORTAL_DATA_DIR'];
for(const name of required)if(!process.env[name]?.trim())fail.push(`${name} is required`);
if(process.env.ASPNETCORE_ENVIRONMENT!=='Production')fail.push('ASPNETCORE_ENVIRONMENT must be Production');
if(process.env.Authentication__Mode!=='Ldap')fail.push('Authentication__Mode must be Ldap');
if(process.env.Authentication__DemoEnabled!=='false')fail.push('Authentication__DemoEnabled must be false');
if(process.env.Legacy__Enabled!=='true')fail.push('Legacy__Enabled must be true while portal routes remain bridged');
if(process.env.NODE_ENV!=='production')fail.push('NODE_ENV must be production on the compatibility service');
if(process.env.Authentication__DemoSecret!==process.env.SESSION_SIGNING_SECRET)fail.push('Authentication__DemoSecret must match SESSION_SIGNING_SECRET');
if(process.env.Legacy__GatewaySecret!==process.env.GATEWAY_SIGNING_SECRET)fail.push('Legacy__GatewaySecret must match GATEWAY_SIGNING_SECRET');
for(const name of ['ORDERS_DATA_SOURCE','TRADE_ANALYSIS_DATA_SOURCE','STREAM_ANALYSIS_DATA_SOURCE'])if(process.env[name]!=='sqlserver')fail.push(`${name} must be sqlserver for live production reporting`);
if(process.env.AllowedHosts?.split(';').some(host=>!host||host.includes('*')||/REPLACE/i.test(host)))fail.push('AllowedHosts must contain the actual portal hostnames without wildcards or placeholders');
if(process.env.HOST&&!['127.0.0.1','::1','localhost'].includes(process.env.HOST))fail.push('Compatibility HOST must be loopback-only');
try{const url=new URL(process.env.Legacy__BaseUrl??'http://127.0.0.1:4001');if(!['http:','https:'].includes(url.protocol)||!['127.0.0.1','[::1]','localhost'].includes(url.hostname)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error();if(Number(url.port||(url.protocol==='https:'?443:80))!==Number(process.env.PORT??4000))fail.push('Legacy__BaseUrl port must match compatibility PORT');}catch{fail.push('Legacy__BaseUrl must be a loopback HTTP(S) URL without credentials, path or query');}
if(process.env.ALLOW_DEMO_AUTH==='true')fail.push('ALLOW_DEMO_AUTH must not be enabled');
if(process.env.SQL_UPDATES_ENABLED==='true'||process.env.ROUTING_WRITES_ENABLED==='true')fail.push('SQL maintenance writes must remain disabled for this release');
if((process.env.SQL_AUTH_MODE??'windows').toLowerCase()!=='windows'||(process.env.SQL_TRUSTED_CONNECTION??'true').toLowerCase()!=='true')fail.push('SQL must use Windows integrated authentication under the service account');
if(process.env.SQL_REPORTING_VIEWS_ENABLED!=='true')fail.push('SQL_REPORTING_VIEWS_ENABLED must be true after the DB team deploys and validates the reporting views');
for(const name of ['Authentication__DemoSecret','Legacy__GatewaySecret','SESSION_SIGNING_SECRET','GATEWAY_SIGNING_SECRET'])if((process.env[name]??'').length<32)fail.push(`${name} must contain at least 32 characters`);
const data=process.env.PORTAL_DATA_DIR;
if(data){if(!path.isAbsolute(data)||!fs.existsSync(data)||!fs.statSync(data).isDirectory())fail.push('PORTAL_DATA_DIR must be an existing absolute persistent directory');else if(/(^|[\\/])(wwwroot|dist|public)([\\/]|$)/i.test(data))fail.push('PORTAL_DATA_DIR must be outside public web content');}
const folder=process.env.Authentication__Ldap__CertificateFolder;
if(folder){if(!path.isAbsolute(folder)||!fs.existsSync(folder)||!fs.statSync(folder).isDirectory())fail.push('Authentication__Ldap__CertificateFolder must be an existing absolute directory');else if(!fs.readdirSync(folder).some(name=>/\.(cer|crt|pem)$/i.test(name)))fail.push('LDAP certificate folder has no .cer, .crt or .pem CA files');}
if(process.env.Authentication__SuperAdmin__InitialPassword&&process.env.Authentication__SuperAdmin__InitialPassword.length<14)fail.push('Super-admin bootstrap passphrase must be at least 14 characters');
if(fail.length){console.error('Production preflight failed:\n- '+fail.join('\n- '));process.exit(1);}
console.log('Production configuration preflight passed. Run the native setup, LDAPS bind, SQL/view and HTTPS smoke tests on the Windows host.');
