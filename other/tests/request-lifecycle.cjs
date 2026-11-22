const assert=require('node:assert/strict'),load=require('./helpers/load-ts.cjs');
(async()=>{
 const {requestSignal}=load('frontend/client/src/lib/requestSignal.ts');
 const external=new AbortController(),request=requestSignal(1000,external.signal);external.abort(new Error('cancelled'));assert.ok(request.signal.aborted);assert.equal(request.signal.reason,external.signal.reason);request.dispose();
 const already=requestSignal(1000,external.signal);assert.ok(already.signal.aborted);already.dispose();
 const timeout=requestSignal(5);await new Promise(resolve=>setTimeout(resolve,15));assert.equal(timeout.signal.reason.name,'TimeoutError');timeout.dispose();
 const disposed=requestSignal(5);disposed.dispose();await new Promise(resolve=>setTimeout(resolve,15));assert.equal(disposed.signal.aborted,false);
 console.log('Passed: external cancellation, already-aborted requests, timeout and deadline cleanup.');
})().catch(error=>{console.error(error);process.exitCode=1});
