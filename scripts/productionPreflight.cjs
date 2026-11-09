const fs=require('node:fs'),path=require('node:path');
const fail=[];
const required=['Authentication__Ldap__Server','Authentication__Ldap__Domain','Authentication__Ldap__BaseDn','ConnectionStrings__Portal','Legacy__GatewaySecret','SESSION_SIGNING_SECRET','GATEWAY_SIGNING_SECRET','SQL_SERVER'];
for(const name of required)if(!process.env[name]?.trim())fail.push(`${name} is required`);
if(process.env.ASPNETCORE_ENVIRONMENT!=='Production')fail.push('ASPNETCORE_ENVIRONMENT must be Production');
if(process.env.Authentication__Mode!=='Ldap')fail.push('Authentication__Mode must be Ldap');
if(process.env.Authentication__DemoEnabled!=='false')fail.push('Authentication__DemoEnabled must be false');
if(process.env.ALLOW_DEMO_AUTH==='true')fail.push('ALLOW_DEMO_AUTH must not be enabled');
if(process.env.SQL_UPDATES_ENABLED==='true'||process.env.ROUTING_WRITES_ENABLED==='true')fail.push('SQL maintenance writes must remain disabled for this release');
if((process.env.SQL_AUTH_MODE??'windows').toLowerCase()!=='windows'||(process.env.SQL_TRUSTED_CONNECTION??'true').toLowerCase()!=='true')fail.push('SQL must use Windows integrated authentication under the service account');
if(process.env.SQL_REPORTING_VIEWS_ENABLED!=='true')fail.push('SQL_REPORTING_VIEWS_ENABLED must be true after the DB team deploys and validates the reporting views');
for(const name of ['Legacy__GatewaySecret','SESSION_SIGNING_SECRET','GATEWAY_SIGNING_SECRET'])if((process.env[name]??'').length<32)fail.push(`${name} must contain at least 32 characters`);
const folder=process.env.Authentication__Ldap__CertificateFolder;
if(folder){if(!path.isAbsolute(folder)||!fs.existsSync(folder)||!fs.statSync(folder).isDirectory())fail.push('Authentication__Ldap__CertificateFolder must be an existing absolute directory');else if(!fs.readdirSync(folder).some(name=>/\.(cer|crt|pem)$/i.test(name)))fail.push('LDAP certificate folder has no .cer, .crt or .pem CA files');}
if(process.env.Authentication__SuperAdmin__InitialPassword&&process.env.Authentication__SuperAdmin__InitialPassword.length<14)fail.push('Super-admin bootstrap passphrase must be at least 14 characters');
if(fail.length){console.error('Production preflight failed:\n- '+fail.join('\n- '));process.exit(1);}
console.log('Production configuration preflight passed. Run the native setup, LDAPS bind, SQL/view and HTTPS smoke tests on the Windows host.');
