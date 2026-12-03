'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{cloudOutcome,cloudSummary}=require('../immig-fixer-core');
const guest=(room,result)=>({room,field:'guest',result});
test('three profile errors and two filled rooms cannot report a successful save run',()=>{
 const result=cloudOutcome([guest('203','FAILED Illegal invocation'),guest('303','FAILED Illegal invocation'),guest('516','FAILED Illegal invocation'),guest('304','DONE 1000 ms'),guest('326','DONE 1000 ms')],5,true);
 assert.equal(result.state,'failed');assert.equal(result.saved,false);assert.equal(result.summary.bad.length,3);assert.equal(result.summary.none.length,2);assert.equal(result.summary.saved.length,0);assert.match(result.error,/3 guest profile/);
});
test('only explicit save evidence counts and interrupted navigation cannot count as already filled',()=>{
 const result=cloudOutcome([guest('101','SAVED 1 field(s)'),{room:'102',field:'nav',result:'profile opened'}],2,true);
 assert.equal(result.state,'failed');assert.equal(result.saved,true);assert.deepEqual(result.summary.saved,['101']);assert.deepEqual(result.summary.none,[]);assert.match(result.summary.bad[0][1],/No final guest result/);
 assert.equal(cloudOutcome([guest('101','SAVED 1 field(s)')],2,true).state,'failed');assert.equal(cloudOutcome([],0,true).state,'failed');
});
test('confirmed complete and preview results remain distinct from failed or skipped guests',()=>{
 const lines=[guest('101','SAVED 1 field(s)'),guest('102','DONE 10 ms')];assert.equal(cloudOutcome(lines,2,true).state,'done');assert.equal(cloudOutcome([guest('101','DONE 10 ms'),guest('101','DONE 10 ms')],2,true,2).state,'done','two guests in one room are not an interrupted run');
 const preview=cloudOutcome([guest('101','DONE (dry run) 10 ms')],1,false);assert.equal(preview.saved,false);assert.match(preview.note,/previewed/);
 assert.equal(cloudSummary([guest('101','SKIPPED not in list')],true).bad.length,1);
});

test('shared-room guests stay distinct and a verified partial save is visible alongside remaining problems',()=>{
 const lines=[{...guest('101','PARTIAL Gender not editable'),guestKey:'guest-a'},{...guest('101','SAVED 1 field(s)'),guestKey:'guest-a'},{...guest('101','FAILED guest name was not found'),guestKey:'guest-b'},{...guest('101','DONE already complete'),guestKey:'guest-c'},{room:'101',guestKey:'guest-b',field:'save',result:'pressing Save'},{...guest('101','SAVE FAILED saved but could not confirm'),guestKey:'guest-b'}];
 const result=cloudOutcome(lines,3,true,3);assert.equal(result.summary.total,3);assert.deepEqual(result.summary.saved,['101 · guest 1']);assert.equal(result.summary.bad.length,2);assert.deepEqual(result.summary.none,['101 · guest 3']);assert.equal(result.saved,true);assert.equal(result.saveAttempts,1);assert.equal(result.unverifiedSaves,1);assert.equal(result.state,'failed');
});

test('no Save sent is distinct from an uncertain transmitted Save and legacy missing evidence',()=>{
 const {saveCounts}=require('../immig-fixer-core');let c=saveCounts([guest('109','SAVE FAILED The profile identity changed before Save; no Save was sent.')]);assert.equal(c.saveAttempts,0);assert.equal(c.unverifiedSaves,0);assert.equal(c.notSentSaves,1);c=saveCounts([{room:'109',field:'save',result:'pressing Save'},guest('109','SAVE FAILED values not confirmed')]);assert.equal(c.saveAttempts,1);assert.equal(c.unverifiedSaves,1);assert.equal(c.notSentSaves,0);c=saveCounts([guest('109','SAVE FAILED values not confirmed')]);assert.equal(c.unknownSaveOutcomes,1);assert.equal(c.notSentSaves,0);
});

test('a transmitted Save without a final guest result remains uncertain',()=>{const {saveCounts}=require('../immig-fixer-core');assert.deepEqual(saveCounts([{room:'109',field:'save',result:'pressing Save'}]),{saveAttempts:1,unverifiedSaves:1,notSentSaves:0,unknownSaveOutcomes:0});});
