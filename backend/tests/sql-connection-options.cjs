const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');
const {integratedSqlConnectionString:build}=load('backend/src/db/sqlConnectionString.ts');
const {parse}=require('../../backend/node_modules/@tediousjs/connection-string');
const base={server:'sql-listener.company.local',database:'DMA',driver:'ODBC Driver 18 for SQL Server',encrypt:true,trustServerCertificate:false,multiSubnetFailover:true};
const read=value=>Object.fromEntries([...parse(value)].map(([k,v])=>[k.toLowerCase(),v]));
const strict=read(build(base));
assert.equal(strict.trusted_connection,'Yes');assert.equal(strict.encrypt,'Yes');assert.equal(strict.trustservercertificate,'No');assert.equal(strict.multisubnetfailover,'Yes');
const optional = read(build({...base,encrypt:false}));
assert.equal(optional.encrypt,'No');
assert.equal(optional.trusted_connection,'Yes');
assert.equal(optional.trustservercertificate,'No');
assert.equal(read(build({...base,trustServerCertificate:true})).trustservercertificate,'Yes');
assert.equal(read(build({...base,port:1555})).server,base.server+',1555');
assert.equal(read(build({...base,server:'sql\\instance'})).server,'sql\\instance');
const injected='DMA};Trusted_Connection=No;UID=evil';
assert.equal(read(build({...base,database:injected})).database,injected);
assert.equal(read(build({...base,database:injected})).trusted_connection,'Yes');
const login={username:'portal_user',password:'a};b;= leading and trailing '};
const sqlLogin=read(build({...base,login}));
assert.equal(sqlLogin.trusted_connection,'No');
assert.equal(sqlLogin.uid,login.username);
assert.equal(sqlLogin.pwd,login.password);
assert.equal(sqlLogin.encrypt,'Yes');
assert.equal(sqlLogin.trustservercertificate,'No');
assert.throws(()=>build({...base,port:70000}));assert.throws(()=>build({...base,database:'DMA\n'}));
console.log('Passed: Windows ODBC certificate options, encryption, listener failover, instance/port, and connection-string injection guards.');
// Exercise the installed mssql adapter itself without loading a native binary or opening a socket.
const Module=require('node:module'),originalLoad=Module._load;
let captured;
Module._load=function(name,...args){
  if(name==='msnodesqlv8')return {open:(config,callback)=>{captured=config.conn_str;callback({message:'intentional offline probe',code:'TEST'});}};
  return originalLoad.call(this,name,...args);
};
let nativeDriver;
try{nativeDriver=require('../../backend/node_modules/mssql/msnodesqlv8');}finally{Module._load=originalLoad;}
(async()=>{
  const pool=new nativeDriver.ConnectionPool({server:base.server,database:base.database,connectionString:build({...base,trustServerCertificate:true}),options:{trustedConnection:true,encrypt:true,trustServerCertificate:true}});
  await assert.rejects(pool.connect(),/intentional offline probe/);
  assert.equal(read(captured).trustservercertificate,'Yes');
  assert.equal(read(captured).encrypt,'Yes');
  assert.equal(read(captured).multisubnetfailover,'Yes');
  await pool.close();
  console.log('Passed: installed mssql Windows adapter preserves the explicit certificate and listener options end to end.');
})().catch(error=>{console.error(error);process.exitCode=1;});
const {operationalCategory}=load('backend/src/lib/logging.ts');
assert.equal(operationalCategory(new Error('SSL Provider: certificate chain is not trusted')),'SQL_CERTIFICATE');
assert.equal(operationalCategory(new Error('Login failed: untrusted domain')),'SQL_WINDOWS_AUTH');
assert.equal(operationalCategory(new Error('Cannot open database requested by login')),'SQL_DATABASE_ACCESS');
assert.equal(operationalCategory(new Error('Timeout expired')),'SQL_TIMEOUT');
assert.equal(operationalCategory(new Error('private business data')),undefined);
// Dynamic import uses Node's ESM resolver, which does not append .js to package subpaths.
const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const driverSpecifier=fs.readFileSync('backend/src/db/sqlServer.ts','utf8').match(/import\('(mssql\/[^']+)'\)/)[1];
const resolution=spawnSync(process.execPath,['--input-type=module','-e',`import fs from 'node:fs'; import {fileURLToPath} from 'node:url'; if(!fs.existsSync(fileURLToPath(import.meta.resolve(${JSON.stringify(driverSpecifier)}))))process.exit(1);`],{cwd:path.resolve('backend'),encoding:'utf8'});
assert.equal(resolution.status,0,resolution.stderr||'ESM driver subpath does not resolve to an existing file');
console.log('Passed: the actual SQL driver import resolves under Node ESM.');
