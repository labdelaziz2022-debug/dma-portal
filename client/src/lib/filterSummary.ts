/** Explicit labels keep paging, sort settings and default scopes out of the active-filter count. */
export function describeActiveFilters(values:object, labels:Record<string,string>):string[] {
 const input=values as Record<string,unknown>;
 return Object.entries(labels).flatMap(([key,label])=>{
  const value=input[key];
  if(value===undefined||value===null||value===''||(typeof value==='string'&&value.trim().toLowerCase()==='all'))return [];
  const text=Array.isArray(value)?value.join(', '):String(value);
  return text.trim()?[`${label}: ${text}`]:[];
 });
}
