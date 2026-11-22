/** ODBC values must be braced: punctuation cannot inject extra connection options. */
function odbcValue(value: string): string {
  if (!value.trim() || /[\x00-\x1f]/.test(value)) throw new Error('Invalid SQL connection setting.');
  return `{${value.replace(/}/g, '}}')}}`;
}
export function integratedSqlConnectionString(settings: {
  server: string; database: string; driver: string; encrypt: boolean;
  trustServerCertificate: boolean; multiSubnetFailover: boolean; port?: number;
}): string {
  const server = settings.port ? `${settings.server},${settings.port}` : settings.server;
  if (settings.port !== undefined && (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535)) throw new Error('SQL_PORT must be 1–65535.');
  return `Driver=${odbcValue(settings.driver)};Server=${odbcValue(server)};Database=${odbcValue(settings.database)};Trusted_Connection=Yes;Encrypt=${settings.encrypt ? 'Yes' : 'No'};TrustServerCertificate=${settings.trustServerCertificate ? 'Yes' : 'No'};MultiSubnetFailover=${settings.multiSubnetFailover ? 'Yes' : 'No'};`;
}
