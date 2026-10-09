import "../pages/AccessControlPage.css";
import { useState } from 'react';
import { useAuth } from '../context/AuthContext';
export function AdminLogin() {
  const {signInAdmin,authMode}=useAuth();
  const [username,setUsername]=useState('superadmin'),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  return <details className="admin-login"><summary>Super administrator sign-in</summary><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{await signInAdmin(username,password);setPassword('');}catch(ex){setError(ex instanceof Error?ex.message:'Sign-in failed');}finally{setBusy(false);}}}>
    <label>Username<input autoComplete="username" required value={username} onChange={e=>setUsername(e.target.value)}/></label>
    <label>Password<input type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}<button className="btn btn--primary" disabled={busy||authMode==='loading'}>{busy?'Signing in…':'Sign in as super administrator'}</button>
  </form></details>;
}
