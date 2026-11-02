/** Keep identifiers distinct from display names; never infer an ID from account text. */
export function OrderIdentity({id,name,kind}:{id?:number|null;name?:string|null;kind:'Client'|'IB'}){
 return <span className="order-identity"><span className="order-identity__id">{kind} ID <strong>{id??'—'}</strong></span><span className="order-identity__name">{name||'—'}</span></span>;
}
