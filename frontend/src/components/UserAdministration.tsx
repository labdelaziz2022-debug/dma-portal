import {DeskAdministration,type PortalDesk} from './DeskAdministration';
import {PortalSelect} from './PortalSelect';
import {useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {apiRequest,setStoredToken} from '../api/client';
interface DirectoryUser {id:string;username:string;displayName:string;role:string;desks:string[];canRevealNin:boolean;enabled:boolean;issuer:string|null;subject:string|null;pendingIssuer:string|null;pendingSubject:string|null;pendingName:string|null;revision:string}
const draft=():DirectoryUser=>({id:'',username:'',displayName:'',role:'et_member',desks:['egypt'],canRevealNin:false,enabled:true,issuer:null,subject:null,pendingIssuer:null,pendingSubject:null,pendingName:null,revision:''});
export function UserAdministration() {
  const cache=useQueryClient(),key=['directory-users'];
  const query=useQuery({queryKey:key,queryFn:({signal})=>apiRequest<{users:DirectoryUser[]}>('/api/admin/users',{signal}),refetchInterval:30000});
  const desksQuery=useQuery({queryKey:['directory-desks'],queryFn:({signal})=>apiRequest<{desks:PortalDesk[]}>('/api/admin/desks',{signal}),refetchInterval:30000});
  const desks=desksQuery.data?.desks??[];
  const [edit,setEdit]=useState<DirectoryUser|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[current,setCurrent]=useState(''),[password,setPassword]=useState('');
  const local=edit?.issuer==='dma:portal-password';
  async function action(work:()=>Promise<unknown>) {setBusy(true);setError('');try{await work();await cache.invalidateQueries({queryKey:key});}catch(e){setError(e instanceof Error?e.message:'Operation failed');}finally{setBusy(false);}}
  return <section className="access-panel user-administration"><h2>Portal users</h2><p>Create portal accounts with separate passwords or register Active Directory users. Never enter a company password here.</p>
    {desksQuery.isError&&<p role="alert">{desksQuery.error.message}</p>}
    {desksQuery.isSuccess&&<DeskAdministration desks={desks} users={query.data?.users??[]} onChanged={()=>Promise.all([cache.invalidateQueries({queryKey:['directory-desks']}),cache.invalidateQueries({queryKey:key})])}/>}
    <button className="btn btn--primary" disabled={busy} onClick={()=>{
      setEdit({...draft(),issuer:'dma:portal-password',username:'portal:',desks:desks[0]?[desks[0].id]:[]});setError('');
    }}>Add portal user</button>
    <button className="btn btn--secondary" onClick={()=>{setEdit({...draft(),desks:desks.some(d=>d.id==='egypt')?['egypt']:desks[0]?[desks[0].id]:[]});setError('');}}>Add AD user</button><button className="btn btn--ghost" onClick={()=>void query.refetch()}>Refresh users</button>
    {query.isPending&&<p>Loading users…</p>}{query.isError&&<p role="alert">{query.error.message}</p>}{error&&<p role="alert">{error}</p>}
    {query.data?.users.length===0&&<p>No directory users yet. Add their name and exact directory username.</p>}
    {edit&&<form key={edit.id||edit.issuer||'directory'} onSubmit={e=>{
      e.preventDefault();
      const fields=new FormData(e.currentTarget);
      const portalPassword=fields.get('portalPassword');
      if(local&&portalPassword!==fields.get('confirmPassword')){setError('Passwords do not match.');return;}
      void action(async()=>{await apiRequest(edit.id?`/api/admin/users/${edit.id}`:'/api/admin/users',{method:edit.id?'PUT':'POST',body:local&&portalPassword?{...edit,portalPassword}:edit});setEdit(null);});}}><h3>{edit.id?'Edit user':local?'Add portal user':'Add AD user'}</h3>
      <label>Full name<input required maxLength={200} value={edit.displayName} onChange={e=>setEdit({...edit,displayName:e.target.value})}/></label>
      {local?<><label>Portal username<input required maxLength={64} pattern="[A-Za-z0-9][A-Za-z0-9._\-]*" placeholder="alex" value={edit.username.slice(7)} onChange={e=>setEdit({...edit,username:'portal:'+e.target.value})}/></label>
      <p>Sign in as <strong>{edit.username.slice(7)}</strong>. Use 14–128 characters for the password.{edit.id?' Leave both fields blank to keep the password. Resetting it signs out this user.':''}</p>
      <label>{edit.id?'Reset password':'Portal password'}<input name="portalPassword" type="password" autoComplete="new-password" minLength={14} maxLength={128} required={!edit.id}/></label>
      <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={14} maxLength={128} required={!edit.id}/></label>
      </>:<>      <label>AD username (DOMAIN\username) / UPN<input required maxLength={200} placeholder="DOMAIN\username" value={edit.username} onChange={e=>setEdit({...edit,username:e.target.value})}/></label><p>Use the exact username supplied by company sign-in. Renaming an approved entry does not change its bound directory identity; remove and recreate to replace it.</p></>}
      <label>Portal role<PortalSelect value={edit.role} onChange={e=>setEdit({...edit,role:e.target.value})}><option value="et_member">ET member</option><option value="brokerage_support">Brokerage support</option></PortalSelect></label>
      <fieldset><legend>Desk access</legend>{desks.map(d=><label key={d.id}><input type="checkbox" checked={edit.desks.includes(d.id)} onChange={e=>setEdit({...edit,desks:e.target.checked?[...edit.desks,d.id]:edit.desks.filter(x=>x!==d.id)})}/>{d.name}</label>)}</fieldset>
      <label><input type="checkbox" checked={edit.canRevealNin} onChange={e=>setEdit({...edit,canRevealNin:e.target.checked})}/>May reveal NIN</label><label><input type="checkbox" checked={edit.enabled} onChange={e=>setEdit({...edit,enabled:e.target.checked})}/>Access enabled</label>
      <button className="btn btn--primary" disabled={busy||!edit.desks.length||!desksQuery.isSuccess}>Save user</button><button type="button" className="btn btn--ghost" disabled={busy} onClick={()=>setEdit(null)}>Cancel</button>
    </form>}
    <div className="directory-user-list">{query.data?.users.map(u=><article key={u.id}><h3>{u.displayName}</h3><p>{u.username} · {u.role} · {u.enabled?'Enabled':'Disabled'} · {u.issuer==='dma:portal-password'?'Portal password':u.subject?'Directory identity approved':u.pendingSubject?'Awaiting your identity approval':'Awaiting first company sign-in'}</p><small>Desks: {u.desks.map(id=>desks.find(d=>d.id===id)?.name??id).join(', ')} · Reveal NIN: {u.canRevealNin?'Yes':'No'}</small>
      <button className="btn btn--secondary" disabled={busy} onClick={()=>{setEdit(structuredClone(u));setError('');}}>Edit user</button>
      <button className="btn btn--ghost" disabled={busy} onClick={()=>void action(()=>apiRequest(`/api/admin/users/${u.id}`,{method:'PUT',body:{...u,enabled:!u.enabled}}))}>{u.enabled?'Disable access':'Enable access'}</button>
      <button className="btn btn--ghost" disabled={busy} onClick={()=>{void action(()=>apiRequest(`/api/admin/users/${u.id}`,{method:'DELETE',params:{revision:u.revision},reviewContext:{User:u.displayName,Username:u.username,Effect:'Remove portal access only; Active Directory is unchanged.'}}));}}>Remove user</button>
      {u.pendingSubject&&<div><p>Directory name: {u.pendingName}</p><p className="directory-identity">Issuer: {u.pendingIssuer}<br/>Subject: {u.pendingSubject}</p><p>Verify this identity with your directory administrator before approving. Approval binds this entry to that directory identity.</p><button className="btn btn--primary" disabled={busy||!u.enabled} onClick={()=>{void action(()=>apiRequest(`/api/admin/users/${u.id}/approve`,{method:'POST',body:{revision:u.revision},reviewContext:{Username:u.username,Issuer:u.pendingIssuer??'',Subject:u.pendingSubject??'',Effect:'Bind this verified directory identity to the portal user.'}}));}}>Approve directory identity</button></div>}
    </article>)}</div>
    <details><summary>Change super administrator password</summary><form onSubmit={e=>{e.preventDefault();void action(async()=>{await apiRequest('/api/auth/admin-password',{method:'POST',body:{currentPassword:current,newPassword:password}});setCurrent('');setPassword('');setStoredToken(null);window.dispatchEvent(new Event('dma-portal.session-expired'));window.location.assign('/');});}}>
      <p>Changing the password signs out all super administrator sessions.</p><label>Current password<input type="password" autoComplete="current-password" required maxLength={128} value={current} onChange={e=>setCurrent(e.target.value)}/></label><label>New passphrase (14–128 characters)<input type="password" autoComplete="new-password" minLength={14} maxLength={128} required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="btn btn--primary" disabled={busy}>Change password & sign out</button>
    </form></details>
  </section>;
}
