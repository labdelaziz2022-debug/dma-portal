const assert=require('node:assert/strict');
const load=require('./helpers/load-ts.cjs');

const {DEFAULT_NOTIFY_PREFS,inQuietHours}=load('frontend/client/src/lib/alerts.ts');
assert.equal(inQuietHours(DEFAULT_NOTIFY_PREFS,new Date('2026-11-04T21:30:00Z')),true,'23:30 Cairo is inside quiet hours');
assert.equal(inQuietHours(DEFAULT_NOTIFY_PREFS,new Date('2026-11-04T10:00:00Z')),false,'12:00 Cairo is outside quiet hours');
assert.equal(inQuietHours({...DEFAULT_NOTIFY_PREFS,quietFrom:'09:00',quietTo:'17:00'},new Date('2026-11-04T10:00:00Z')),true,'same-day windows are supported');
assert.equal(inQuietHours({...DEFAULT_NOTIFY_PREFS,quietFrom:'09:00',quietTo:'09:00'},new Date('2026-11-04T10:00:00Z')),false,'equal times disable quiet hours');

console.log('Portal experience: Cairo quiet hours and same-day/overnight notification windows passed.');
