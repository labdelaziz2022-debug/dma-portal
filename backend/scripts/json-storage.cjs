// Offline only: never run restore while the portal/compatibility service is running.
const path=require('node:path');
async function main(){
 const [command,file,name,flag]=process.argv.slice(2);
 if(!['list','backup','restore'].includes(command)||!file||!path.isAbsolute(file)||(command==='restore'&&(!name||flag!=='--service-stopped')))throw Error('Usage: node backend/scripts/json-storage.cjs list|backup ABSOLUTE_FILE | restore ABSOLUTE_FILE BACKUP_NAME --service-stopped');
 let storage;try{storage=require('../backend/server/dist/lib/jsonBackup.js');}catch{throw Error('Build the compatibility server first: npm run build --prefix backend/server');}
 if(command==='backup'){if(!require('node:fs').existsSync(file))throw Error('Missing source file');storage.assertPrivateJsonPath(file);await storage.backupJsonBeforeWrite(file);await storage.pruneJsonBackups(file);console.log('Current JSON snapshot backed up.');}
 else if(command==='list'){const names=await storage.listJsonBackups(file);console.log(names.length?names.join('\n'):'No rotating backups found.');}
 else{await storage.restoreJsonBackup(file,name);console.log('Backup integrity verified and file restored. Previous file preserved. Restart the portal to validate its schema; review the restored configuration before use.');}
}
main().catch(()=>{console.error('JSON storage operation failed. Check command arguments, build output, file permissions, backup integrity and the storage guide. No file contents were logged.');process.exitCode=1;});
