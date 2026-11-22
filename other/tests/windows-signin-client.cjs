const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
let token=null,redirect=null;const calls=[];
global.window={location:{origin:'https://portal.test',pathname:'/',assign:path=>{redirect=path}},sessionStorage:{},history:{replaceState(){}}};
const user={id:'ad-alice',displayName:'Alice',role:'et_member'};
const client={getStoredToken:()=>token,setStoredToken:value=>{token=value},apiRequest:async(path,options)=>{calls.push({path,options});if(path==='/api/auth/config')return {mode:'windows'};if(path==='/api/auth/windows-login')return {token:'windows_session',user};if(path==='/api/auth/me')return {user};if(path==='/api/auth/logout')return;throw Error(path)}};
function moduleFor(){return load('frontend/client/src/api/sso.ts',{'./client':client,'oidc-client-ts':{UserManager:class{constructor(){throw Error('OIDC must not initialize in Windows mode')}},WebStorageStateStore:class{}}});}
(async()=>{let sso=moduleFor();assert.deepEqual(await sso.initializeAuthentication(),{mode:'windows',user:null,token:null});await sso.signInCompany();assert.equal(token,'windows_session');assert.equal(redirect,'/');assert.equal(calls.find(c=>c.path==='/api/auth/windows-login').options.windowsLogin,true);
sso=moduleFor();assert.equal((await sso.initializeAuthentication()).user.id,'ad-alice');await sso.signOutCompany();assert.equal(token,null);assert(calls.some(c=>c.path==='/api/auth/logout'));
console.log('Passed: Windows login request marker, session restore, logout and no OIDC dependency.');})().catch(e=>{console.error(e);process.exitCode=1});
