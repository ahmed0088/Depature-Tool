'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../ingauge-audit-core'),R=require('../ingauge-reconciliation');

const period={from:'2026-11-01',to:'2026-11-22'};
const binding=C.binding({portalUrl:'https://app.fpg-ingauge.com/',tenantId:'14',propertyId:'2',departmentId:'3',property:'Example Hotel',department:'Front Desk'});
const rec=(id,conf,room,amount,day,memo='',status='APPROVED')=>C.record({id,confirmationNumber:conf,tenantLocationId:2,locationGroupId:3,locationGroupProductId:7,userId:5,pname:'Breakfast Package',userName:'Alice Seller',auditStatus:status,upsellCharge:amount,totalUpsellAmount:amount,roomNights:1,arrivalDate:'2026-11-17',departureDate:'2026-11-20',businessDate:day,roomNumber:room,memo,updatedOn:1});
const post=(id,day,room,cents)=>({t:id,d:day,m:room,c:cents,f:'',g:'GUEST'});
const comparison={lines:[
 {key:'2090|BBWIN',code:'2090',pkg:'BBWIN',family:'BB',rows:[post('901','2026-11-18','0777',3265),post('902','2026-11-19','0888',3265),post('903','2026-11-20','0999',4000),post('904','2026-11-18','0777',3265),post('905','2026-11-21','0777',3265)]},
 {key:'2090|MANUAL',code:'2090',pkg:'',family:'BB',manual:true,rows:[post('910','2026-11-19','0888',3265)]},
 {key:'1010|USS70',code:'1010',pkg:'USS70',family:'ROOM',rows:[post('920','2026-11-18','0501',6286)]}
]};
const snapRecords=[
 rec('501','111','0777',32.65,'2026-11-18'),                       // unique fit -> but posting 904 is identical same day/room -> ambiguous (two identical postings)
 rec('502','222','0888',32.65,'2026-11-19'),                       // fits 902 but MANUAL line has 910 identical -> ambiguous
 rec('503','333','0001',40.00,'2026-11-20','Opera journal 903'),   // memo link -> exact
 rec('504','444','0002',72.65,'2026-11-20','Opera journal 903 · Opera journal 910'), // links inside+outside -> ambiguous
 rec('505','555','0003',32.65,'2026-11-21','','DENIED'),           // already denied -> skipped
 rec('506','666','0777',32.65,'2026-11-21'),                       // bookingLink on 905 -> exact
 rec('507','777','0101',6286/100,'2026-11-18'),                    // ROOM family record, not in this line family -> skipped
];
const snapshot={records:snapRecords};
const links={'905':{schema:1,verified:true,transaction:'905',confirmation:'666'}};

test('package denial matcher separates exact, ambiguous and out-of-scope records',()=>{
 const out=R.packageDenyMatches({snapshot,period,bookingLinks:links},comparison,'2090|BBWIN');
 assert.equal(out.line.pkg,'BBWIN');
 const exactIds=out.exact.map(m=>m.id).sort(),ambIds=out.ambiguous.map(m=>m.id).sort();
 assert.deepEqual(exactIds,['503','506']);
 assert.deepEqual(ambIds,['501','502','504']);
 assert.equal(out.exact.find(m=>m.id==='503').via,'Opera journal link');
 assert.equal(out.exact.find(m=>m.id==='506').via,'saved booking confirmation');
 assert.match(out.ambiguous.find(m=>m.id==='501').why,/identical postings/);
 assert.match(out.ambiguous.find(m=>m.id==='502').why,/another line/);
 assert.match(out.ambiguous.find(m=>m.id==='504').why,/inside and outside/);
 assert(!out.exact.concat(out.ambiguous).some(m=>m.id==='505'||m.id==='507'),'denied and other-family records are never matched');
});

test('package denial matcher reads DD-MMM-YY journal dates and flags one-entry-many-postings',()=>{
 const cmp={lines:[{key:'2090|BBWIN',code:'2090',pkg:'BBWIN',family:'BB',rows:[post('930','03-DEC-26','0717',3265),post('931','04-DEC-26','0717',3265)]}]};
 const oneNight=R.packageDenyMatches({snapshot:{records:[rec('600','888','0717',32.65,'2026-12-03')]},period:{from:'2026-12-01',to:'2026-12-31'},bookingLinks:{}},cmp,'2090|BBWIN');
 assert.equal(oneNight.exact.length,1,'unique same-room fit counts as exact');
 const stay=R.packageDenyMatches({snapshot:{records:[rec('601','888','0717',65.30,'2026-12-04')]},period:{from:'2026-12-01',to:'2026-12-31'},bookingLinks:{}},cmp,'2090|BBWIN');
 assert.equal(stay.exact.length,0);
 assert.equal(stay.ambiguous.length,1);
 assert.match(stay.ambiguous[0].why,/several postings/);
});

test('two records claiming one posting both become ambiguous',()=>{
 const cmp={lines:[{key:'2090|BBWIN',code:'2090',pkg:'BBWIN',family:'BB',rows:[post('940','2026-11-18','0101',3265)]}]};
 const out=R.packageDenyMatches({snapshot:{records:[rec('700','901','',32.65,'2026-11-18'),rec('701','902','',32.65,'2026-11-18')]},period,bookingLinks:{}},cmp,'2090|BBWIN');
 assert.equal(out.exact.length,0);
 assert.equal(out.ambiguous.length,2);
 assert.match(out.ambiguous[0].why,/another entry matches/);
});

test('matched exact records build valid reviewed deny operations',()=>{
 const full={schema:1,id:'igpkg',hotelId:'example',binding,from:period.from,to:period.to,fetchedAt:Date.now(),complete:true,pagination:{verified:true,total:snapRecords.length,read:snapRecords.length},settings:{currency:'AED',industryId:1,metricType:'DAILY',validation:'BUSINESS_DATE'},permissions:{canAdd:true,canEdit:true,canApprove:true,canDeny:true,canDelete:true},products:[{id:'7',name:'Breakfast',code:'2090',recurring:false,activeStatus:'NORMAL'}],contributors:[{id:'5',name:'Alice Seller',activeStatus:'NORMAL'}],records:snapRecords};
 const out=R.packageDenyMatches({snapshot:full,period,bookingLinks:links},comparison,'2090|BBWIN');
 const ops=out.exact.map(m=>{
  const op=R.proposal({kind:'ingauge-only',canReview:true,coverageVerified:true,key:'pkgdeny-'+m.id,posts:[],records:[{id:m.id}],reason:'',how:'',family:'BB'},full,period,{recordId:m.id},[]);
  op.reason='Rate-included package BBWIN, posted automatically with the booking - not a sold upsell.';
  op.reconciliation.reviewed=true;
  return op;
 });
 assert.equal(ops.length,2);
 for(const op of ops){assert.equal(op.action,'deny');assert.equal(op.statusAfter,'DENIED');assert.equal(op.reconciliation.role,'unsupported');assert.equal(op.reconciliation.kind,'ingauge-only');}
 C.validatePlan({schema:2,mode:'apply',hotelId:'example',binding,snapshotId:full.id,scope:'all',period,operations:ops},full);
});
