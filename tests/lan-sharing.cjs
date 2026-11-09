const assert=require('node:assert/strict'),fs=require('node:fs'),{lanUrls}=require('../scripts/lan.cjs');
const urls=lanUrls(5173,{Ethernet:[{family:'IPv4',address:'192.168.10.25',internal:false}],Loopback:[{family:'IPv4',address:'127.0.0.1',internal:true}],LinkLocal:[{family:'IPv4',address:'169.254.1.2',internal:false}],IPv6:[{family:'IPv6',address:'fe80::1',internal:false}]});
assert.deepEqual(urls,[{adapter:'Ethernet',url:'http://192.168.10.25:5173',address:'192.168.10.25'}]);
const dev=fs.readFileSync('scripts/dev.cjs','utf8'),pkg=require('../package.json');
assert(dev.includes("--host','0.0.0.0"));assert(dev.includes("ASPNETCORE_URLS:'http://127.0.0.1:4000'"));assert(dev.includes("HOST:'127.0.0.1'"));
assert.equal(pkg.scripts['dev:share'],'node scripts/dev.cjs --share');assert.equal(pkg.scripts['dev:share:sql'],'node scripts/dev.cjs --share --sql');
console.log('Passed: LAN sharing prints reachable IPv4 URLs while both API services remain loopback-only.');
