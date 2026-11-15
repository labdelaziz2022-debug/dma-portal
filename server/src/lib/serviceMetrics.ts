import {sessionProbe,type SessionProbe,type StateTranslations} from './serviceSessions';
import { lookup } from 'dns/promises';
import { isIP } from 'net';
import http from 'http';
import https from 'https';
import { AppError, badRequest } from './errors';

export function approvedMetricsUrl(input: string, checkApproval = true, approvedEndpoints:readonly string[]=[]): URL {
  let url: URL;
  try { url = new URL(input); } catch { throw badRequest('Enter a valid HTTP(S) metrics URL.'); }
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password || url.hash || url.search) throw badRequest('Use an HTTP(S) URL without credentials, query strings or fragments.');
  const host=url.hostname.replace(/^\[|\]$/g,'').toLowerCase();
  if(host.includes('*'))throw badRequest('Approve an exact endpoint, not a wildcard host.');
  const approved=(process.env.SERVICE_MONITOR_ALLOWED_HOSTS??'').split(',').map(value=>value.trim().toLowerCase()).filter(Boolean);
  if (checkApproval && !approved.includes(host) && !approvedEndpoints.includes(url.href)) throw badRequest('Endpoint is not approved. Ask the super administrator to approve this exact URL in Manage Services.');
  if (blockedAddress(host)) throw badRequest('Loopback, link-local, multicast and metadata endpoints are not allowed.');
  return url;
}
export function blockedAddress(address: string): boolean {
  let value=address.toLowerCase().replace(/^\[|\]$/g,'');
  if (isIP(value)===6 && !value.includes('%')) { try { value=new URL(`http://[${value}]/`).hostname.slice(1,-1); } catch { return true; } }
  if (!isIP(value)) return false;
  if (value.includes(':')) {
    if (value.startsWith('::ffff:')) {const tail=value.slice(7);if(isIP(tail)===4)return blockedAddress(tail);return true;}
    return value==='::' || value==='::1' || /^(fe[89ab]|ff)/.test(value);
  }
  const [a,b]=value.split('.').map(Number);
  return a===0 || a===127 || a>=224 || (a===169&&b===254) || (a===100&&b===100&&value.startsWith('100.100.100.'));
}

/** Read one uniquely selected Prometheus sample. Multiple label series require selectors. */
export function metricValue(body: string, metric: string, selectors: Record<string,string>): 0|0.5|1 {
  const values:number[]=[];
  for (const raw of body.split(/\r?\n/)) {
    const line=raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match=line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{(.*)\})?\s+(\S+)(?:\s+\d+)?\s*$/);
    if (!match || match[1]!==metric) continue;
    const labels:Record<string,string>=Object.create(null);
    let rest=match[2]??'';
    while (rest.trim()) {
      const label=rest.match(/^\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*("(?:\\.|[^"\\])*")\s*(?:,\s*|$)/);
      if(!label||Object.hasOwn(labels,label[1]))throw new Error('Invalid metric labels.');
      labels[label[1]]=JSON.parse(label[2]);rest=rest.slice(label[0].length);
    }
    if (Object.entries(selectors).some(([key,value])=>labels[key]!==value))continue;
    if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(match[3]))throw new Error('Invalid metric number.');
    const value=Number(match[3]);
    if (![0,0.5,1].includes(value))throw new Error('Unsupported metric value.');
    values.push(value);
  }
  if(values.length!==1)throw new Error('Metric is missing or ambiguous.');
  return values[0] as 0|0.5|1;
}

/** Aggregate only sessions that are currently expected to be connected.
 * null is an observed outside-session result, never a synthetic healthy value. */
