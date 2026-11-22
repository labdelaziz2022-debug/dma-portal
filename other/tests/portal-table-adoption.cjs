const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(dir,entry.name)):entry.name.endsWith('.tsx')?[path.join(dir,entry.name)]:[]);}
const root='frontend/client/src',implementation=path.normalize('frontend/client/src/components/DataTable.tsx');
const raw=files(root).filter(file=>path.normalize(file)!==implementation&&/<table(?:\s|>)/.test(fs.readFileSync(file,'utf8')));
assert.deepEqual(raw,[],'Every portal table must use the shared TanStack DataTable');
const consumers=files(root).filter(file=>fs.readFileSync(file,'utf8').includes('<DataTable'));
assert(consumers.length>=15,`Expected broad shared-grid adoption, found ${consumers.length} files`);
const source=fs.readFileSync(implementation,'utf8');
for(const capability of ['useReactTable','useVirtualizer','Save view','Select page','onExportAll','rowClassName','embedded'])assert(source.includes(capability),`Missing shared table capability: ${capability}`);
console.log(`Passed: ${consumers.length} portal modules use the shared TanStack grid; no standalone HTML tables remain.`);
