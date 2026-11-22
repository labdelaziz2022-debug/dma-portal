const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const keys=['NODE_ENV','SESSION_SIGNING_SECRET','GATEWAY_SIGNING_SECRET','ALLOW_DEMO_AUTH'],before=Object.fromEntries(keys.map(key=>[key,process.env[key]]));
try{
 Object.assign(process.env,{NODE_ENV:'production',SESSION_SIGNING_SECRET:'a'.repeat(40),GATEWAY_SIGNING_SECRET:'b'.repeat(40),ALLOW_DEMO_AUTH:'false'});
 const {assertDemoAuthConfiguration}=load('backend/server/src/middleware/auth.ts');assert.doesNotThrow(assertDemoAuthConfiguration);
 process.env.ALLOW_DEMO_AUTH='true';assert.throws(assertDemoAuthConfiguration,/disable demo/);
 process.env.ALLOW_DEMO_AUTH='false';process.env.GATEWAY_SIGNING_SECRET='short';assert.throws(assertDemoAuthConfiguration,/strong signing/);
}finally{for(const[key,value]of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
console.log('Passed: production gateway starts with strong keys and demo disabled; short keys and demo override fail closed.');