export function sessionJsonValue(body:string,selectors:Record<string,string>):0|0.5|1|null {
  let rows:unknown;try{rows=JSON.parse(body);}catch{throw new AppError(422,'Session API must return valid JSON.');}
  if(!Array.isArray(rows)||rows.length>10000)throw new AppError(422,'Session API must return a JSON array with at most 10,000 sessions.');
  let matched=0;const active:number[]=[];
  for(const raw of rows){
    if(!raw||typeof raw!=='object'||Array.isArray(raw))throw new AppError(422,'Each session must be a JSON object.');
    const row=raw as Record<string,unknown>;
    if(Object.entries(selectors).some(([key,value])=>String(row[key])!==value))continue;
    matched++;
    if(typeof row.isSessionTime!=='boolean')throw new AppError(422,'isSessionTime must be a JSON boolean: true or false.');
    if(!row.isSessionTime)continue;
    if(typeof row.state!=='number'||![0,0.5,1].includes(row.state))throw new AppError(422,'Active session state must be a number: 0, 0.5 or 1.');
    active.push(row.state);
  }
  if(!matched)throw new AppError(422,'No sessions match the configured key/sender/target selectors. Clear selectors to check all sessions.');
  if(!active.length)return null;
  return active.includes(0)?0:active.includes(0.5)?0.5:1;
}

/** Resolve once, reject unsafe addresses, pin the IP and retain TLS hostname verification.
 * No redirects, cookie forwarding, proxy environment or arbitrary auth headers. */
export async function fetchServiceMetric(config: {url:string;metric:string;selectors:Record<string,string>;tokenEnv:string;sourceType?:'prometheus'|'session-json'|'auto';approvedEndpoints?:readonly string[];includeSessions?:boolean;stateMappings?:StateTranslations;typeMappings?:Record<string,string>}): Promise<0|0.5|1|null|SessionProbe> {
  const url=approvedMetricsUrl(config.url,true,config.approvedEndpoints),host=url.hostname.replace(/^\[|\]$/g,'');
  let timeout:NodeJS.Timeout|undefined;
  const addresses=await Promise.race([
    lookup(host,{all:true}),
    new Promise<never>((_resolve,reject)=>{timeout=setTimeout(()=>reject(new Error('DNS timeout.')),5000);})
  ]).finally(()=>{if(timeout)clearTimeout(timeout);});
  if(!addresses.length||addresses.some(item=>blockedAddress(item.address)))throw new Error('Unsafe endpoint address.');
  const token=config.tokenEnv?process.env[config.tokenEnv]:undefined;
  if(config.tokenEnv && !token)throw new Error('Service credential is not configured.');
  return new Promise((resolve,reject)=>{
    const transport=url.protocol==='https:'?https:http;
    const headers:Record<string,string>={Host:url.host,Accept:'application/json, text/plain;q=0.9','Accept-Encoding':'identity'};
    if(token)headers.Authorization=`Bearer ${token}`;
    const request=transport.request({hostname:addresses[0].address,port:url.port||undefined,path:url.pathname,method:'GET',headers,agent:false,...(url.protocol==='https:'?{servername:host,rejectUnauthorized:true}:{})},response=>{
      if(response.statusCode!==200){response.resume();request.destroy();reject(new Error('Endpoint returned an unsuccessful response.'));return;}
      const chunks:Buffer[]=[];let size=0,failed=false;
      response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>2*1024*1024){failed=true;reject(new Error('Metrics response exceeds 2 MB.'));request.destroy();return;}chunks.push(chunk);});
      response.on('error',reject);
      response.on('end',()=>{if(failed)return;try{const body=Buffer.concat(chunks).toString('utf8');resolve(config.sourceType==='session-json'||body.replace(/^\uFEFF/,'').trimStart().startsWith('[')?(config.includeSessions?sessionProbe(body.replace(/^\uFEFF/,''),config.selectors,config.stateMappings,config.typeMappings):sessionJsonValue(body.replace(/^\uFEFF/,''),config.selectors)):metricValue(body,config.metric,config.selectors));}catch(error){reject(error instanceof AppError?error:new Error('The selected metric is missing, ambiguous or invalid.'));}});
    });
    // Absolute deadline also bounds slow responses that keep sending bytes.
    const deadline=setTimeout(()=>request.destroy(new Error('Metrics request timeout.')),5000);
    request.on('close',()=>clearTimeout(deadline));request.on('error',reject);request.end();
  });
}
