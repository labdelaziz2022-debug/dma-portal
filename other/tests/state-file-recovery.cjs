const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),load=require('./helpers/load-ts.cjs');
const {readJsonFile}=load('backend/server/src/lib/jsonFile.ts');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'portal-state-recovery-'));
const state={version:1,cards:[{id:'kept'}],runtime:{},events:[]};
const parse=value=>{assert.equal(value.version,1);return value};
const defaults=()=>({version:1,cards:[],runtime:{},events:[]});
for(const encoding of ['utf8','utf8-bom','utf16le','utf16be']){
 let bytes=Buffer.from(JSON.stringify(state),'utf8');
 if(encoding==='utf8-bom')bytes=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),bytes]);
 if(encoding.startsWith('utf16')){let body=Buffer.from(JSON.stringify(state),'utf16le');if(encoding==='utf16be')body=body.swap16();bytes=Buffer.concat([Buffer.from(encoding==='utf16le'?[0xff,0xfe]:[0xfe,0xff]),body]);}
 const file=path.join(temp,encoding+'.json');fs.writeFileSync(file,bytes);assert.deepEqual(readJsonFile(file,defaults,parse),state);assert.deepEqual(fs.readFileSync(file),bytes);
}
for(const [name,bytes] of [['nulls',Buffer.alloc(103215)],['empty',Buffer.alloc(0)],['whitespace',Buffer.from('\r\n  ')],['bom-empty',Buffer.from([0xff,0xfe])]]){
 const file=path.join(temp,name+'.json');fs.writeFileSync(file,bytes);assert.deepEqual(readJsonFile(file,defaults,parse),defaults());const backups=fs.readdirSync(temp).filter(n=>n.startsWith(name+'.json.corrupt-'));assert.equal(backups.length,1);assert.deepEqual(fs.readFileSync(path.join(temp,backups[0])),bytes);assert.deepEqual(JSON.parse(fs.readFileSync(file,'utf8')),defaults());readJsonFile(file,defaults,parse);assert.equal(fs.readdirSync(temp).filter(n=>n.startsWith(name+'.json.corrupt-')).length,1);
}
for(const [name,bytes] of [['truncated',Buffer.from('{"version":1,')],['mixed',Buffer.from('{"version":1}\0')],['schema',Buffer.from('{"version":2}')]]){
 const file=path.join(temp,name+'.json');fs.writeFileSync(file,bytes);assert.throws(()=>readJsonFile(file,defaults,parse),/Cannot load/);assert.deepEqual(fs.readFileSync(file),bytes);
}
assert.deepEqual(readJsonFile(path.join(temp,'missing.json'),defaults,parse),defaults());
console.log('Passed: UTF-8/BOM/UTF-16LE/BE, null-filled and empty recovery, exact backups, idempotent restart, malformed/schema preservation.');
// Exercise the shipped data rather than only hand-made fixtures: a prior
// archive contained a null-filled monitoring file and escaped mock-only tests.
(async()=>{
 const data=path.resolve('backend/server/data');fs.mkdirSync(data,{recursive:true});for(const name of fs.readdirSync(data).filter(name=>name.endsWith('.json')))assert.doesNotThrow(()=>JSON.parse(fs.readFileSync(path.join(data,name),'utf8')),name);
 for(const [key,name] of [['MONITORING_STATE_FILE','monitoring-state.json'],['TEAM_TASKS_FILE','team-tasks.json'],['USER_SETTINGS_FILE','user-settings.json']]){const file=path.join(temp,'packaged-'+name);const source=path.join(data,name);if(fs.existsSync(source))fs.copyFileSync(source,file);else fs.writeFileSync(file,JSON.stringify(name==='monitoring-state.json'?{version:1,cards:[],runtime:{},events:[]}:name==='team-tasks.json'?{version:1,tasks:[],reminders:[]}:{version:1,users:{}}));process.env[key]=file;}
 const sqlType=()=>({});const {createApp}=load('backend/server/src/app.ts',{'mssql/msnodesqlv8':{Int:sqlType,NVarChar:sqlType,VarChar:sqlType}});
 const server=createApp().listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
 try{const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/health');assert.equal(response.status,200);assert.equal((await response.json()).status,'ok');console.log('Passed: all packaged JSON data parses; API loads packaged state and responds to health check.');}
 finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1});
