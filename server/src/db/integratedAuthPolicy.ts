import path from 'node:path';
/** Linux uses an AD service-account ticket, never a SQL username/password. */
export function assertIntegratedAuth(env:NodeJS.ProcessEnv=process.env,platform:NodeJS.Platform=process.platform):void {
 const mode=env.SQL_AUTH_MODE?.trim().toLowerCase()||'windows';
 if((env.SQL_TRUSTED_CONNECTION??'true').toLowerCase()!=='true')throw new Error('SQL_TRUSTED_CONNECTION must be true for integrated authentication.');
 if(platform==='win32'&&mode==='windows')return;
 if(platform==='linux'&&mode==='kerberos'){
  const cache=env.KRB5CCNAME?.replace(/^FILE:/,'');
  if(!env.KRB5CCNAME?.startsWith('FILE:')||!cache||!path.posix.isAbsolute(cache)||!env.KRB5_CONFIG||!path.posix.isAbsolute(env.KRB5_CONFIG))throw new Error('Linux Kerberos requires absolute KRB5_CONFIG and FILE: KRB5CCNAME paths.');
  return;
 }
 throw new Error('Use SQL_AUTH_MODE=windows on Windows or kerberos with a provisioned service-account ticket on Linux. SQL credentials are not accepted.');
}
