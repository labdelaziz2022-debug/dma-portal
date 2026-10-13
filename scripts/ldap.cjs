// HTTPS desktop LDAPS profile. AD passwords remain in the sign-in request, never configuration.
const {spawn}=require('node:child_process'),crypto=require('node:crypto'),path=require('node:path'),fs=require('node:fs/promises');
const root=path.resolve(__dirname,'..'),children=[],secret=crypto.randomBytes(48).toString('hex');
const sqlMode=!process.argv.includes('--demo-data');
let stopping=false;
function stop(code=0){if(stopping)return;stopping=true;for(const child of children)child.kill();process.exitCode=code;}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
function envFor(extra,admin=false){const env={...process.env,...extra};if(!admin)delete env.Authentication__SuperAdmin__InitialPassword;return env;}
function spawnTask(cmd,args,cwd,env){const p=spawn(cmd,args,{cwd,env,stdio:'inherit',shell:process.platform==='win32'});children.push(p);return p;}
function build(){return new Promise((resolve,reject)=>{const p=spawnTask('npm',['run','build','--prefix','client'],root,envFor({VITE_API_BASE_URL:''}));p.on('error',reject);p.on('exit',code=>code===0?resolve():reject(Error('Frontend build failed.')));});}
async function main(){
  if(process.platform!=='win32')throw Error('This LDAPS profile requires Windows.');
  if((process.env.Authentication__SuperAdmin__InitialPassword?.length??0)<14)throw Error('Set your private super-admin initial passphrase first (14+ characters).');
  for(const name of ['Authentication__Ldap__Server','Authentication__Ldap__Domain','Authentication__Ldap__BaseDn'])if(!process.env[name]?.trim())throw Error(`Set ${name} locally to your approved AD configuration before starting.`);
  const sql=sqlMode?require('./localSql.cjs').localSqlEnvironment(process.env,process.platform):{ORDERS_DATA_SOURCE:'mock',TRADE_ANALYSIS_DATA_SOURCE:'mock',STREAM_ANALYSIS_DATA_SOURCE:'mock'};
  await build();if(stopping)return;
  await fs.mkdir(path.join(root,'backend/DmaPortal.Api/wwwroot'),{recursive:true});
  await fs.cp(path.join(root,'client/dist'),path.join(root,'backend/DmaPortal.Api/wwwroot'),{recursive:true,force:true});
  const node=spawnTask('npm',['run','dev'],path.join(root,'server'),envFor({NODE_ENV:'development',PORT:'4001',HOST:'127.0.0.1',SESSION_SIGNING_SECRET:secret,GATEWAY_SIGNING_SECRET:secret,...sql}));
  const api=spawnTask('dotnet',['run','--project','backend/DmaPortal.Api','--no-launch-profile'],root,envFor({ASPNETCORE_ENVIRONMENT:'Development',ASPNETCORE_URLS:'https://localhost:7443',Authentication__DemoEnabled:'false',Authentication__Mode:'Ldap',Authentication__DemoSecret:secret,
    Authentication__Ldap__Server:process.env.Authentication__Ldap__Server,Authentication__Ldap__Domain:process.env.Authentication__Ldap__Domain,Authentication__Ldap__BaseDn:process.env.Authentication__Ldap__BaseDn,Authentication__Ldap__CertificateFolder:process.env.Authentication__Ldap__CertificateFolder,
    Authentication__Windows__AllowedDomains__0:process.env.Authentication__Ldap__Domain,Legacy__Enabled:'true',Legacy__GatewaySecret:secret,Legacy__BaseUrl:'http://127.0.0.1:4001',Migration__NativeOrders:'false',Reporting__DataSource:'Demo'},true));
  for(const p of [node,api]){p.on('error',e=>{console.error(e.message);stop(1);});p.on('exit',code=>stop(code??1));}
  console.log('Open https://localhost:7443. Trust the dotnet HTTPS development certificate first; configure the AD CA folder or Windows CA trust.');
}
main().catch(error=>{console.error(error.message);stop(1);});
