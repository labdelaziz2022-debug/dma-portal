import {assertForceCancelBroker,forceCancelActiveOnly,forceCancelOrderFilter,forceCancelOrderIds} from '../lib/forceCancelPolicy';
import {loadClientNamesForOrders} from '../db/etClientNames';
import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { canSeeSaudiIb12, requireAuthenticatedUser, reportNinResolver } from '../lib/entitlements';
import { AppError, forbidden } from '../lib/errors';
import { cancelSubmission, getForceCancelDelivery } from '../lib/forceCancelDelivery';
import { forceCancelSelection, forceCancelReference, findForceCancelOrders } from '../db/forceCancelRepository';
import { asOrdersDatabaseError } from '../db/ordersRepository';

export const forceCancelRouter=Router();
function cancellationAdmin(req:Parameters<typeof requireAuthenticatedUser>[0]){
  const user=requireAuthenticatedUser(req);if(user.role!=='admin'&&!user.isSuperAdmin)throw forbidden('Administrator access is required to configure or post cancellation requests.');return user;
}
function operator(req:Parameters<typeof requireAuthenticatedUser>[0]){
 const user=requireAuthenticatedUser(req);
 if(user.role!=='admin'&&!user.access?.cancelMarkets.length)throw forbidden('Force Cancel permission required.');
 return user;
}
function postingEnabled(){return process.env.FORCE_CANCEL_POST_ENABLED===undefined||process.env.FORCE_CANCEL_POST_ENABLED==='true';}
forceCancelRouter.get('/force-cancel/delivery-status',requireScreen('orders'),(req,res,next)=>{
 try{operator(req);const endpoint=getForceCancelDelivery().configuration();res.setHeader('Cache-Control','no-store');res.json({configured:!!endpoint.url,revision:endpoint.revision,postEnabled:postingEnabled()});}
 catch(error){next(error instanceof AppError?error:new AppError(503,'Cancellation delivery status could not be loaded.'));}
});
forceCancelRouter.get('/force-cancel/configuration',requireScreen('orders'),requireScreen('access-control'),(req,res,next)=>{
  try{cancellationAdmin(req);res.setHeader('Cache-Control','no-store');res.json({...getForceCancelDelivery().configuration(),postEnabled:postingEnabled()});}catch(error){next(error instanceof AppError?error:new AppError(503,'Private cancellation configuration could not be loaded. Check server storage.'));}
});
forceCancelRouter.put('/force-cancel/configuration',requireScreen('orders'),requireScreen('access-control'),async(req,res,next)=>{
  try{const user=cancellationAdmin(req);const result=await getForceCancelDelivery().configure(req.body);console.info(JSON.stringify({event:'force_cancel_endpoint_configured',actor:user.userId,revision:result.revision}));res.json({...result,postEnabled:postingEnabled()});}
  catch(error){next(error instanceof AppError?error:new AppError(503,'API configuration could not be saved. Check private server storage.'));}
});
forceCancelRouter.post('/force-cancel/send',requireScreen('orders'),async(req,res,next)=>{
  try{
    const user=operator(req);if(!postingEnabled())throw forbidden('Cancellation API posting is disabled on the backend. Copy JSON remains available.');
    const input=cancelSubmission(req.body),broker=forceCancelSelection(input.brokerId),market=forceCancelSelection(input.marketId),hub=forceCancelSelection(input.hubId===undefined?'all':input.hubId);
    assertForceCancelBroker(broker);const orderId=forceCancelOrderFilter(input.orderId,input.selectionMode),orderIds=forceCancelOrderIds(input.selectedOrderIds,input.selectionMode),activeOnly=forceCancelActiveOnly(input.orderScope,input.selectionMode);const securityId=input.securityId===undefined||input.securityId==='all'?null:forceCancelSelection(input.securityId);
    const result=await getForceCancelDelivery().send(input,user.userId,async()=> (await findForceCancelOrders(broker,market,!canSeeSaudiIb12(user),hub,orderId,securityId,orderIds,activeOnly)).filter(row=>!user.access||user.access.cancelMarkets.includes(row.marketId)).map(row=>row.orderID));
    console.info(JSON.stringify({event:'force_cancel_submission',actor:user.userId,attemptId:result.attemptId,count:result.submittedCount,outcome:result.outcome,httpStatus:result.httpStatus}));
    res.setHeader('Cache-Control','no-store');res.json(result);
  }catch(error){next(error instanceof AppError?error:new AppError(503,'Cancellation submission could not be completed. Check its outcome before submitting again; no automatic retry was attempted.'));}
});
forceCancelRouter.get('/force-cancel/reference',requireScreen('orders'),async(req,res,next)=>{
  try{const user=operator(req),activeOnly=forceCancelActiveOnly(req.query.orderScope,'batch');res.setHeader('Cache-Control','no-store');res.json({data:[await forceCancelReference(!canSeeSaudiIb12(user),activeOnly,user.access?.cancelMarkets)],orderScope:activeOnly?'active':'all'});}
  catch(error){next(error instanceof AppError?error:asOrdersDatabaseError(error));}
});
forceCancelRouter.get('/force-cancel/orders',requireScreen('orders'),async(req,res,next)=>{
  try{
    const user=operator(req),brokerId=forceCancelSelection(req.query.brokerId),marketId=forceCancelSelection(req.query.marketId),hubId=forceCancelSelection(req.query.hubId===undefined?'all':req.query.hubId);
    assertForceCancelBroker(brokerId);const orderId=forceCancelOrderFilter(req.query.orderId,req.query.selectionMode),orderIds=forceCancelOrderIds(req.query.orderIds,req.query.selectionMode),activeOnly=forceCancelActiveOnly(req.query.orderScope,req.query.selectionMode);const securityId=req.query.securityId===undefined||req.query.securityId==='all'?null:forceCancelSelection(req.query.securityId);
    const rows=(await findForceCancelOrders(brokerId,marketId,!canSeeSaudiIb12(user),hubId,orderId,securityId,orderIds,activeOnly)).filter(row=>!user.access||user.access.cancelMarkets.includes(row.marketId));
    const clientNames=user.entitlements.canRevealNin?await loadClientNamesForOrders(rows.map(row=>row.orderID),!canSeeSaudiIb12(user)):new Map<number,string>();
    const resolveAccount=reportNinResolver(user,user.entitlements.canRevealNin,'orders');
    const data=rows.map(row=>({...row,clientName:clientNames.get(row.orderID)??null,account:resolveAccount(row.account??'').value,newOrderFIXMessage:user.entitlements.canRevealNin?row.newOrderFIXMessage:null}));
    res.setHeader('Cache-Control','no-store');res.json({data,totalCount:data.length,brokerId,marketId,hubId,orderId,orderScope:activeOnly?'active':'all',selectionMode:req.query.selectionMode??'batch',lastUpdatedUtc:new Date().toISOString(),rawFixAvailable:user.entitlements.canRevealNin});
  }catch(error){next(error instanceof AppError?error:asOrdersDatabaseError(error));}
});
