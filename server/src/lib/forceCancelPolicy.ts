import {badRequest,forbidden} from './errors';
/** Non-configurable cancellation exclusion; enforced before every preview/dispatch. */
export const FORCE_CANCEL_EXCLUDED_BROKER_ID=40333;
export function assertForceCancelBroker(brokerId:number|null){if(brokerId===FORCE_CANCEL_EXCLUDED_BROKER_ID)throw forbidden('B2B broker 40333 is excluded from force cancellation.');}
export function forceCancelOrderFilter(value:unknown,selectionMode:unknown):number|null{
 if(selectionMode!==undefined&&selectionMode!=='batch'&&selectionMode!=='single')throw badRequest('Choose batch or single-order cancellation.');
 if(value===undefined||value===''){if(selectionMode==='single')throw badRequest('Enter an exact order ID for single-order cancellation.');return null;}
 if(typeof value!=='string'||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)<1)throw badRequest('Enter one valid, exact order ID.');
 return Number(value);
}
