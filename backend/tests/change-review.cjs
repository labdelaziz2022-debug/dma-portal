const assert=require('node:assert/strict'),fs=require('node:fs');
const client=fs.readFileSync('frontend/client/src/api/client.ts','utf8');assert(!client.includes('confirmChange'));assert(!client.includes('describeChange'));assert(!client.includes('window.confirm'));assert(client.includes('requestSignal('));assert(client.includes('getStoredToken()'));assert(client.includes('body: payload'));
const schedule=fs.readFileSync('frontend/client/src/components/MarketSchedulePanel.tsx','utf8');assert(!schedule.includes('window.confirm'));
assert(!fs.existsSync('frontend/client/src/lib/changeReview.ts'));
console.log('Passed: portal confirmation popups removed; request serialization, authentication and abort/deadline handling retained.');
