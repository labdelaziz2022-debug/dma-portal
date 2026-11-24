import {getSqlPool,ordersDatabase,ordersUseSqlServer} from './sqlServer';
import {etDatabase} from './etIdentitySql';
import {AppError} from '../lib/errors';
import {cache,REFERENCE_TTL_MS} from '../lib/cache';
import type {ClientListGroup} from '../mockData/accessControl';
import {clientListGroupsState} from '../mockData/accessControl';
export interface EtBrokerIdentity {code:string;internationalBrokerId:number|null;adviserId:number|null;internationalBrokerName:string|null;adviserName:string|null}
export function automaticBrokerGroups(rows:EtBrokerIdentity[]):ClientListGroup[]{
 const groups=new Map<string,ClientListGroup>();for(const row of rows){
  if(!row.internationalBrokerName||row.internationalBrokerId===null)continue;
  const definitions=[{id:`auto:ib:${row.internationalBrokerId}`,name:row.internationalBrokerName,side:'sell' as const,groupingKey:'IB' as const}];
  const candidates:Omit<ClientListGroup,'rawCodes'>[]=[...definitions];
  if(row.adviserId!==null&&row.adviserName)candidates.push({id:`auto:ibfm:${row.internationalBrokerId}:${row.adviserId}`,name:`${row.internationalBrokerName} · ${row.adviserName}`,side:'buy',groupingKey:'IB+FM'});
  for(const candidate of candidates){const group=groups.get(candidate.id)??{...candidate,automatic:true,rawCodes:[]};if(!group.rawCodes.includes(row.code))group.rawCodes.push(row.code);groups.set(candidate.id,group);}
 }
 return[...groups.values()].map(g=>({...g,rawCodes:g.rawCodes.sort()})).sort((a,b)=>a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
export async function loadEtBrokerIdentities():Promise<EtBrokerIdentity[]>{
 if(!ordersUseSqlServer())return[];return cache.getOrSet(`et-broker-identities:${etDatabase()}`,REFERENCE_TTL_MS,async()=>{
  const pool=await getSqlPool(ordersDatabase()),bs=etDatabase();const result=await pool.request().query<EtBrokerIdentity>(`SELECT TOP (50001) eb.Code AS code,
 CASE WHEN COUNT(*)=1 THEN MAX(eb.AccountsBrokerID) END AS internationalBrokerId,
 CASE WHEN COUNT(*)=1 THEN MAX(eb.AccountsAdviserID) END AS adviserId,
 CASE WHEN COUNT(*)=1 THEN MAX(ib.name) END AS internationalBrokerName,
 CASE WHEN COUNT(*)=1 THEN MAX(adv.name) END AS adviserName
 FROM (SELECT DISTINCT Code,B2BBrokerID,AccountsBrokerID,AccountsAdviserID FROM ${bs}.dbo.ETB2bbrokers) eb
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT CONVERT(nvarchar(300),NameE) COLLATE DATABASE_DEFAULT)=1 THEN MIN(CONVERT(nvarchar(300),NameE) COLLATE DATABASE_DEFAULT) END name FROM ${bs}.dbo.ETAccountsBrokers WHERE AccountsBrokerID=eb.AccountsBrokerID) ib
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT CONVERT(nvarchar(300),NameE) COLLATE DATABASE_DEFAULT)=1 THEN MIN(CONVERT(nvarchar(300),NameE) COLLATE DATABASE_DEFAULT) END name FROM ${bs}.dbo.ETAccountsAdvisers WHERE AccountsAdviserID=eb.AccountsAdviserID) adv
 GROUP BY eb.Code;`);if(result.recordset.length>50000)throw new AppError(422,'Too many broker identity mappings. No partial directory or automatic groups were returned.');return result.recordset.map(row=>({...row,code:String(row.code??'').trim(),internationalBrokerName:row.internationalBrokerName?.trim()||null,adviserName:row.adviserName?.trim()||null})).filter(row=>row.code);
 });
}

export async function brokerCodesForName(search:string){
 const needle=search.toLowerCase(),rows=await loadEtBrokerIdentities();const exact=rows.filter(row=>row.code.toLowerCase()===needle);if(exact.length)return exact.map(row=>row.code);return rows.filter(row=>row.code.toLowerCase()===needle||(row.internationalBrokerName??'').toLowerCase().includes(needle)||(row.adviserName??'').toLowerCase().includes(needle)||search===`auto:ib:${row.internationalBrokerId}`||search===`auto:ibfm:${row.internationalBrokerId}:${row.adviserId}`).map(row=>row.code);
}
export async function brokerCodesForGroup(search:string){
 const manual=clientListGroupsState.find(group=>group.id===search||group.name.toLowerCase()===search.toLowerCase());
 return manual?[...new Set(manual.rawCodes)]:brokerCodesForName(search);
}
