import {AppError} from '../lib/errors';
import {archiveQueryTimeoutMs} from './archiveQueryPolicy';

/** Reports have a separate budget; interactive order queries keep their timeout. */
export function analysisQueryTimeoutMs(source?:string):number {
 const configured=Number(process.env.SQL_ANALYSIS_REQUEST_TIMEOUT_MS);
 return Number.isSafeInteger(configured)&&configured>=1000&&configured<=600000?configured:source==='historical'?archiveQueryTimeoutMs():120000;
}

export function analysisQueryError(error:unknown,label:string):AppError {
 if(error instanceof AppError)return error;
 const value=error as {code?:string;number?:number;originalError?:{code?:string;info?:{number?:number}}}|null;
 if(value?.code==='ETIMEOUT'||value?.number===-2||value?.originalError?.code==='ETIMEOUT'||value?.originalError?.info?.number===-2)
  return new AppError(504,`${label} exceeded its SQL query time limit. Try a shorter historical range or filter by broker or market, then retry.`);
 return new AppError(503,`${label} is temporarily unavailable. Check the reporting source, database connection and service-account read permissions.`);
}
