import {Router} from 'express';
import {requireAuthenticatedUser,hasScreenAccess} from '../lib/entitlements';
import {forbidden,AppError} from '../lib/errors';
import {loadEtBrokerIdentities} from '../db/etBrokerGroups';
export const etIdentitiesRouter=Router();
etIdentitiesRouter.get('/broker-identities',async(req,res,next)=>{try{const user=requireAuthenticatedUser(req);if(!(['orders','analysis','b2broker','router','local-brokers','monitoring','fix-parser','atdl-analysis','access-control'] as const).some(screen=>hasScreenAccess(user,screen)))throw forbidden('Broker-reference access is not available for this role.');res.json({data:await loadEtBrokerIdentities()});}catch(e){next(e instanceof AppError?e:new AppError(503,'BS broker reference data is unavailable. Original codes remain usable.'));}});
