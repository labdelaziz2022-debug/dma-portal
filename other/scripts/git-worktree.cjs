const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
function git(cwd,args){const result=spawnSync('git',['-C',cwd,...args],{encoding:'utf8',maxBuffer:32*1024*1024});if(result.status!==0)throw Error(result.stderr?.trim()||'Git command failed.');return result.stdout;}
function inspect(project){
 const root=git(project,['rev-parse','--show-toplevel']).trim(),relative=path.relative(root,project).split(path.sep).join('/');
 const files=git(root,['ls-files','-z','--',relative?`:(literal)${relative}`:'.']).split('\0').filter(Boolean);
 const dependencies=files.filter(file=>file.split('/').includes('node_modules'));
 const directories=[...new Set(dependencies.map(file=>file.split('/').slice(0,file.split('/').indexOf('node_modules')+1).join('/')))];
 return {root,project,nested:Boolean(relative),dependencyFiles:dependencies.length,directories};
}
function repair(project){
 const before=inspect(project);
 if(process.platform==='win32')git(before.root,['config','core.longpaths','true']);
 const ignore=path.join(before.root,'.gitignore'),existing=fs.existsSync(ignore)?fs.readFileSync(ignore,'utf8'):'';
 if(!existing.split(/\r?\n/).some(line=>['**/node_modules/','node_modules/'].includes(line.trim())))fs.appendFileSync(ignore,`${existing&&!existing.endsWith('\n')?'\n':''}\n# Dependencies are installed from lockfiles, never committed.\n**/node_modules/\n`);
 for(const directory of before.directories)git(before.root,['rm','-r','--cached','--ignore-unmatch','--',`:(literal)${directory}`]);
 return inspect(project);
}
if(require.main===module){try{
 const project=path.resolve(__dirname, '../..'),report=process.argv.includes('--repair-index')?repair(project):inspect(project);
 console.log(`Git root: ${report.root}\nPortal folder: ${report.project}\nTracked dependency files: ${report.dependencyFiles}`);
 if(report.nested)console.log('The portal is inside another Git repository. The root .gitignore must exclude dependencies; clone this portal separately if that nesting was unintended.');
 if(report.dependencyFiles){console.error('Dependency files must be removed from the index. Run npm run git:repair; it keeps local files and does not commit or push.');process.exitCode=1;}
 else console.log('Dependency index check passed. Local files were not deleted.');
}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={inspect,repair};
