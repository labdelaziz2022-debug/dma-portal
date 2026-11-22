const assert=require('node:assert/strict');
const {localSqlEnvironment}=require('../scripts/localSql.cjs');
const settings={SQL_SERVER:'Approved-Test-Server',Authentication__SuperAdmin__InitialPassword:'test-only-strong-passphrase!'};
assert.throws(()=>localSqlEnvironment(settings,'linux'),/requires Windows/);
assert.throws(()=>localSqlEnvironment({},'win32'),/passphrase/);
const defaults=localSqlEnvironment(settings,'win32');assert.equal(defaults.SQL_SERVER,'Approved-Test-Server');assert.equal(defaults.SQL_DATABASE_ORDERS,'DMA');assert.equal(defaults.SQL_AUTH_MODE,'windows');assert.equal(defaults.SQL_TRUSTED_CONNECTION,'true');assert.equal(defaults.ORDERS_DATA_SOURCE,'sqlserver');assert.equal(defaults.SQL_ENCRYPT,'true');assert.equal(defaults.SQL_TRUST_SERVER_CERTIFICATE,'false');
const override=localSqlEnvironment({...settings,SQL_SERVER:'Approved-Test-Server',SQL_DATABASE:'DMA_TEST',SQL_DRIVER:'Company ODBC Driver'},'win32');assert.equal(override.SQL_SERVER,'Approved-Test-Server');assert.equal(override.SQL_DATABASE_ORDERS,'DMA_TEST');assert.equal(override.SQL_DRIVER,'Company ODBC Driver');assert(!Object.values(defaults).includes(settings.Authentication__SuperAdmin__InitialPassword));
console.log('Passed: Windows-only SQL launch, required admin passphrase, integrated authentication, encrypted defaults and explicit backend/server/database overrides.');

const {assertLocalAdminPassword}=require('../scripts/localAdminPassword.cjs');
assert.throws(()=>assertLocalAdminPassword({Authentication__SuperAdmin__InitialPassword:'superadmin12'}),/passphrase/);
assertLocalAdminPassword({Authentication__SuperAdmin__InitialPassword:'superadmin12',Authentication__SuperAdmin__AllowLocalTestPassword:'true'});
assert.throws(()=>assertLocalAdminPassword({Authentication__SuperAdmin__InitialPassword:'other-short',Authentication__SuperAdmin__AllowLocalTestPassword:'true'}),/passphrase/);
assert.throws(()=>localSqlEnvironment({...settings,SQL_SERVER:''},'win32'),/SQL_SERVER/);
for(const SQL_SERVER of ['EFG-DMADB02','efgdmadb-ag',' EFG-DMADB02 ','UAE-DMADBN01','uae-dmadbn02']){
 const moved=localSqlEnvironment({...settings,SQL_SERVER},'win32');
 assert.equal(moved.SQL_SERVER,'EFGDMADB-DAG.UAE.EFG-Hermes.local');
 assert.equal(moved.SQL_CLIENTS_LOCAL_DATABASE,'BS');
 assert.equal(moved.SQL_TRUST_SERVER_CERTIFICATE,'false');
}
assert.equal(localSqlEnvironment({...settings,SQL_SERVER:'EFGDMADB-DAG.UAE.EFG-Hermes.local'},'win32').SQL_SERVER,'EFGDMADB-DAG.UAE.EFG-Hermes.local');
const fs=require('node:fs');
const setup=fs.readFileSync('other/scripts/Setup-LocalPortal.ps1','utf8');
assert(setup.includes('$settings.SqlServer = \'EFGDMADB-DAG.UAE.EFG-Hermes.local\''));
assert(setup.indexOf('before-dag-migration.bak')<setup.indexOf("$settings.SqlServer = 'EFGDMADB-DAG.UAE.EFG-Hermes.local'"));
console.log('Passed: approved reporting-server migration, saved-settings backup and existing custom-backend/server/security settings retained.');

const {localRuntimeEnvironment}=require('../scripts/localRuntime.cjs');
const local=localRuntimeEnvironment({PORTAL_DATA_DIR:require('node:path').resolve('/tmp/portal-local-runtime-fixture'),SQL_SERVER:'Approved-Test-Server'});
assert.equal(local.Authentication__SuperAdmin__Username,'admin');assert.equal(local.Authentication__SuperAdmin__InitialPassword,'admin123');assert.equal(local.Authentication__SuperAdmin__AllowLocalTestPassword,'true');assert.equal(localSqlEnvironment(local,'win32').SQL_SERVER,'Approved-Test-Server');
const strong=localRuntimeEnvironment({Authentication__SuperAdmin__InitialPassword:'test-only-strong-passphrase!'});assert.equal(strong.Authentication__SuperAdmin__AllowLocalTestPassword,undefined);

const os=require('node:os'),path=require('node:path'),localFs=require('node:fs');const localFolder=localFs.mkdtempSync(path.join(os.tmpdir(),'portal-saved-local-'));try{localFs.mkdirSync(path.join(localFolder,'DMA-Portal'));localFs.writeFileSync(path.join(localFolder,'DMA-Portal','local-config.json'),'\uFEFF'+JSON.stringify({SqlServer:'Saved-SQL-Server',SqlDatabase:'DMA',AdDomain:'CORP'}));const loaded=localRuntimeEnvironment({LOCALAPPDATA:localFolder});assert.equal(loaded.SQL_SERVER,'Saved-SQL-Server');assert.equal(loaded.Authentication__Ldap__Domain,'CORP');assert.equal(localSqlEnvironment(loaded,'win32').SQL_SERVER,'Saved-SQL-Server');assert.equal(localRuntimeEnvironment({LOCALAPPDATA:localFolder,SQL_SERVER:'Explicit-SQL'}).SQL_SERVER,'Explicit-SQL');}finally{localFs.rmSync(localFolder,{recursive:true,force:true});}
