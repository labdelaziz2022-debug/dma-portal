import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {apiRequest,setStoredToken} from '../api/client';
import type {SessionUser} from '../api/types';
export function LdapLogin(){
  const {authMode}=useAuth();const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  useEffect(()=>{
    if(authMode!=='ldap')return;
    let cancelled=false;
    void apiRequest<{localUsernameHint?:string|null}>('/api/auth/config').then(config=>{
      const hint=config.localUsernameHint;
      if(!cancelled && typeof hint==='string' && hint.length<=200 && !Array.from(hint).some(character=>character.charCodeAt(0)<32))setUsername(current=>current||hint);
    }).catch(()=>{ /* Username remains editable if discovery is unavailable. */ });
    return ()=>{cancelled=true;};
  },[authMode]);
  return <form id="ldap-login" className="user-administration" onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{
    if(window.location.protocol!=='https:')throw Error('Open the HTTPS portal address before entering your AD password.');
    const session=await apiRequest<{token:string;user:SessionUser}>('/api/auth/ldap-login',{method:'POST',body:{username,password},ldapLogin:true});
    setPassword('');setStoredToken(session.token);window.location.assign('/');
  }catch(ex){setError(ex instanceof Error?ex.message:'AD sign-in failed.');}finally{setPassword('');setBusy(false);}}}>
    <h2>Sign in with Active Directory</h2><label>AD username<input autoComplete="username" required maxLength={200} placeholder="CORP\username" value={username} onChange={e=>setUsername(e.target.value)}/></label>
    <label>AD password<input type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <p>Your AD account must be registered and approved by the portal administrator.</p>{error&&<p role="alert">{error}</p>}<button className="btn btn--primary" disabled={busy||authMode==='loading'}>{busy?'Signing in…':'Sign in with AD'}</button>
  </form>;
}
