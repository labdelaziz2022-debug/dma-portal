import {createContext,useContext} from 'react';
export interface BrokerIdentity {code:string;internationalBrokerId:number|null;adviserId:number|null;internationalBrokerName:string|null;adviserName:string|null}
export function brokerIdentityText(row:BrokerIdentity){return [row.code,row.internationalBrokerName,row.adviserName].filter(Boolean).join(' · ');}
export function createBrokerDirectory(rows:BrokerIdentity[]){
 const exact=new Map<string,BrokerIdentity[]>(),folded=new Map<string,BrokerIdentity[]>();
 for(const row of rows){const same=exact.get(row.code)??[];same.push(row);exact.set(row.code,same);const key=row.code.toLowerCase(),aliases=folded.get(key)??[];aliases.push(row);folded.set(key,aliases);}
 const find=(code:string)=>{const candidates=exact.get(code)??folded.get(code.toLowerCase())??[];return candidates.length===1?candidates[0]:null;};
 return{rows,label:(code:string)=>{const row=find(code);return row?brokerIdentityText(row):code;},matches:(code:string,needle:string)=>{const row=find(code);return !!row&&brokerIdentityText(row).toLowerCase().includes(needle.toLowerCase());}};
}
export const BrokerIdentityContext=createContext(createBrokerDirectory([]));
export function useBrokerIdentities(){return useContext(BrokerIdentityContext);}
