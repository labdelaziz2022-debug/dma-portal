export function requestTimeoutMs(path:string,params:Record<string,unknown>|undefined,configured:number,override?:number):number {
 const fallback=Number.isFinite(configured)&&configured>0?configured:180000;
 const archive=params?.source==='historical'||path.startsWith('/api/screens/atdl-analysis')||path==='/api/screens/performance/reference';
 return override??(archive?Math.max(300000,fallback):fallback);
}
