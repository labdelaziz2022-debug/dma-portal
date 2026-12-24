import {createHash} from 'crypto';
import {getApiMonitorCards,monitorEndpoint,monitorResponse} from '../lib/apiMonitorCards';
import {loadClientNamesForOrders} from '../db/etClientNames';
import {Router} from 'express';
import {requireScreen} from '../middleware/requireScreen';
import {canSeeSaudiIb12,requireAuthenticatedUser,reportNinResolver} from '../lib/entitlements';
import {AppError,badRequest,forbidden,notFound} from '../lib/errors';
import {getPortalReadApis,readApiId} from '../lib/portalReadApis';
import {requestPortalReadApi} from '../lib/portalReadTransport';
import {fixMessages,rejectedOrders,rejectionCount} from '../lib/portalApiData';
import {apiReportingDay,findCurrentApiOrders,findVisibleApiSecurities,findApiSecurityIdentities} from '../db/portalApiOrdersRepository';
import {forceCancelId} from '../db/forceCancelRepository';
import {cache} from '../lib/cache';
export const portalApisRouter=Router();
const admin=(req:Parameters<typeof requireAuthenticatedUser>[0])=>{const user=requireAuthenticatedUser(req);if(user.role!=='admin'&&!user.isSuperAdmin)throw forbidden('Administrator access is required for API management.');return user;};
const safeError=(error:unknown)=>error instanceof AppError?error:new AppError(503,'Portal API data is unavailable. Check the endpoint settings and server connection.');
portalApisRouter.get('/portal-apis',requireScreen('access-control'),(req,res,next)=>{try{admin(req);res.setHeader('Cache-Control','no-store');res.json({data:getPortalReadApis().list()});}catch(e){next(safeError(e));}});
portalApisRouter.put('/portal-apis/:id',requireScreen('access-control'),async(req,res,next)=>{try{admin(req);const id=readApiId(String(req.params.id));if(req.body?.id!==id)throw badRequest('API identity does not match the selected endpoint.');res.json({data:await getPortalReadApis().save(req.body)});}catch(e){next(safeError(e));}});
portalApisRouter.get('/orders/:orderId/fix-messages',requireScreen('orders'),async(req,res,next)=>{
 try{
  const user=requireAuthenticatedUser(req),orderId=forceCancelId(req.params.orderId);if(req.query.source!=='today')throw badRequest('OrderFIXMessages is available only for Today.');
  if(user.access&&!user.access.allMarkets){
    const row=await (await import('../db/ordersRepository')).findOrderAccess(orderId,'today');
    if(!row||!user.access.markets.includes(row.marketId))throw notFound('Order unavailable.');
  }
  const allowed=await findCurrentApiOrders([orderId],!canSeeSaudiIb12(user));if(!allowed.has(orderId))throw notFound('Current-day order was not found in your authorized DMA scope.');
  const config=getPortalReadApis().get('order-fix-messages');const snapshot=await cache.getOrSet(`api-order-fix:${config.revision}:${orderId}:${apiReportingDay()}`,5000,async()=>({rows:fixMessages(await requestPortalReadApi(config,orderId),orderId),at:new Date().toISOString()}));const rows=snapshot.rows;
  res.setHeader('Cache-Control','no-store');res.json({data:rows.map(row=>({...row,fixMessage:user.entitlements.canRevealNin?row.fixMessage:null,clOrdID:user.entitlements.canRevealNin?row.clOrdID:null})),rawFixAvailable:user.entitlements.canRevealNin,lastUpdatedUtc:snapshot.at});
 }catch(e){next(safeError(e));}
});
portalApisRouter.get('/monitoring/api-rejected-orders',requireScreen('monitoring'),async(req,res,next)=>{
 try{
  const user=requireAuthenticatedUser(req),apis=getPortalReadApis(),config=apis.get('rejected-orders'),countConfig=apis.get('rejected-orders-count'),allScope=canSeeSaudiIb12(user);
  if(!config.enabled||!config.url){res.json({configured:false,data:[],totalCount:0,reportedCount:null,warnings:[],lastUpdatedUtc:null});return;}
  // Keep the server snapshot aligned with the monitoring client's three-second
  // refresh contract so a successful poll cannot return a ten-second-old card.
  const snapshot=await cache.getOrSet(`api-rejections:${config.revision}:${countConfig.revision}:${apiReportingDay()}:${allScope}`,3000,async()=>{
   const rows=rejectedOrders(await requestPortalReadApi(config));let reportedCount:number|null=null,countFailed=false;
   if(allScope&&countConfig.enabled&&countConfig.url){try{reportedCount=rejectionCount(await requestPortalReadApi(countConfig));}catch{countFailed=true;}}
   return{rows,reportedCount,countFailed,at:new Date().toISOString()};
  });
  const allowed=allScope?new Set<number>():await findCurrentApiOrders([...new Set(snapshot.rows.flatMap(row=>row.orderID===null?[]:[row.orderID]))],true);
  const visibleSecurities=allScope?new Set<string>():await findVisibleApiSecurities([...new Set(snapshot.rows.filter(row=>row.orderID===null||!allowed.has(row.orderID)).map(row=>row.isinCode).filter(Boolean))]);
  const rows=allScope?snapshot.rows:snapshot.rows.filter(row=>(row.orderID!==null&&allowed.has(row.orderID))||visibleSecurities.has(row.isinCode)),resolve=reportNinResolver(user,user.entitlements.canRevealNin,'monitoring');
  const warnings=[];if(rows.length!==snapshot.rows.length)warnings.push('Some API records could not be verified within your permitted market scope.');if(!allScope)warnings.push('The global count is withheld for restricted scopes.');
  if(snapshot.countFailed)warnings.push('The count API is unavailable; the details count remains visible.');if(snapshot.reportedCount!==null&&snapshot.reportedCount!==rows.length)warnings.push('The API-reported count differs from the verified returned details. No missing details were inferred.');
  let names=new Map<number,string>();
  if(user.entitlements.canRevealNin){try{names=await loadClientNamesForOrders(rows.flatMap(row=>row.orderID===null?[]:[row.orderID]),!allScope);}catch{warnings.push('Client names are unavailable. Returned rejections remain visible.');}}
  let identities=new Map<string,{securityId:number;marketId:number;bloombergCode:string|null}>();
  try{const isins=[...new Set(rows.map(row=>row.isinCode).filter(Boolean))].sort();const identityKey=createHash('sha256').update(JSON.stringify(isins)).digest('hex');identities=await cache.getOrSet(`api-rejection-securities:${allScope}:${identityKey}`,60000,()=>findApiSecurityIdentities(isins,!allScope));}catch{warnings.push('Security lookup is unavailable. API identifiers remain visible.');}
  const data=rows.map(row=>{const account=resolve(row.accountCode).value;const reason=!user.entitlements.canRevealNin&&row.accountCode?row.rejectionReason.replace(new RegExp(row.accountCode.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'gi'),()=>account):row.rejectionReason;const identity=identities.get(row.isinCode);return{...row,securityId:identity?.securityId??null,marketId:identity?.marketId??null,bloombergCode:identity?.bloombergCode||row.bloombergCode,senderSubId:user.entitlements.canRevealNin?row.senderSubId:null,clientName:names.get(row.orderID!)??null,accountCode:account,rejectionReason:reason,rejectionFIXMessage:user.entitlements.canRevealNin?row.rejectionFIXMessage:null};});
  res.setHeader('Cache-Control','no-store');res.json({configured:true,data,totalCount:data.length,reportedCount:snapshot.reportedCount,warnings,lastUpdatedUtc:snapshot.at});
 }catch(e){next(safeError(e));}
});

