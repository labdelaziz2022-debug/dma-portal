const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
let token='windows_ad_session',redirect=null;const calls=[];
global.window={location:{origin:'https://localhost:7443',pathname:'/',assign:p=>{redirect=p}},sessionStorage:{},history:{replaceState(){}}};let scrolled=false;
global.document={getElementById:id=>id==='ldap-login'?{scrollIntoView:()=>{scrolled=true}}:null};
const client={getStoredToken:()=>token,setStoredToken:value=>{token=value},apiRequest:async(path,options)=>{calls.push({path,options});if(path==='/api/auth/config')return{mode:'ldap'};if(path==='/api/auth/me')return{user:{id:'ad-test',displayName:'AD User'}};if(path==='/api/auth/logout')return;throw Error(path)}};
const sso=load('frontend/src/api/sso.ts',{'./client':client,'oidc-client-ts':{UserManager:class{constructor(){throw Error('OIDC must not initialize for LDAPS')}},WebStorageStateStore:class{}}});
(async()=>{const session=await sso.initializeAuthentication();assert.equal(session.mode,'ldap');assert.equal(session.user.id,'ad-test');await sso.signInCompany();assert(scrolled);assert(!calls.some(c=>c.path==='/api/auth/windows-login'));await sso.signOutCompany();assert.equal(token,null);assert.equal(redirect,'/');console.log('Passed: LDAPS session restore, credential-form navigation, logout and no OIDC/Windows handshake.');})().catch(e=>{console.error(e);process.exitCode=1});
