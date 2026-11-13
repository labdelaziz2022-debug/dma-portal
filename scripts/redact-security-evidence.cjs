const fs=require('node:fs');
for(const file of process.argv.slice(2)){
 const report=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const result of report.Results??[])if(result.Secrets)result.Secrets=result.Secrets.map(finding=>Object.fromEntries(['RuleID','Category','Severity','Title','StartLine','EndLine'].filter(key=>finding[key]!==undefined).map(key=>[key,finding[key]])));
 fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
}
