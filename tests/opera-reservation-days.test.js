'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),Core=require('../opera-scan-core');
test('reservation read can start earlier than the audit period',()=>{
 assert.deepEqual(Core.activityPeriod({from:'2026-11-01',to:'2026-11-30'},30),{from:'2026-10-02',to:'2026-11-30'});
 assert(/group==='reservations'\?Core\.activityPeriod\(period,job\.reservationDays/.test(fs.readFileSync(__dirname+'/../scripts/opera-scan-cloud.js','utf8')));
 assert(/reservationDays:60/.test(fs.readFileSync(__dirname+'/../opera-audit-bridge.js','utf8')));
});
