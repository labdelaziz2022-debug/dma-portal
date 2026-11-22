/** Move one existing key without dropping hidden columns or duplicating keys. */
export function moveTableColumn(order:readonly string[],key:string,index:number):string[]{
 const current=order.indexOf(key);if(current<0||!Number.isInteger(index)||index<0||index>=order.length)return [...order];
 const next=[...order];next.splice(current,1);next.splice(index,0,key);return next;
}
