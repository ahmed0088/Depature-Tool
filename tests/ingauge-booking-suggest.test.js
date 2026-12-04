'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../ingauge-audit-core'),R=require('../ingauge-reconciliation'),T=require('../monthly-tally');
const binding=C.binding({portalUrl:'https://app.fpg-ingauge.com/',tenantId:'1',propertyId:'2',departmentId:'3',property:'Example Hotel',department:'Front Desk'}),period={from:'2026-11-01',to:'2026-11-17'};
const post=(extra={})=>({TRX_NO:'901',TRX_CODE:'1061',BUSINESS_DATE:'2026-11-17',CASHIER_DEBIT:'122.45',CASHIER_CREDIT:'0',CURRENCY1:'AED',ROOM:'0603',GUEST_FULL_NAME:'EXAMPLE, GUEST, Mr.',REFERENCE:'Early Check-In Upsell * Alice',CASHIER_NAME:'Bob Poster',USER_NAME:'BOB',...extra});
const reservation=(extra={})=>({CONFIRMATION_NO:'12345678',FULL_NAME:'Guest Example',ROOM_NO:'603',TRUNC_BEGIN:'2026-11-10',TRUNC_END:'2026-11-15',SHORT_RESV_STATUS:'CKOT',...extra});
const record=(extra={})=>C.record({id:100,confirmationNumber:'12345678',tenantLocationId:2,locationGroupId:3,locationGroupProductId:4,userId:6,pname:'Early Check In',userName:'Bob Poster',auditStatus:'PENDING',upsellCharge:122.45,totalUpsellAmount:122.45,roomNights:1,arrivalDate:'2026-11-10',departureDate:'2026-11-15',businessDate:'2026-11-17',roomNumber:'603',memo:'',updatedOn:1,...extra});
const snapshot=(records=[])=>({schema:1,id:'igbookingchoice123',hotelId:'example',binding,complete:true,fetchedAt:Date.now(),pagination:{verified:true,total:records.length,read:records.length},...period,records,settings:{currency:'AED',industryId:1,metricType:'DAILY',validation:'BUSINESS_DATE',maxChargeCents:100000},permissions:{canAdd:true,canEdit:true,canApprove:true,canDeny:true,canDelete:true,canReassign:true},products:[{id:'4',name:'Early Check In',code:'1061',recurring:false,activeStatus:'NORMAL'},{id:'7',name:'Breakfast',code:'2090',recurring:true,activeStatus:'NORMAL'}],contributors:[{id:'5',name:'Alice Seller',activeStatus:'NORMAL'},{id:'6',name:'Bob Poster',activeStatus:'NORMAL'}]});
const data=(extra={})=>({snapshot:snapshot(),period,journal:[post()],reservations:[reservation()],...extra});
test('bulk suggestions: covering stay is ready, far stay is a pick, partial name needs the room, unknown guest is listed',()=>{
 const covering=data({reservations:[reservation({ROOM_NO:'999',TRUNC_END:'2026-11-18'})]}),s1=R.suggestBookings(covering);
 assert.equal(s1.auto.length,1);assert.equal(s1.auto[0].conf,'12345678');assert.match(s1.auto[0].note,/room move/);assert.equal(s1.pick.length+s1.none.length,0);
 const far=R.suggestBookings(data()),p=far.pick[0];assert.equal(far.auto.length,0);assert.equal(p.options[0].dist,2);assert.match(p.reason,/No stay of this guest covers/);
 const part=data({reservations:[reservation({FULL_NAME:'Guest Example Junior',TRUNC_END:'2026-11-18'})]});assert.equal(R.suggestBookings(part).auto.length,1);
 const partBadRoom=data({reservations:[reservation({FULL_NAME:'Guest Example Junior',ROOM_NO:'999',TRUNC_END:'2026-11-18'})]});assert.equal(R.suggestBookings(partBadRoom).pick.length,1);
 const none=R.suggestBookings(data({reservations:[reservation({FULL_NAME:'Someone Else',ROOM_NO:'12',TRUNC_END:'2026-11-18'})]}));assert.equal(none.none.length,1);
 const roomOnly=R.suggestBookings(data({reservations:[reservation({FULL_NAME:'Someone Else',TRUNC_END:'2026-11-18'})]}));assert.equal(roomOnly.pick.length,1);assert.equal(roomOnly.pick[0].options[0].how,'room only');
});
test('a partial-name suggestion saves through the normal reviewed booking proof, never strict-name rejected, and strict flow stays strict',()=>{
 const input=data({reservations:[reservation({FULL_NAME:'Guest Example Junior',TRUNC_END:'2026-11-18'})]}),item=R.analyse(input).cases[0];
 assert.throws(()=>R.bookingDetails(input,item.key,'12345678'),/different guest/);
 const d=R.bookingDetails(input,item.key,'12345678',true),r=R.resolveBooking(input,item.key,{confirmation:'12345678',bookingVerified:true,loose:true,sourceSignature:d.sourceSignature});
 assert.equal(r.proof.confirmation,'12345678');assert.equal(r.proof.arrival,'2026-11-10');assert.equal(r.proof.day,'2026-11-17');
});
test('bulk proofs: one analysis builds the same proofs fast for many rows',async()=>{
 const rows=[],res=[];for(let i=0;i<300;i++){rows.push(post({TRX_NO:String(1000+i),GUEST_FULL_NAME:'Guest'+String.fromCharCode(65+i%26)+i+', X'}));res.push(reservation({CONFIRMATION_NO:String(5000+i),FULL_NAME:'X Guest'+String.fromCharCode(65+i%26)+i,ROOM_NO:'603',TRUNC_END:'2026-11-18'}));}
 const input=data({journal:rows,reservations:res}),t=Date.now(),sg=R.suggestBookings(input);assert.equal(sg.auto.length,0);
 const picks=R.analyse(input).cases.filter(c=>c.canChooseBooking).map(c=>({caseKey:c.key,confirmation:String(5000+Number(c.posts[0].id)-1000)}));
 assert(picks.length>100,'cases '+picks.length);const out=await R.bulkProofs(input,picks);assert.equal(out.failed.length,0);assert.equal(out.proofs.length,picks.length);assert(Date.now()-t<5000);
});
