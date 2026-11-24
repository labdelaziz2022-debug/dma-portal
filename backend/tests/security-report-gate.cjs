const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {findings}=require('../scripts/security-report-gate.cjs');
assert.equal(findings({Results:[{Vulnerabilities:[{Severity:'HIGH'},{Severity:'LOW'}],Secrets:[{Severity:'LOW'}]}]}).length,2);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dma-security-evidence-')),file=path.join(dir,'scan.json');
try{
 fs.writeFileSync(file,JSON.stringify({SchemaVersion:2,ArtifactName:'source',Results:[{Target:'src/file.ts',Secrets:[{RuleID:'fixture',Severity:'HIGH',Title:'Fixture credential',StartLine:1,Match:'never-upload-this',Code:{Lines:[{Content:'never-upload-this'}]}}]}]}));
 const redacted=spawnSync(process.execPath,['backend/scripts/redact-security-evidence.cjs',file],{encoding:'utf8'});assert.equal(redacted.status,0);
 assert(!fs.readFileSync(file,'utf8').includes('never-upload-this'));
 assert.equal(spawnSync(process.execPath,['backend/scripts/security-report-gate.cjs',file],{encoding:'utf8'}).status,1);
 fs.writeFileSync(file,JSON.stringify({SchemaVersion:2,ArtifactName:'clean'}));assert.equal(spawnSync(process.execPath,['backend/scripts/security-report-gate.cjs',file],{encoding:'utf8'}).status,0);
 fs.writeFileSync(file,'{}');assert.equal(spawnSync(process.execPath,['backend/scripts/security-report-gate.cjs',file],{encoding:'utf8'}).status,1);
}finally{fs.rmSync(dir,{recursive:true,force:true});}
console.log('Passed: vulnerability/secret release gate, fail-closed reports and secret-free retained evidence.');
