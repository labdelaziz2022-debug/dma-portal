/** Archive requests have a separate budget without widening today's queries. */
export function archiveQueryTimeoutMs():number {
 const value=Number(process.env.SQL_ARCHIVE_REQUEST_TIMEOUT_MS);
 return Number.isSafeInteger(value)&&value>=1000&&value<=600000?value:180000;
}
export function archiveRequest<T extends object>(request:T,source:string):T {
 if(source==='historical')Object.assign(request,{overrides:{requestTimeout:archiveQueryTimeoutMs()}});
 return request;
}
