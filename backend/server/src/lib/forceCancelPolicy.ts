import {badRequest,forbidden} from './errors';
/** Non-configurable cancellation exclusion; enforced before every preview/dispatch. */
export const FORCE_CANCEL_EXCLUDED_BROKER_ID=40333;
export function assertForceCancelBroker(brokerId:number|null){if(brokerId===FORCE_CANCEL_EXCLUDED_BROKER_ID)throw forbidden('B2B broker 40333 is excluded from force cancellation.');}
export function forceCancelActiveOnly(value:unknown,selectionMode:unknown):boolean{
 if(selectionMode==='single'||selectionMode==='selected')return false;
 if(value===undefined||value===''||value==='active')return true;
 if(value==='all')return false;
 throw badRequest('Choose Active orders or All orders.');
}
export function forceCancelOrderFilter(value:unknown,selectionMode:unknown):number|null{
 if(selectionMode!==undefined&&selectionMode!=='batch'&&selectionMode!=='single'&&selectionMode!=='selected')throw badRequest('Choose batch, single-order, or selected-orders cancellation.');
 if(value===undefined||value===''){if(selectionMode==='single')throw badRequest('Enter an exact order ID for single-order cancellation.');return null;}
 if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<1)throw badRequest('Enter one valid, exact order ID.');
 return Number(value);
}
export function forceCancelOrderIds(value:unknown,selectionMode:unknown):number[]|null{
 if(selectionMode!=='selected')return null;
 const values=Array.isArray(value)?value:typeof value==='string'?value.split(','):[];
 const ids=values.map(item=>typeof item==='number'?item:Number(String(item).trim()));
 if(!ids.length||ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||id<1)||new Set(ids).size!==ids.length)throw badRequest('Select between 1 and 100 unique valid order IDs.');
 return ids;
}
