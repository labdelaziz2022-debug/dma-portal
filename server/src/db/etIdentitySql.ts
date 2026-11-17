import {AppError} from '../lib/errors';
/** Local read-only identity tables; identifiers never come from request data. */
export function quoteIdentityDatabase(name:string){if(!/^[A-Za-z0-9_]+$/.test(name))throw new AppError(503,'Invalid identity database identifier.');return `[${name}]`;}
export function etDatabase(){return quoteIdentityDatabase(process.env.SQL_CLIENTS_LOCAL_DATABASE?.trim()||'BS');}
export function brokerIdentityApply(code:string,alias='etBroker'){
 const bs=etDatabase();return `OUTER APPLY (SELECT
 CASE WHEN COUNT(*)=1 THEN MAX(mapping.AccountsBrokerID) END AS internationalBrokerId,
 CASE WHEN COUNT(*)=1 THEN MAX(mapping.AccountsAdviserID) END AS adviserId,
 CASE WHEN COUNT(*)=1 THEN MAX(ib.name) END AS internationalBrokerName,
 CASE WHEN COUNT(*)=1 THEN MAX(adviser.name) END AS adviserName
 FROM (SELECT DISTINCT B2BBrokerID,AccountsBrokerID,AccountsAdviserID FROM ${bs}.dbo.ETB2bbrokers WHERE Code COLLATE DATABASE_DEFAULT = ${code} COLLATE DATABASE_DEFAULT) mapping
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END AS name FROM ${bs}.dbo.ETAccountsBrokers WHERE AccountsBrokerID=mapping.AccountsBrokerID) ib
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT NameE)=1 THEN MIN(NameE) END AS name FROM ${bs}.dbo.ETAccountsAdvisers WHERE AccountsAdviserID=mapping.AccountsAdviserID) adviser) ${alias}`;
}
export function brokerNameSearch(code:string,parameter:string,includeNumbers=false){return `EXISTS(SELECT 1 FROM ${etDatabase()}.dbo.ETB2bbrokers eb LEFT JOIN ${etDatabase()}.dbo.ETAccountsBrokers ib ON ib.AccountsBrokerID=eb.AccountsBrokerID LEFT JOIN ${etDatabase()}.dbo.ETAccountsAdvisers adv ON adv.AccountsAdviserID=eb.AccountsAdviserID WHERE eb.Code COLLATE DATABASE_DEFAULT=${code} COLLATE DATABASE_DEFAULT AND (ib.NameE LIKE ${parameter} OR adv.NameE LIKE ${parameter} OR CONCAT(ib.NameE,N' · ',adv.NameE) LIKE ${parameter}${includeNumbers?` OR CONVERT(varchar(20),eb.AccountsBrokerID) LIKE ${parameter} OR CONVERT(varchar(20),eb.AccountsAdviserID) LIKE ${parameter}`:''}))`;}
export function clientIdentityApply(accountCode:string,marketId:string,liveDatabase:string,alias='etClient'){
 return `OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT ac.AccountID)=1 THEN MIN(ac.AccountID) END AS clientId
 FROM ${liveDatabase}.DMA.AccountCodes ac WHERE ac.Value COLLATE DATABASE_DEFAULT=${accountCode} COLLATE DATABASE_DEFAULT AND (ac.MarketID=${marketId} OR ac.MarketID IS NULL)) ${alias}Key
 OUTER APPLY(SELECT CASE WHEN COUNT(DISTINCT ec.NameE)=1 THEN MIN(ec.NameE) END AS clientName FROM ${etDatabase()}.dbo.ETclients ec WHERE ec.ClientID=${alias}Key.clientId) ${alias}`;
}
export function directClientName(accountId:string){return `(SELECT CASE WHEN COUNT(DISTINCT ec.NameE)=1 THEN MIN(ec.NameE) END FROM ${etDatabase()}.dbo.ETclients ec WHERE ec.ClientID=${accountId})`;}
