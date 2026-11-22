// HTTPS desktop LDAPS profile. AD passwords remain in the sign-in request.
const {spawn}=require('node:child_process'),crypto=require('node:crypto'),path=require('node:path'),fs=require('node:fs/promises');
const root=path.resolve(__dirname, '../..'),children=new Set(),secret=crypto.randomBytes(48).toString('hex');
const sqlMode=!process.argv.includes('--demo-data');
const local=require('./localRuntime.cjs').localRuntimeEnvironment(process.env);
let stopping=false;
function envFor(extra,admin=false){const env={...local,...extra};if(!admin){delete env.Authentication__SuperAdmin__InitialPassword;delete env.ConnectionStrings__Portal;}return env;}
function stop(code=0){
  if(stopping)return;stopping=true;process.exitCode=code;
  for(const child of children){
    if(process.platform==='win32' && child.pid)spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{stdio:'ignore',env:envFor({})});
    else child.kill();
  }
}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
function spawnTask(cmd,args,cwd,env){const p=spawn(cmd,args,{cwd,env,stdio:'inherit',shell:process.platform==='win32'});children.add(p);p.on('exit',()=>children.delete(p));return p;}
function checked(cmd,args,cwd,env){return new Promise((resolve,reject)=>{const p=spawnTask(cmd,args,cwd,env);p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error(`${cmd} failed (${code}). Read the diagnostic above.`)));});}
async function main(){
  if(process.platform!=='win32')throw Error('This LDAPS profile requires Windows.');
  require('./localAdminPassword.cjs').assertLocalAdminPassword(local);
  for(const name of ['Authentication__Ldap__Server','Authentication__Ldap__Domain','Authentication__Ldap__BaseDn'])if(!local[name]?.trim())throw Error(`Set ${name} locally to your approved AD configuration before starting.`);
  const sql=sqlMode?require('./localSql.cjs').localSqlEnvironment(local,process.platform):{ORDERS_DATA_SOURCE:'mock',TRADE_ANALYSIS_DATA_SOURCE:'mock',STREAM_ANALYSIS_DATA_SOURCE:'mock'};
  const localDomain=process.env.USERDOMAIN,localUser=process.env.USERNAME;
  const usernameHint=localDomain && localUser && localDomain.toLowerCase()===local.Authentication__Ldap__Domain.toLowerCase()?`${localDomain}\\${localUser}`:'';
  const apiEnv=envFor({ASPNETCORE_ENVIRONMENT:'Development',ASPNETCORE_URLS:'https://localhost:7443',Authentication__DemoEnabled:'false',Authentication__Mode:'Ldap',Authentication__DemoSecret:secret,Authentication__Ldap__LocalUsernameHint:usernameHint,
    Authentication__Windows__AllowedDomains__0:local.Authentication__Ldap__Domain,Legacy__Enabled:'true',Legacy__GatewaySecret:secret,Legacy__BaseUrl:'http://127.0.0.1:4001',Migration__NativeOrders:'false',Reporting__DataSource:'Demo'},true);
  await checked('dotnet',['build','backend/DmaPortal.Api','-c','Release'],root,apiEnv);if(stopping)return;
  await checked('dotnet',['run','--project','backend/DmaPortal.Api','-c','Release','--no-build','--no-launch-profile','--','--check-local-setup'],root,apiEnv);if(stopping)return;
  if(sqlMode){await checked('npm',['run','db:connect'],path.join(root,'backend/server'),envFor({...sql}));if(stopping)return;await checked('npm',['run','db:orders'],path.join(root,'backend/server'),envFor({...sql}));if(stopping)return;}
  await checked('npm',['run','build','--prefix','client'],root,envFor({VITE_API_BASE_URL:''}));if(stopping)return;
  await fs.mkdir(path.join(root,'backend/DmaPortal.Api/wwwroot'),{recursive:true});
  await fs.cp(path.join(root,'frontend/client/dist'),path.join(root,'backend/DmaPortal.Api/wwwroot'),{recursive:true,force:true});
  const node=spawnTask('npm',['run','dev'],path.join(root,'backend/server'),envFor({NODE_ENV:'development',PORT:'4001',HOST:'127.0.0.1',SESSION_SIGNING_SECRET:secret,GATEWAY_SIGNING_SECRET:secret,...sql}));
  const api=spawnTask('dotnet',['run','--project','backend/DmaPortal.Api','-c','Release','--no-build','--no-launch-profile'],root,apiEnv);
  for(const p of [node,api]){p.on('error',e=>{console.error(e.message);stop(1);});p.on('exit',code=>stop(code??1));}
  console.log('Open https://localhost:7443 after the API reports it is listening.');
}
main().catch(error=>{console.error(error.message);stop(1);});
