const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {inspect,repair}=require('../scripts/git-worktree.cjs');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'dma-git-test-')),project=path.join(root,'dma-portal-main');
function git(args){const r=spawnSync('git',['-C',root,...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);return r.stdout;}
try{
 fs.mkdirSync(path.join(project,'frontend/client/node_modules/nested/dist'),{recursive:true});
 fs.writeFileSync(path.join(project,'frontend/client/node_modules/nested/dist/dependency.js'),'installed dependency');
 fs.writeFileSync(path.join(project,'frontend/client/source.ts'),'preserve source');
 git(['init','-q']);git(['add','--','dma-portal-main']);
 assert.equal(inspect(project).dependencyFiles,1);assert.equal(inspect(project).nested,true);
 assert.equal(repair(project).dependencyFiles,0);assert.equal(fs.readFileSync(path.join(project,'frontend/client/node_modules/nested/dist/dependency.js'),'utf8'),'installed dependency');
 assert(git(['ls-files']).includes('frontend/client/source.ts'));assert(!git(['ls-files']).includes('node_modules'));
 assert(git(['check-ignore','dma-portal-main/frontend/client/node_modules/nested/dist/dependency.js']).includes('node_modules'));
 repair(project);assert.equal(fs.readFileSync(path.join(root,'.gitignore'),'utf8').match(/\*\*\/node_modules\//g).length,1);
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log('Passed: nested repository detection, dependency-only index repair, retained local files/source and idempotent root ignore rules.');
