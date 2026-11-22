const fs=require('node:fs'),path=require('node:path'),{createRequire}=require('node:module'),ts=require('../../../frontend/client/node_modules/typescript');
function resolveModule(base){for(const candidate of [base+'.ts',base+'.tsx',path.join(base,'index.ts')])if(fs.existsSync(candidate))return candidate;throw new Error('Cannot resolve '+base);}
module.exports=function loadTS(file,mocks={},cache=new Map()){
 const filename=path.resolve(file);if(cache.has(filename))return cache.get(filename);
 const mod={exports:{}};cache.set(filename,mod.exports);const local=createRequire(filename);
 const req=name=>{
  if(Object.hasOwn(mocks,name))return mocks[name];
  // Vite owns stylesheet execution; SSR tests still check that local assets exist.
  if(name.startsWith('.')&&name.endsWith('.css')){
   if(!fs.existsSync(path.resolve(path.dirname(filename),name)))throw new Error('Missing stylesheet '+name);
   return {};
  }
  return name.startsWith('.')?loadTS(resolveModule(path.resolve(path.dirname(filename),name)),mocks,cache):local(name);
 };
 const output=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 new Function('require','module','exports',output)(req,mod,mod.exports);cache.set(filename,mod.exports);return mod.exports;
};
