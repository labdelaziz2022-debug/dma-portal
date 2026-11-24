const assert=require('node:assert/strict'),express=require('../../backend/server/node_modules/express'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const previous={NODE_ENV:process.env.NODE_ENV,GATEWAY_SIGNING_SECRET:process.env.GATEWAY_SIGNING_SECRET};
 const {authRouter}=load('backend/server/src/routes/auth.ts');const app=express();app.use(express.json());app.use('/api/auth',authRouter);app.use((error,_req,res,_next)=>res.status(error.status||500).json({error:error.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.on('listening',resolve));
 const base=`http://127.0.0.1:${server.address().port}/api/auth`;
 const login=()=>fetch(base+'/dev-login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'admin@dma.local'})});
 try{
  process.env.NODE_ENV='production';process.env.GATEWAY_SIGNING_SECRET='fixture-gateway-only-secret-long-enough';
  assert.equal((await login()).status,403);assert.equal((await fetch(base+'/users')).status,403);
  process.env.NODE_ENV='development';assert.equal((await login()).status,200);assert.equal((await fetch(base+'/users')).status,200);
  process.env.NODE_ENV='production';delete process.env.GATEWAY_SIGNING_SECRET;assert.equal((await login()).status,200,'Existing explicit isolated-demo flow is preserved; startup guard is separate.');
 }finally{for(const [key,value] of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value;await new Promise(resolve=>server.close(resolve));}
 console.log('Passed: production gateway cannot mint demo sessions or enumerate demo users; local development and existing isolated-demo behavior remain intact.');
})().catch(error=>{console.error(error);process.exitCode=1});
