import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {apiRequest} from '../api/client';
export function LdapLogin(){
  const {authMode,signInWithCredentials,signIn}=useAuth();const [username,setUsername]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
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
    await signInWithCredentials(username,password);setPassword('');
  }catch(ex){setError(ex instanceof Error?ex.message:'AD sign-in failed.');}finally{setPassword('');setBusy(false);}}}>
    <h2>Sign in with Active Directory</h2><label>Username<input autoComplete="username" required maxLength={200} placeholder="DOMAIN\username or admin" value={username} onChange={e=>setUsername(e.target.value)}/></label>
    <label>Password<input type="password" autoComplete="current-password" required maxLength={256} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}<button className="btn btn--primary" disabled={busy||authMode==='loading'}>{busy?'Signing in…':'Sign in'}</button>
    {(authMode==='oidc'||authMode==='windows')&&<button type="button" className="btn btn--secondary" disabled={busy} onClick={()=>void signIn()}>Continue with company sign-in</button>}
  </form>;
}
