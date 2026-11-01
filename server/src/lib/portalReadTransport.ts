import {TaskLimiter} from './taskLimiter';
import {lookup} from 'dns/promises';
import http from 'http';
import https from 'https';
import {blockedAddress} from './serviceMetrics';
import {AppError} from './errors';
import {validateReadApi,type PortalReadApi} from './portalReadApis';
const requests=new TaskLimiter(4);
export async function requestPortalReadApi(config:PortalReadApi,orderId?:number):Promise<unknown>{
 if(requests.stats.waiting>=32)throw new AppError(503,'Reporting APIs are busy. Try again shortly.');
 return requests.run(()=>executePortalReadApi(config,orderId));
}
/** Exact admin-saved read endpoint; pinned DNS, verified TLS, no redirects or retries. */
async function executePortalReadApi(config:PortalReadApi,orderId?:number):Promise<unknown>{
 const checked=validateReadApi(config);if(!checked.enabled||!checked.url)throw new AppError(503,'This API is not enabled. Configure it in Access Control → APIs & integrations.');
 const url=new URL(checked.url.replace('{orderId}',String(orderId??'')));let body='';
 if(checked.id==='order-fix-messages'){
  if(!Number.isSafeInteger(orderId)||Number(orderId)<1||Number(orderId)>2147483647)throw new AppError(400,'Choose a valid order ID.');
  if(checked.orderIdLocation==='query')url.searchParams.set(checked.orderIdKey,String(orderId));
  else if(checked.orderIdLocation==='body')body=JSON.stringify({[checked.orderIdKey]:orderId});
 }
 const host=url.hostname.replace(/^\[|\]$/g,''),token=checked.tokenEnv?process.env[checked.tokenEnv]:undefined;
 if(checked.tokenEnv&&!token)throw new AppError(503,'The API credential reference is not configured on the server.');
 let timer:NodeJS.Timeout|undefined,addresses:{address:string;family:number}[];
 try{addresses=await Promise.race([lookup(host,{all:true}),new Promise<never>((_r,reject)=>{timer=setTimeout(()=>reject(Error('DNS deadline')),5000);})]);}catch{throw new AppError(503,'API hostname lookup failed.');}finally{if(timer)clearTimeout(timer);}
 if(!addresses.length||addresses.some(a=>blockedAddress(a.address)))throw new AppError(503,'The API resolved to an unsafe address.');
 return new Promise((resolve,reject)=>{
  let request:http.ClientRequest|undefined,deadline:NodeJS.Timeout|undefined,settled=false;
  const fail=(message:string)=>{if(settled)return;settled=true;if(deadline)clearTimeout(deadline);request?.destroy();reject(new AppError(503,message));};
  const headers:Record<string,string>={Host:url.host,Accept:'application/json','Accept-Encoding':'identity'};
  if(token)headers.Authorization=`Bearer ${token}`;
  if(checked.method==='POST'){headers['Content-Type']='application/json';headers['Content-Length']=String(Buffer.byteLength(body));}
  try{
   request=(url.protocol==='https:'?https:http).request({hostname:addresses[0].address,port:url.port||undefined,path:url.pathname+url.search,method:checked.method,headers,agent:false,...(url.protocol==='https:'?{servername:host,rejectUnauthorized:true}:{})},response=>{
    if((response.statusCode??0)<200||(response.statusCode??0)>=300){response.resume();fail(`API returned HTTP ${response.statusCode??0}.`);return;}
    if(response.headers['content-encoding']&&response.headers['content-encoding']!=='identity'){fail('API returned an unsupported response encoding.');return;}
    let size=0;const chunks:Buffer[]=[];
    response.on('data',(chunk:Buffer)=>{size+=chunk.length;if(size>5*1024*1024)fail('API response exceeded 5 MB. No partial data was returned.');else chunks.push(chunk);});
    response.on('aborted',()=>fail('API response was interrupted.'));response.on('error',()=>fail('API response failed.'));
    response.on('end',()=>{if(settled)return;try{const parsed:unknown=JSON.parse(Buffer.concat(chunks).toString('utf8'));settled=true;if(deadline)clearTimeout(deadline);resolve(parsed);}catch{fail('API did not return valid JSON.');}});
   });
   deadline=setTimeout(()=>fail('API request timed out.'),15000);request.on('error',()=>fail('API connection failed.'));request.on('close',()=>{if(!settled)fail('API connection closed before a complete response.');});request.end(body);
  }catch{fail('API request could not be started.');}
 });
}
