const assert=require('node:assert/strict');
const {localSqlEnvironment}=require('../scripts/localSql.cjs');
const settings={SQL_SERVER:'Approved-Test-Server',Authentication__SuperAdmin__InitialPassword:'test-only-strong-passphrase!'};
assert.throws(()=>localSqlEnvironment(settings,'linux'),/requires Windows/);
assert.throws(()=>localSqlEnvironment({},'win32'),/passphrase/);
const defaults=localSqlEnvironment(settings,'win32');assert.equal(defaults.SQL_SERVER,'Approved-Test-Server');assert.equal(defaults.SQL_DATABASE_ORDERS,'DMA');assert.equal(defaults.SQL_AUTH_MODE,'windows');assert.equal(defaults.SQL_TRUSTED_CONNECTION,'true');assert.equal(defaults.ORDERS_DATA_SOURCE,'sqlserver');assert.equal(defaults.SQL_ENCRYPT,'true');assert.equal(defaults.SQL_TRUST_SERVER_CERTIFICATE,'false');
const override=localSqlEnvironment({...settings,SQL_SERVER:'Approved-Test-Server',SQL_DATABASE:'DMA_TEST',SQL_DRIVER:'Company ODBC Driver'},'win32');assert.equal(override.SQL_SERVER,'Approved-Test-Server');assert.equal(override.SQL_DATABASE_ORDERS,'DMA_TEST');assert.equal(override.SQL_DRIVER,'Company ODBC Driver');assert(!Object.values(defaults).includes(settings.Authentication__SuperAdmin__InitialPassword));
console.log('Passed: Windows-only SQL launch, required admin passphrase, integrated authentication, encrypted defaults and explicit server/database overrides.');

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
const setup=fs.readFileSync('scripts/Setup-LocalPortal.ps1','utf8');
assert(setup.includes('$settings.SqlServer = \'EFGDMADB-DAG.UAE.EFG-Hermes.local\''));
assert(setup.indexOf('before-dag-migration.bak')<setup.indexOf("$settings.SqlServer = 'EFGDMADB-DAG.UAE.EFG-Hermes.local'"));
console.log('Passed: approved reporting-server migration, saved-settings backup and existing custom-server/security settings retained.');