// Generic APIs can contain unrestricted data; custom cards are administrator-only.
portalApisRouter.get('/monitoring/api-cards',requireScreen('monitoring'),(req,res,next)=>{try{admin(req);res.setHeader('Cache-Control','no-store');res.json({data:getApiMonitorCards().list().map(({url:_,tokenEnv:__,...card})=>card)});}catch(e){next(safeError(e));}});
portalApisRouter.get('/portal-api-cards',requireScreen('access-control'),(req,res,next)=>{try{admin(req);res.setHeader('Cache-Control','no-store');res.json({data:getApiMonitorCards().list()});}catch(e){next(safeError(e));}});
portalApisRouter.post('/portal-api-cards',requireScreen('access-control'),async(req,res,next)=>{try{admin(req);res.json({data:await getApiMonitorCards().save(req.body)});}catch(e){next(safeError(e));}});
portalApisRouter.get('/monitoring/api-cards/:id',requireScreen('monitoring'),async(req,res,next)=>{try{admin(req);const card=getApiMonitorCards().get(String(req.params.id));if(!card.enabled)throw badRequest('This API card is disabled.');const report=await cache.getOrSet(`custom-api-card:${card.id}:${card.revision}`,5000,async()=>({...monitorResponse(await requestPortalReadApi(monitorEndpoint(card))),lastUpdatedUtc:new Date().toISOString()}));res.setHeader('Cache-Control','no-store');res.json(report);}catch(e){next(safeError(e));}});
