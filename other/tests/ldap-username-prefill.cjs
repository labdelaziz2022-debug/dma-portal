const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
async function check(mode,typed,expected){
 const state=[],effects=[];let index=0,calls=0;
 const component=load('frontend/client/src/components/LdapLogin.tsx',{
  react:{useState:initial=>{const i=index++;state[i]=initial;return [initial,next=>{state[i]=typeof next==='function'?next(state[i]):next}];},useEffect:effect=>effects.push(effect)},
  '../context/AuthContext':{useAuth:()=>({authMode:mode})},
  '../api/client':{apiRequest:async()=>{calls++;return{localUsernameHint:'CORP\\tester'};},setStoredToken:()=>{throw Error('Prefill must not authenticate')}}
 });
 component.LdapLogin();for(const effect of effects)effect();
 if(typed)state[0]=typed;
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(state[0],expected);assert.equal(state[1],'');assert.equal(calls,mode==='ldap'?1:0);
}
(async()=>{
 await check('ldap','','CORP\\tester');
 await check('ldap','CORP\\other','CORP\\other');
 await check('windows','','');
 console.log('Passed: LDAP username prefill, no overwrite of user input, no password prefill or automatic login, and no lookup for other modes.');
})().catch(error=>{console.error(error);process.exitCode=1});
