import {badRequest} from './errors';
import type {EtBrokerIdentity} from '../db/etBrokerGroups';
/** Commas/newlines mean alternatives inside one field; separate fields are combined. */
export function brokerSearchTerms(value:string|undefined){const terms=(value??'').split(/[,\n;]+/).map(part=>part.trim()).filter(Boolean);if(value?.trim()&&!terms.length)throw badRequest('Enter at least one search value.');if(terms.length>50)throw badRequest('Use at most 50 search values per field.');return terms;}
export function brokerIdentityMatches(row:EtBrokerIdentity,filters:{internationalBrokerName?:string;internationalBrokerId?:string;fundManager?:string}){
 const contains=(value:string|null,query:string|undefined)=>!query||brokerSearchTerms(query).some(term=>(value??'').toLocaleLowerCase().includes(term.toLocaleLowerCase()));
 return contains(row.internationalBrokerName,filters.internationalBrokerName)&&contains(row.adviserName,filters.fundManager)&&(!filters.internationalBrokerId||brokerSearchTerms(filters.internationalBrokerId).some(term=>row.internationalBrokerId!=null&&Number(row.internationalBrokerId)===Number(term)));
}
export function brokerIdentityQuery(row:EtBrokerIdentity,query:string){const text=[row.code,row.internationalBrokerName,row.adviserName,row.internationalBrokerId,row.adviserId].filter(value=>value!=null).join(' ').toLocaleLowerCase();return brokerSearchTerms(query).some(term=>text.includes(term.toLocaleLowerCase()));}
export const brokerLikeValue=(value:string)=>'%'+value.replace(/[~%_[]/g,char=>'~'+char)+'%';
