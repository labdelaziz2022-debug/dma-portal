const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname, '../..');
const tests=fs.readdirSync(__dirname).filter(name=>name.endsWith('.cjs')&&name!=='run.cjs').sort();
for(const test of tests){console.log('\nRunning '+test);const result=spawnSync(process.execPath,[path.join(__dirname,test)],{cwd:root,stdio:'inherit'});if(result.status!==0){process.exit(result.status||1);}}
console.log('\nAll '+tests.length+' regression suites passed.');
