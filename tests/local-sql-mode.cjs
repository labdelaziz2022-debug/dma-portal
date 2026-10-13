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
