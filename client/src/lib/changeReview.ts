export interface ChangeReview {
  action: 'Insert' | 'Update' | 'Delete' | 'Cancel orders';
  area: string;
  record: string;
  fields: { name: string; value: string }[];
}
const noReview = new Set(['/api/auth/dev-login','/api/auth/admin-login','/api/auth/ldap-login','/api/auth/windows-login','/api/auth/logout']);
const secret = /password|passphrase|secret|token|credential|connectionstring|query|certificate/i;
const ignored = new Set(['revision','expectedSource']);
const readable = (key:string) => key.replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
function safeValue(value:unknown,key:string,depth=0):unknown {
  if(secret.test(key))return 'Hidden for privacy';
  if(value===null||value===undefined)return 'Not set';
  if(typeof value==='boolean')return value?'Yes':'No';
  if(typeof value==='string')return value.length>300?value.slice(0,300)+'…':value;
  if(depth>3)return 'Additional details';
  if(Array.isArray(value))return value.length>10?`${value.length} items`:value.map(v=>safeValue(v,key,depth+1));
  if(typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([k])=>!ignored.has(k)).map(([k,v])=>[readable(k),safeValue(v,k,depth+1)]));
  return value;
}
export function describeChange(path:string,method:string,body:unknown):ChangeReview|null {
  path=path.split('?')[0];
  if(method==='GET'||noReview.has(path)||path.endsWith('/refresh')||path.endsWith('/database/connection'))return null;
  const data=body&&typeof body==='object'?body as Record<string,unknown>:{};
  // Filter drafts save automatically; record/configuration changes use this review.
  if(/^\/api\/screens\/tasks(?:\/|$)/.test(path))return null;
  if(path==='/api/screens/user-settings'||path==='/api/screens/service-management/test')return null;
  if(path.endsWith('/acknowledge')||/^\/api\/screens\/monitoring\/cards\/[^/]+\/mute$/.test(path))return null;
  if(/^\/api\/screens\/account-codes\/(search|export|coverage)$/.test(path))return null;
  const action=path==='/api/screens/force-cancel/send'&&method==='POST'?'Cancel orders':method==='DELETE'||path.endsWith('/manage/delete')||/^\/api\/screens\/b2broker\/[^/]+\/manage\/[^/]+\/delete$/.test(path)?'Delete':path.endsWith('/create')||path.endsWith('/import')||(method==='POST'&&['/api/screens/tasks','/api/screens/service-management','/api/admin/users','/api/admin/desks','/api/screens/access-control/client-list-groups'].includes(path))?'Insert':'Update';
  const parts=path.replace(/^\/api\/(screens\/)?/,'').split('/');
  const area=parts[0]==='router'?'Routing configuration':parts[0]==='admin'?'User administration':readable(parts[0]);
  const fields:ChangeReview['fields']=[];
  const before=data.before&&typeof data.before==='object'?data.before as Record<string,unknown>:null;
  const after=data.after&&typeof data.after==='object'?data.after as Record<string,unknown>:null;
  for(const [key,value] of Object.entries(after??(action==='Delete'&&before?before:data))){
    if(ignored.has(key)||key==='before')continue;
    if(after&&before&&JSON.stringify(before[key])===JSON.stringify(value))continue;
    const formatted=safeValue(value,key);
    const next=typeof formatted==='string'?formatted:JSON.stringify(formatted);
    const old=action==='Update'&&before&&key in before?safeValue(before[key],key):undefined;
    fields.push({name:readable(key),value:old===undefined?String(next):`${typeof old==='string'?old:JSON.stringify(old)} → ${next}`});
  }
  if(before){
    for(const key of ['localBrokerMarketId','marketId','brokerId','brokerCode','localBrokerId','b2bBrokerId'])if(key in before)fields.unshift({name:readable(key),value:String(safeValue(before[key],key))});
  }
  return {action,area,record:parts.slice(1).map(p=>{try{return decodeURIComponent(p)}catch{return p}}).join(' / ')||'New record',fields:fields.slice(0,30)};
}
let tail:Promise<void>=Promise.resolve();
export function confirmChange(review:ChangeReview,signal?:AbortSignal,isCurrent:()=>boolean=()=>true):Promise<boolean> {
  const result=tail.then(()=>isCurrent()?showReview(review,signal):false);
  tail=result.then(()=>undefined,()=>undefined);
  return result;
}
function showReview(review:ChangeReview,signal?:AbortSignal):Promise<boolean> {
  if(signal?.aborted)return Promise.resolve(false);
  if(typeof document==='undefined')return Promise.resolve(false);
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');dialog.className='portal-change-review';
    dialog.setAttribute('aria-label','Review and confirm change');
    const element=(tag:string,text:string,className?:string)=>{const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node;};
    dialog.append(element('span','CHANGE REVIEW','portal-change-review__eyebrow'),element('h2',`${review.action==='Cancel orders'?'Confirm force cancellation':review.action==='Delete'?'Confirm deletion':'Review before saving'}`),element('p',`${review.action} · ${review.area}`,'portal-change-review__subtitle'));
    dialog.append(element('p',`Record: ${review.record}`,'portal-change-review__record'));
    const details=document.createElement('dl');
    for(const field of review.fields){const row=document.createElement('div');row.append(element('dt',field.name),element('dd',field.value));details.append(row)}
    if(review.fields.length)dialog.append(details);
    const note=review.action==='Cancel orders'?'This will POST force-cancellation actions for the reviewed orders to the saved API. repeatPerformedActions is true. A timeout does not prove the orders were unchanged. No automatic retries will run.':review.action==='Delete'?'This will delete the selected record. Check its details before confirming.':'Check the proposed values before confirming. Server validation and permissions still apply.';
    dialog.append(element('p',note,'portal-change-review__notice'));
    const actions=document.createElement('div');actions.className='portal-change-review__actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.autofocus=true;
    const confirm=document.createElement('button');confirm.type='button';confirm.textContent=review.action==='Cancel orders'?'Confirm and POST':review.action==='Delete'?'Confirm delete':'Confirm and save';confirm.className=review.action==='Delete'||review.action==='Cancel orders'?'is-danger':'is-primary';
    actions.append(cancel,confirm);dialog.append(actions);
    let finished=false;
    const finish=(accepted:boolean)=>{if(finished)return;finished=true;signal?.removeEventListener('abort',abort);window.removeEventListener('popstate',abort);window.removeEventListener('dma-portal.session-expired',abort);dialog.close();dialog.remove();resolve(accepted)};
    const abort=()=>finish(false);
    cancel.onclick=()=>finish(false);confirm.onclick=()=>finish(true);
    dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false)});
    dialog.addEventListener('close',()=>finish(false));
    signal?.addEventListener('abort',abort,{once:true});window.addEventListener('popstate',abort);window.addEventListener('dma-portal.session-expired',abort);
    (document.querySelector('.v2-main, .app-shell__content')??document.body).append(dialog);
    try{dialog.showModal();}catch{finish(false)}
  });
}
