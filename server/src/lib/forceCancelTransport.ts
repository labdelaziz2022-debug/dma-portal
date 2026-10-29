import { lookup } from 'dns/promises';
import http from 'http';
import https from 'https';
import { blockedAddress } from './serviceMetrics';
import { badRequest } from './errors';

export interface CancelEndpoint {url:string;tokenEnv:string;revision:number}
export interface CancelHttpResponse {httpStatus:number;details:string;body:string}
export class CancelDeliveryError extends Error {
  constructor(message:string,public readonly dispatched:boolean,public readonly httpStatus:number|null=null){super(message);}
}
export function validateCancelEndpoint(raw:unknown,checkApproval=true):{url:string;tokenEnv:string}{
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw badRequest('API configuration is required.');
  const value=raw as Record<string,unknown>;
  if(typeof value.url!=='string'||typeof value.tokenEnv!=='string')throw badRequest('Enter the API URL and an optional credential environment-variable name.');
  const tokenEnv=value.tokenEnv.trim(),input=value.url.trim();
  if(tokenEnv&&!/^FORCE_CANCEL_TOKEN_[A-Z0-9_]{1,80}$/.test(tokenEnv))throw badRequest('Use a FORCE_CANCEL_TOKEN_* environment-variable name, never a secret value.');
  if(!input){if(tokenEnv)throw badRequest('Clear the credential reference when removing the API URL.');return{url:'',tokenEnv:''};}
  let url:URL;try{url=new URL(input);}catch{throw badRequest('Enter a valid HTTP(S) API URL.');}
  if(input.length>2000||!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw badRequest('Use an HTTP(S) API URL without credentials, query strings or fragments.');
  const host=url.hostname.replace(/^\[|\]$/g,'').toLowerCase();
  if(blockedAddress(host))throw badRequest('Loopback, link-local, multicast and metadata API addresses are not allowed.');
  const approved=(process.env.FORCE_CANCEL_ALLOWED_HOSTS??'').split(',').map(item=>item.trim().toLowerCase()).filter(Boolean);
  if(checkApproval&&approved.length&&!approved.includes(host))throw badRequest('The API hostname is outside FORCE_CANCEL_ALLOWED_HOSTS.');
  if(tokenEnv&&url.protocol!=='https:')throw badRequest('Bearer credentials require an HTTPS API URL.');
  return{url:url.href,tokenEnv};
}

/** Only the administrator-saved exact endpoint is used. DNS is validated and
 * pinned, TLS verification stays enabled, redirects/retries/proxies are absent. */
export async function postCancelPayload(endpoint:CancelEndpoint,payload:unknown):Promise<CancelHttpResponse>{
  const checked=validateCancelEndpoint(endpoint),url=new URL(checked.url),host=url.hostname.replace(/^\[|\]$/g,'');
  let timer:NodeJS.Timeout|undefined;
  let addresses:{address:string;family:number}[];
  try{addresses=await Promise.race([lookup(host,{all:true}),new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('DNS deadline')),5000);})]);}
  catch{throw new CancelDeliveryError('API DNS lookup failed. No HTTP request was sent.',false);}
  finally{if(timer)clearTimeout(timer);}
  if(!addresses.length||addresses.some(item=>blockedAddress(item.address)))throw new CancelDeliveryError('The API resolved to an unsafe address. No HTTP request was sent.',false);
  const token=endpoint.tokenEnv?process.env[endpoint.tokenEnv]:undefined;
  if(endpoint.tokenEnv&&!token)throw new CancelDeliveryError('The API credential environment variable is not configured. No HTTP request was sent.',false);
  const bytes=Buffer.from(JSON.stringify(payload),'utf8');
  return new Promise((resolve,reject)=>{
    let dispatched=false,status:number|null=null,settled=false;
    let request:http.ClientRequest|undefined,deadline:NodeJS.Timeout|undefined;
    const fail=(message:string)=>{if(!settled){settled=true;if(deadline)clearTimeout(deadline);request?.destroy();reject(new CancelDeliveryError(message,dispatched,status));}};
    const headers:Record<string,string>={Host:url.host,Accept:'application/json','Content-Type':'application/json','Content-Length':String(bytes.length),'Accept-Encoding':'identity'};
    if(token)headers.Authorization=`Bearer ${token}`;
    try{
      request=(url.protocol==='https:'?https:http).request({hostname:addresses[0].address,port:url.port||undefined,path:url.pathname,method:'POST',headers,agent:false,...(url.protocol==='https:'?{servername:host,rejectUnauthorized:true}:{})},response=>{
        status=response.statusCode??0;const chunks:Buffer[]=[];let size=0;
        if(response.headers['content-encoding']&&response.headers['content-encoding']!=='identity'){fail('The API returned an unsupported encoded response. Check the API outcome; no retry was attempted.');return;}
        response.on('data',(chunk:Buffer)=>{if(settled)return;size+=chunk.length;if(size>2*1024*1024){fail('API response exceeded 2 MB. Orders may have been processed; no retry was attempted.');return;}chunks.push(chunk);});
        response.on('error',()=>fail('API response was interrupted. Orders may have been processed; no retry was attempted.'));
        response.on('aborted',()=>fail('API response was interrupted. Orders may have been processed; no retry was attempted.'));
        response.on('end',()=>{if(!settled){settled=true;if(deadline)clearTimeout(deadline);resolve({httpStatus:status!,details:response.statusMessage??'',body:Buffer.concat(chunks).toString('utf8')});}});
      });
      deadline=setTimeout(()=>fail('API request timed out. Orders may have been processed; no retry was attempted.'),30000);
      request.on('close',()=>{if(deadline)clearTimeout(deadline);if(!settled)fail('API connection closed before a complete response. Check its outcome; no retry was attempted.');});request.on('error',()=>fail('API connection failed. Orders may have been processed; no retry was attempted.'));
      dispatched=true;request.end(bytes);
    }catch{fail('API request could not be completed. Verify its outcome before submitting again.');}
  });
}
