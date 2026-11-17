/** Operational APIs return GMT timestamps, sometimes without an explicit suffix. */
export function utcTimestamp(value:string):string{
 const text=value.trim();
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?(?:Z|[+-]\d{2}:?\d{2})?$/i.test(text))throw Error('Invalid UTC timestamp.');
 const normalized=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text)?text:text+'Z';
 const instant=new Date(normalized);if(!Number.isFinite(instant.getTime()))throw Error('Invalid UTC timestamp.');
 return instant.toISOString();
}
