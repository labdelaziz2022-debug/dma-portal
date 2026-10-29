import { Router } from 'express';
import { requireScreen } from '../middleware/requireScreen';
import { canSeeSaudiIb12, requireAuthenticatedUser, reportNinResolver } from '../lib/entitlements';
import { AppError } from '../lib/errors';
import { forceCancelId, forceCancelReference, findForceCancelOrders } from '../db/forceCancelRepository';
import { asOrdersDatabaseError } from '../db/ordersRepository';

export const forceCancelRouter=Router();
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
