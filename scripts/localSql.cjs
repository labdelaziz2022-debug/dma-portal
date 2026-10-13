function localSqlEnvironment(env, platform) {
  if(platform!=='win32')throw Error('Windows-authenticated SQL testing requires Windows.');
  if(!env.Authentication__SuperAdmin__InitialPassword || env.Authentication__SuperAdmin__InitialPassword.length<14)throw Error('Set Authentication__SuperAdmin__InitialPassword to your super-admin passphrase (at least 14 characters) before starting SQL mode.');
  return {
    SQL_SERVER:env.SQL_SERVER || 'EFGDMADB-AG',SQL_DATABASE:env.SQL_DATABASE || 'DMA',SQL_DATABASE_ORDERS:env.SQL_DATABASE_ORDERS || env.SQL_DATABASE || 'DMA',
    SQL_DATABASE_ORDERS_ARCHIVE:env.SQL_DATABASE_ORDERS_ARCHIVE || 'Arch_dma',SQL_DATABASE_TRADE_TODAY:env.SQL_DATABASE_TRADE_TODAY || 'DMA',SQL_DATABASE_TRADE_ARCHIVE:env.SQL_DATABASE_TRADE_ARCHIVE || 'Arch_dma',
    SQL_DATABASE_STREAM_TODAY:env.SQL_DATABASE_STREAM_TODAY || 'DMAstream',SQL_DATABASE_STREAM_ARCHIVE:env.SQL_DATABASE_STREAM_ARCHIVE || 'Arch_dmastream',SQL_CLIENTS_LOCAL_DATABASE:env.SQL_CLIENTS_LOCAL_DATABASE || 'BS',
    SQL_AUTH_MODE:'windows',SQL_TRUSTED_CONNECTION:'true',SQL_DRIVER:env.SQL_DRIVER || 'ODBC Driver 18 for SQL Server',SQL_ENCRYPT:env.SQL_ENCRYPT || 'true',SQL_TRUST_SERVER_CERTIFICATE:env.SQL_TRUST_SERVER_CERTIFICATE || 'false',
    ORDERS_DATA_SOURCE:'sqlserver',TRADE_ANALYSIS_DATA_SOURCE:'sqlserver',STREAM_ANALYSIS_DATA_SOURCE:'sqlserver'
  };
}
module.exports={localSqlEnvironment};
