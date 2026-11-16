const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function localRuntimeEnvironment(input=process.env){
 const env={...input};
 const base=input.PORTAL_DATA_DIR||path.join(input.LOCALAPPDATA||path.join(os.homedir(),'.local','share'),'DMA-Portal','data');
 if(!path.isAbsolute(base))throw Error('PORTAL_DATA_DIR must be an absolute private directory.');
 const file=input.LOCALAPPDATA?path.join(input.LOCALAPPDATA,'DMA-Portal','local-config.json'):null;
 if(file&&fs.existsSync(file)){
  let bytes=fs.readFileSync(file);let text=bytes[0]===0xff&&bytes[1]===0xfe?bytes.subarray(2).toString('utf16le'):bytes.toString('utf8').replace(/^\uFEFF/,'');
  const saved=JSON.parse(text);
  const values={SQL_SERVER:saved.SqlServer,SQL_DATABASE:saved.SqlDatabase,SQL_DRIVER:saved.SqlDriver,Authentication__Ldap__Server:saved.AdServer,Authentication__Ldap__Domain:saved.AdDomain,Authentication__Ldap__BaseDn:saved.AdBaseDn,Authentication__Ldap__CertificateFolder:saved.CertificateFolder};
  for(const[key,value]of Object.entries(values))if(!env[key]&&typeof value==='string'&&value.trim())env[key]=value;
 }
 env.PORTAL_DATA_DIR=base;env.Portal__StateDirectory=env.Portal__StateDirectory||path.join(base,'native');
 env.Authentication__SuperAdmin__Username=env.Authentication__SuperAdmin__Username||'admin';
 if(!env.Authentication__SuperAdmin__InitialPassword){env.Authentication__SuperAdmin__InitialPassword='admin123';env.Authentication__SuperAdmin__AllowLocalTestPassword='true';}
 require('./localAdminPassword.cjs').assertLocalAdminPassword(env);
 return env;
}
module.exports={localRuntimeEnvironment};
