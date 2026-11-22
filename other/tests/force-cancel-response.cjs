const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
const {cancelActionResults:parse,cancelActionOutcome:outcome,cancelOrderSummary:summary}=load('frontend/client/src/lib/forceCancelResponse.ts');
const {forceCancelPayload:payload}=load('frontend/client/src/lib/forceCancel.ts');
const ids=[10365297,10365294,10365291];
const response=ids.map(orderID=>({orderID,actionsResults:{3:{failureReason:0,notificationMessage:null}}}));
const result=parse(JSON.stringify(response),payload(ids,'market'));assert.equal(result.warnings.length,0);assert(result.rows.every(row=>outcome(row)==='succeeded'));assert.equal(summary(result.rows).succeeded,3);
for(const [code,message,expected] of [[0,null,'succeeded'],[0,'Cancellation failed (informational text)','succeeded'],[3,'OrderStatus is cancelled','failed'],[7,'Successfully processed request; order rejected','failed'],[-1,null,'failed'],['0',null,'succeeded'],['2','Completed','failed'],[null,'Success','unknown'],[undefined,'Completed','unknown'],[false,'Success','unknown'],[{},'Success','unknown'],['not-a-code','Cancelled','unknown']]){
 const rows=parse(JSON.stringify([{orderID:ids[0],actionsResults:{3:{failureReason:code,notificationMessage:message}}}]),payload([ids[0]],'market')).rows;
 assert.equal(outcome(rows[0]),expected,JSON.stringify({code,message}));if(message!==null)assert.equal(rows[0].notificationMessage,message);
}
const both=parse(JSON.stringify([{orderID:ids[0],actionsResults:{3:{failureReason:0,notificationMessage:null},4:{failureReason:4,notificationMessage:'Client cancellation rejected'}}}]),payload([ids[0]],'both'));
assert.equal(summary(both.rows).failed,1);assert.equal(both.rows[1].notificationMessage,'Client cancellation rejected');
assert.equal(summary(parse(JSON.stringify(response),payload(ids,'both')).rows).unknown,3,'missing client-action results never imply complete success');
assert.equal(outcome(parse(JSON.stringify([response[0],response[0]]),payload([ids[0]],'market')).rows[0]),'unknown');
assert.equal(summary(parse('invalid JSON',payload(ids,'market')).rows).unknown,3);
console.log('Passed: supplied three-order response, zero-code success, nonzero rejection, message preservation, authoritative codes, mixed actions and incomplete/ambiguous response handling.');
