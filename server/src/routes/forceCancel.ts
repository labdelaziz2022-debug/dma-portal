import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { canSeeSaudiIb12, requireAuthenticatedUser, reportNinResolver } from '../lib/entitlements';
import { AppError, forbidden } from '../lib/errors';
import { cancelSubmission, getForceCancelDelivery } from '../lib/forceCancelDelivery';
import { forceCancelId, forceCancelReference, findForceCancelOrders } from '../db/forceCancelRepository';
import { asOrdersDatabaseError } from '../db/ordersRepository';

export const forceCancelRouter=Router();
function cancellationAdmin(req:Parameters<typeof requireAuthenticatedUser>[0]){
  const user=requireAuthenticatedUser(req);if(user.role!=='admin'&&!user.isSuperAdmin)throw forbidden('Administrator access is required to configure or post cancellation requests.');return user;
}
function postingEnabled(){return process.env.FORCE_CANCEL_POST_ENABLED===undefined||process.env.FORCE_CANCEL_POST_ENABLED==='true';}
forceCancelRouter.get('/force-cancel/configuration',requireScreen('orders'),requireScreen('access-control'),(req,res,next)=>{
  try{cancellationAdmin(req);res.setHeader('Cache-Control','no-store');res.json({...getForceCancelDelivery().configuration(),postEnabled:postingEnabled()});}catch(error){next(error instanceof AppError?error:new AppError(503,'Private cancellation configuration could not be loaded. Check server storage.'));}
});
forceCancelRouter.put('/force-cancel/configuration',requireScreen('orders'),requireScreen('access-control'),async(req,res,next)=>{
  try{const user=cancellationAdmin(req);const result=await getForceCancelDelivery().configure(req.body);console.info(JSON.stringify({event:'force_cancel_endpoint_configured',actor:user.userId,revision:result.revision}));res.json({...result,postEnabled:postingEnabled()});}
  catch(error){next(error instanceof AppError?error:new AppError(503,'API configuration could not be saved. Check private server storage.'));}
});
forceCancelRouter.post('/force-cancel/send',requireScreen('orders'),requireScreen('access-control'),async(req,res,next)=>{
  try{
    const user=cancellationAdmin(req);if(!postingEnabled())throw forbidden('Cancellation API posting is disabled on the backend. Copy JSON remains available.');
    const input=cancelSubmission(req.body),broker=forceCancelId(input.brokerId),market=forceCancelId(input.marketId);
    const result=await getForceCancelDelivery().send(input,user.userId,async()=> (await findForceCancelOrders(broker,market,!canSeeSaudiIb12(user))).map(row=>row.orderID));
    console.info(JSON.stringify({event:'force_cancel_submission',actor:user.userId,attemptId:result.attemptId,count:result.submittedCount,outcome:result.outcome,httpStatus:result.httpStatus}));
    res.setHeader('Cache-Control','no-store');res.json(result);
  }catch(error){next(error instanceof AppError?error:new AppError(503,'Cancellation submission could not be completed. Check its outcome before submitting again; no automatic retry was attempted.'));}
});
forceCancelRouter.get('/force-cancel/reference',requireScreen('orders'),async(req,res,next)=>{
  try{const user=requireAuthenticatedUser(req);res.json({data:[await forceCancelReference(!canSeeSaudiIb12(user))]});}
  catch(error){next(error instanceof AppError?error:asOrdersDatabaseError(error));}
});
forceCancelRouter.get('/force-cancel/orders',requireScreen('orders'),async(req,res,next)=>{
  try{
    const user=requireAuthenticatedUser(req),brokerId=forceCancelId(req.query.brokerId),marketId=forceCancelId(req.query.marketId);
    const rows=await findForceCancelOrders(brokerId,marketId,!canSeeSaudiIb12(user));
    const resolveAccount=reportNinResolver(user,user.entitlements.canRevealNin,'orders');
    const data=rows.map(row=>({...row,account:resolveAccount(row.account??'').value,newOrderFIXMessage:user.entitlements.canRevealNin?row.newOrderFIXMessage:null}));
    res.setHeader('Cache-Control','no-store');res.json({data,totalCount:data.length,brokerId,marketId,lastUpdatedUtc:new Date().toISOString(),rawFixAvailable:user.entitlements.canRevealNin});
  }catch(error){next(error instanceof AppError?error:asOrdersDatabaseError(error));}
});
