/** Serializes applied, non-sensitive filter values into a stable, shareable URL. */
export function filtersToSearchParams<T extends object>(
  current:T,
  defaults:T,
  always:readonly (keyof T)[]=[]
):URLSearchParams {
  const params=new URLSearchParams();
  const forced=new Set<keyof T>(always);
  for(const key of Object.keys(current).sort() as (keyof T)[]){
    const value=current[key] as unknown;
    if(typeof value!=='string'||!value||(!forced.has(key)&&value===(defaults[key] as unknown)))continue;
    params.set(String(key),value);
  }
  return params;
}
