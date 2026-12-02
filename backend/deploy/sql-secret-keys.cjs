const { LegacySql } = require('./appsettings.Openshift.json');
const sqlSecretKeys = Object.freeze(Object.keys(LegacySql));
module.exports = { sqlSecretKeys };
