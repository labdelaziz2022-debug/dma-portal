const assert=require('node:assert/strict'),fs=require('node:fs'),{lanUrls}=require('../scripts/lan.cjs');
const urls=lanUrls(5173,{Ethernet:[{family:'IPv4',address:'192.168.10.25',internal:false}],Loopback:[{family:'IPv4',address:'127.0.0.1',internal:true}],LinkLocal:[{family:'IPv4',address:'169.254.1.2',internal:false}],IPv6:[{family:'IPv6',address:'fe80::1',internal:false}]});
assert.deepEqual(urls,[{adapter:'Ethernet',url:'http://192.168.10.25:5173',address:'192.168.10.25'}]);
const dev=fs.readFileSync('other/scripts/dev.cjs','utf8'),pkg=require('../../package.json');
assert(dev.includes("--host','0.0.0.0"));assert(dev.includes("ASPNETCORE_URLS:'http://127.0.0.1:4000'"));assert(dev.includes("HOST:'127.0.0.1'"));
assert.equal(pkg.scripts.dev,'node other/scripts/dev.cjs --share');assert.equal(pkg.scripts['dev:sql'],'node other/scripts/dev.cjs --share --sql');assert.equal(pkg.scripts['dev:local'],'node other/scripts/dev.cjs');assert.equal(pkg.scripts['dev:local:sql'],'node other/scripts/dev.cjs --sql');assert.equal(pkg.scripts['dev:share'],'node other/scripts/dev.cjs --share');
for(const file of ['Start-EFG-ET-Portal.cmd','Start-EFG-ET-Portal-SQL.cmd']){const launcher=fs.readFileSync(file,'utf8');assert(launcher.includes('http://localhost:5173'));assert(launcher.includes('npm.cmd run'));}
console.log('Passed: default startup shares the portal, Windows launchers open it, and both API services remain loopback-only.');
