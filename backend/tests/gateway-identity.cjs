const assert=require('node:assert/strict'),crypto=require('node:crypto'),load=require('./helpers/load-ts.cjs');
process.env.GATEWAY_SIGNING_SECRET='gateway-tests-only-abcdefghijklmnopqrstuvwxyz';
const {verifyGatewayToken}=load('backend/server/src/middleware/auth.ts');
function issue(p){const body=Buffer.from(JSON.stringify(p)).toString('base64url');return 'gateway_'+body+'.'+crypto.createHmac('sha256',process.env.GATEWAY_SIGNING_SECRET).update('gateway:'+body).digest('hex');}
const p={aud:'dma-legacy',userId:'ad-alice',email:'alice@company.test',displayName:'Alice',role:'et_member',desks:['egypt'],canRevealNin:false,isSuperAdmin:false,issuedAtUtc:new Date().toISOString()};
assert.equal(verifyGatewayToken(issue(p)).userId,'ad-alice');assert.deepEqual(verifyGatewayToken(issue(p)).entitlements.desks,['egypt']);
assert.equal(verifyGatewayToken(issue({...p,isSuperAdmin:true})),null);
assert.equal(verifyGatewayToken(issue({...p,aud:'other'})),null);
assert.equal(verifyGatewayToken(issue({...p,issuedAtUtc:new Date(Date.now()-120000).toISOString()})),null);
assert.equal(verifyGatewayToken(issue(p)+'x'),null);
assert.equal(verifyGatewayToken(issue({...p,userId:'local-superadmin',role:'admin',isSuperAdmin:true})).isSuperAdmin,true);
console.log('Passed: gateway identity, exact desk scope, short expiry, audience, super-admin binding and tamper rejection.');
