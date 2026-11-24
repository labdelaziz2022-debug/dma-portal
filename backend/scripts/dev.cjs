// Local compatibility mode. No persistent secrets are stored in source control.
const {spawn}=require('node:child_process'),crypto=require('node:crypto'),path=require('node:path');
const {lanUrls}=require('./lan.cjs');
const sqlMode=process.argv.includes('--sql');
const local=require('./localRuntime.cjs').localRuntimeEnvironment(process.env);
const localTest=local.Authentication__SuperAdmin__AllowLocalTestPassword==='true'&&['admin123','superadmin12'].includes(local.Authentication__SuperAdmin__InitialPassword);
const shareMode=process.argv.includes('--share')&&!localTest;
if(localTest)console.log('Local test administrator enabled. Open http://localhost:5173 and sign in as admin. LAN sharing is disabled until a strong administrator passphrase is configured.');
let sqlEnv={};
try{if(sqlMode)sqlEnv=require('./localSql.cjs').localSqlEnvironment(local,process.platform);}catch(error){console.error(error.message);process.exit(1);}
const root=path.resolve(__dirname, '../..'),secret=crypto.randomBytes(48).toString('hex'),children=[];
function launch(cmd,args,cwd,env={},administrator=false){const childEnv={...local,...env};if(!administrator){delete childEnv.Authentication__SuperAdmin__InitialPassword;delete childEnv.ConnectionStrings__Portal;}const child=spawn(cmd,args,{cwd,env:childEnv,stdio:'inherit',shell:process.platform==='win32'});children.push(child);child.on('exit',code=>{if(code)stop(code);});child.on('error',error=>{console.error(error.message);stop(1);});}
let stopping=false;function stop(code=0){if(stopping)return;stopping=true;for(const child of children)child.kill();process.exitCode=code;}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
launch('npm',['run','dev'],path.join(root,'backend/server'),{NODE_ENV:'development',PORT:'4001',HOST:'127.0.0.1',SESSION_SIGNING_SECRET:secret,GATEWAY_SIGNING_SECRET:secret,ORDERS_DATA_SOURCE:'mock',TRADE_ANALYSIS_DATA_SOURCE:'mock',STREAM_ANALYSIS_DATA_SOURCE:'mock',ATDL_DATA_SOURCE:'mock',...sqlEnv});
launch('dotnet',['run','--project','backend/DmaPortal.Api','--no-launch-profile'],root,{ASPNETCORE_ENVIRONMENT:'Development',ASPNETCORE_URLS:'http://127.0.0.1:4000',Authentication__DemoSecret:secret,Legacy__Enabled:'true',Legacy__GatewaySecret:secret,Legacy__BaseUrl:'http://127.0.0.1:4001',Migration__NativeOrders:'false',...(sqlMode?{Authentication__Mode:'Local',Authentication__DemoEnabled:'false',Reporting__DataSource:'Demo'}:{})},true);
launch('npm',shareMode?['run','dev','--','--host','0.0.0.0']:['run','dev'],path.join(root,'frontend/client'));
if(shareMode){
 const urls=lanUrls(5173);
 console.log('\nEFG ET Portal LAN sharing is enabled.');
 console.log('Keep this terminal open. Share one of these addresses with a person on the same network or VPN:');
 if(urls.length)for(const item of urls)console.log(`  ${item.url}  (${item.adapter})`);
 else console.log('  No LAN IPv4 address was detected. Run ipconfig and use http://YOUR_IPV4:5173.');
 console.log('Only port 5173 is exposed; API ports 4000 and 4001 remain local to this machine.');
 console.log('If another computer cannot connect, allow TCP 5173 on the Windows Private firewall profile.\n');
}
