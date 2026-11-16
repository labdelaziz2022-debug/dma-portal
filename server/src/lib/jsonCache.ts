import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'crypto';
import {readFileSync,existsSync,statSync,promises as fs} from 'fs';
import path from 'path';
import {assertPrivateJsonPath} from './jsonBackup';
interface Entry {key:string;expiresAt:number;iv:string;tag:string;data:string}
// Tagged JSON preserves dates, maps and sets without interpreting user object keys as type tags.
function encode(value:unknown,seen=new Set<object>(),depth=0):unknown {
 if(depth>50)throw Error('Cache nesting limit.');
 if(value===null)return['null'];
 if(value===undefined)return['undefined'];
 if(['string','boolean','number'].includes(typeof value)){if(typeof value==='number'&&!Number.isFinite(value))throw Error('Invalid cache number.');return[typeof value,value];}
 if(typeof value!=='object'||seen.has(value))throw Error('Unsupported cache value.');seen.add(value);
 try{
  if(value instanceof Date)return['date',value.toISOString()];
  if(value instanceof Map)return['map',[...value].map(([key,item])=>[encode(key,seen,depth+1),encode(item,seen,depth+1)])];
  if(value instanceof Set)return['set',[...value].map(item=>encode(item,seen,depth+1))];
  if(Array.isArray(value))return['array',value.map(item=>encode(item,seen,depth+1))];
  if(![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw Error('Unsupported cache object.');
  return['object',Object.entries(value).map(([key,item])=>[key,encode(item,seen,depth+1)])];
 }finally{seen.delete(value);}
}
function decode(value:unknown,depth=0):unknown {
 if(depth>50||!Array.isArray(value))throw Error('Invalid cached data.');const [type,data]=value;
 if(type==='null')return null;if(type==='undefined')return undefined;
 if(type==='string'||type==='number'||type==='boolean'){if(typeof data!==type)throw Error('Invalid primitive.');return data;}
 if(type==='date'){const date=new Date(data);if(!Number.isFinite(date.getTime()))throw Error('Invalid date.');return date;}
 if(!Array.isArray(data))throw Error('Invalid collection.');
 if(type==='array')return data.map(item=>decode(item,depth+1));
 if(type==='set')return new Set(data.map(item=>decode(item,depth+1)));
 if(type==='map')return new Map(data.map(([key,item])=>[decode(key,depth+1),decode(item,depth+1)]));
 if(type==='object'){const object:Record<string,unknown>={};for(const [key,item]of data){if(typeof key!=='string')throw Error('Invalid key.');Object.defineProperty(object,key,{value:decode(item,depth+1),enumerable:true,writable:true,configurable:true});}return object;}
 throw Error('Unsupported cached type.');
}
/** Recomputable, encrypted JSON cache: no plaintext filters/rows and no TTL extension on restart. */
export class JsonCache {
 private entries=new Map<string,Entry>();private key:Buffer;private timer:NodeJS.Timeout|undefined;private pending=Promise.resolve();
 constructor(private file:string,secret:string,private now=Date.now){
  assertPrivateJsonPath(file);if(secret.length<32)throw Error('Cache encryption requires the configured signing secret.');
  this.key=createHash('sha256').update('EFG-ET.Portal/json-cache/v1\0').update(secret).digest();
  try{if(existsSync(file)&&statSync(file).size<=48*1024*1024){const saved=JSON.parse(readFileSync(file,'utf8'));if(saved.version!==1||!Array.isArray(saved.entries)||saved.entries.length>128)throw Error();for(const entry of saved.entries)if(this.valid(entry))this.entries.set(entry.key,entry);}}catch{this.entries.clear();}
 }
 private valid(entry:Entry){return entry&&/^[a-f0-9]{64}$/.test(entry.key)&&Number.isFinite(entry.expiresAt)&&entry.expiresAt>this.now()&&entry.expiresAt<=this.now()+15*60*1000&&/^[a-f0-9]{24}$/.test(entry.iv)&&/^[a-f0-9]{32}$/.test(entry.tag)&&typeof entry.data==='string'&&entry.data.length<48*1024*1024;}
 private hash(key:string){return createHash('sha256').update(key).digest('hex');}
 get<T>(key:string):{value:T;expiresAt:number}|undefined{
  const hashed=this.hash(key),entry=this.entries.get(hashed);if(!entry)return;
  if(!this.valid(entry)){this.entries.delete(hashed);return;}
  try{const decipher=createDecipheriv('aes-256-gcm',this.key,Buffer.from(entry.iv,'hex'));decipher.setAAD(Buffer.from(`${entry.key}:${entry.expiresAt}`));decipher.setAuthTag(Buffer.from(entry.tag,'hex'));const json=Buffer.concat([decipher.update(Buffer.from(entry.data,'base64')),decipher.final()]).toString('utf8');return{value:decode(JSON.parse(json)) as T,expiresAt:entry.expiresAt};}catch{this.entries.delete(hashed);return;}
 }
 set(key:string,value:unknown,expiresAt:number){
  if(expiresAt<=this.now()||expiresAt>this.now()+15*60*1000)return;
  const hashed=this.hash(key);this.entries.delete(hashed);
  try{const bytes=Buffer.from(JSON.stringify(encode(value)));if(bytes.length>24*1024*1024)return;const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',this.key,iv);cipher.setAAD(Buffer.from(`${hashed}:${expiresAt}`));const data=Buffer.concat([cipher.update(bytes),cipher.final()]);this.entries.set(hashed,{key:hashed,expiresAt,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),data:data.toString('base64')});while(this.entries.size>128||[...this.entries.values()].reduce((sum,item)=>sum+item.data.length,0)>40*1024*1024)this.entries.delete(this.entries.keys().next().value!);this.schedule();}catch{/* Cache persistence is optional; source data remains authoritative. */}
 }
 delete(key:string){if(this.entries.delete(this.hash(key)))this.schedule();}
 clear(){this.entries.clear();this.schedule();}
 private schedule(){if(this.timer)return;this.timer=setTimeout(()=>{this.timer=undefined;void this.flush();},100);this.timer.unref();}
 async flush(){
  if(this.timer){clearTimeout(this.timer);this.timer=undefined;}
  const snapshot=JSON.stringify({version:1,entries:[...this.entries.values()].filter(entry=>this.valid(entry))});
  this.pending=this.pending.catch(()=>undefined).then(async()=>{
   const temporary=`${this.file}.${randomBytes(12).toString('hex')}.tmp`;
   try{assertPrivateJsonPath(this.file);await fs.mkdir(path.dirname(this.file),{recursive:true,mode:0o700});const handle=await fs.open(temporary,'wx',0o600);try{await handle.writeFile(snapshot);await handle.sync();}finally{await handle.close();}await fs.rename(temporary,this.file);}catch{console.warn('Private JSON report-cache persistence is unavailable; live queries remain available.');}finally{await fs.unlink(temporary).catch(()=>undefined);}
  });await this.pending;
 }
}
