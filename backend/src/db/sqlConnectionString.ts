/** ODBC values must be braced: punctuation cannot inject extra connection options. */
function odbcValue(value: string): string {
  if (!value.trim() || /[\x00-\x1f]/.test(value)) throw new Error('Invalid SQL connection setting.');
  return `{${value.replace(/}/g, '}}')}}`;
}
export function integratedSqlConnectionString(settings: {
  server: string; database: string; driver: string; encrypt: boolean;
  trustServerCertificate: boolean; multiSubnetFailover: boolean; port?: number;
  login?: { username: string; password: string };
}): string {
  const server = settings.port ? `${settings.server},${settings.port}` : settings.server;
  if (settings.port !== undefined && (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535)) throw new Error('SQL_PORT must be 1–65535.');
  const authentication = settings.login
    ? `Trusted_Connection=No;UID=${odbcValue(settings.login.username)};PWD=${odbcValue(settings.login.password)};`
    : 'Trusted_Connection=Yes;';
  return `Driver=${odbcValue(settings.driver)};Server=${odbcValue(server)};Database=${odbcValue(settings.database)};${authentication}Encrypt=${settings.encrypt ? 'Yes' : 'No'};TrustServerCertificate=${settings.trustServerCertificate ? 'Yes' : 'No'};MultiSubnetFailover=${settings.multiSubnetFailover ? 'Yes' : 'No'};`;
}
