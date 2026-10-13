// Local compatibility mode. No persistent secrets are stored in source control.
const {spawn}=require('node:child_process'),crypto=require('node:crypto'),path=require('node:path');
const root=path.resolve(__dirname,'..'),secret=crypto.randomBytes(48).toString('hex'),children=[];
function launch(cmd,args,cwd,env={}){const child=spawn(cmd,args,{cwd,env:{...process.env,...env},stdio:'inherit',shell:process.platform==='win32'});children.push(child);child.on('exit',code=>{if(code)stop(code);});child.on('error',error=>{console.error(error.message);stop(1);});}
let stopping=false;function stop(code=0){if(stopping)return;stopping=true;for(const child of children)child.kill();process.exitCode=code;}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
launch('npm',['run','dev'],path.join(root,'server'),{NODE_ENV:'development',PORT:'4001',HOST:'127.0.0.1',SESSION_SIGNING_SECRET:secret,GATEWAY_SIGNING_SECRET:secret,ORDERS_DATA_SOURCE:'mock',TRADE_ANALYSIS_DATA_SOURCE:'mock',STREAM_ANALYSIS_DATA_SOURCE:'mock'});
launch('dotnet',['run','--project','backend/DmaPortal.Api','--no-launch-profile'],root,{ASPNETCORE_ENVIRONMENT:'Development',ASPNETCORE_URLS:'http://127.0.0.1:4000',Authentication__DemoSecret:secret,Legacy__Enabled:'true',Legacy__GatewaySecret:secret,Legacy__BaseUrl:'http://127.0.0.1:4001',Migration__NativeOrders:'false'});
launch('npm',['run','dev'],path.join(root,'client'));
