'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../opera-package-evidence'),C=require('../opera-scan-core');
const headers=['Code','Description','Actions','Calculation Rule','Rhythm','Price','Allowance','In Rate','Item'];
const tables=[{headers,rows:[{cells:['BBWIN','Breakfast Package Winter','Add','Per Adult','Post Every Night','24.48 AED','','In Rate','Item'],flags:{inrate:false,item:false}},['LUNCH','Lunch Package','Add','Per Person','Post Every Night','61.22 AED','','In Rate','Item'],['OLD','Do not use breakfast','Add','Per Adult','Post Every Night','24.48 AED','','','']]}];
const body='Available Packages\nBBWIN\nBreakfast Package Winter\nLUNCH\nLunch Package\nSelected Packages\nBBWINBreakfast Package Wi\nFLMRB1\nPrice\n24.48 AED\nCalculated Quantity\n1';
test('available definitions are not sales and unlabelled flags or quantities are never invented',()=>{
 const p=P.analyse({text:body,tables,expectedCount:1});assert.equal(p.state,'read');assert.equal(p.items.length,1);assert.equal(p.items[0].code,'BBWIN');assert.deepEqual(p.items[0].unitPrice,{currency:'AED',cents:2448});assert.equal(p.items[0].calculatedQuantity,1);assert.equal(p.items[0].quantity,null);assert.equal(p.catalogue.items.length,3);assert.equal(p.catalogue.items[0].inRate,false);assert.equal(p.catalogue.items[1].inRate,null);assert.equal(p.catalogue.items[2].retiredHint,true);assert.equal(p.revenue,undefined);
 assert.equal(P.analyse({text:body.replace('Calculated Quantity\n1','Calculated Quantity\n0'),tables,expectedCount:1}).items[0].calculatedQuantity,0);
});
test('missing sections, conflicting catalogue definitions and uncertain package counts remain partial',()=>{
 for(const value of [{text:'Available Packages\nBBWIN',tables,expectedCount:1},{text:body,tables,expectedCount:2},{text:body,tables,expectedCount:null},{text:body,tables:[...tables,{headers,rows:[['BBWIN','Different package','Add','Per Room','Once','90.00 AED','','','']]}],expectedCount:1}])assert.equal(P.analyse(value).state,'partial');
 assert.equal(P.analyse({text:'Selected Packages\nNo data to display',tables,expectedCount:0}).state,'read');assert.equal(P.price('24.48'),null);assert.equal(P.price('24.485 AED'),null);
});
const period={from:'2026-12-01',to:'2026-12-03'},history=C.activityPeriod(period,90);
const report=(kind)=>({kind,state:'collected',bytes:50,period:kind.startsWith('changes')?history:period,...(kind==='journal'?{amountBasis:'NET',codes:['2090']}:{activity:kind.slice(8)})});
const result={target:{property:'AB123'},businessDate:'2026-12-03',state:'partial',reports:['journal','reservations','changes-new','changes-update'].map(report)};
test('lookback expands seller history only, while readiness requires four verified sources and kept codes',()=>{
 assert.deepEqual(history,{from:'2026-09-02',to:'2026-12-03'});assert.deepEqual(period,{from:'2026-12-01',to:'2026-12-03'});assert.throws(()=>C.activityPeriod(period,366));assert.equal(C.auditReadiness(result,{requiredCodes:['2090']}).ready,true);
 for(const r of [{...result,state:'running'},{...result,reports:result.reports.slice(0,3)},{...result,reports:result.reports.map(f=>f.kind==='journal'?{...f,codes:undefined}:f)},{...result,reports:result.reports.map(f=>f.kind==='journal'?{...f,amountBasis:'GROSS'}:f)},{...result,reports:result.reports.map(f=>f.kind==='changes-new'?{...f,period:{from:'2026-12-02',to:period.to}}:f)}])assert.equal(C.auditReadiness(r).ready,false);
 assert.equal(C.auditReadiness(result,{requiredCodes:['1010','2090']}).ready,false);assert.equal(C.auditReadiness({...result,reports:result.reports.map(f=>f.kind==='journal'?{...f,codes:undefined,codeScope:'all'}:f)},{requiredCodes:['1010']}).ready,true);
});
test('journal readiness matches the explicitly selected amount basis without accepting a different or unknown basis',()=>{
 const gross={...result,reports:result.reports.map(f=>f.kind==='journal'?{...f,amountBasis:'GROSS'}:f)};
 assert.equal(C.auditReadiness(gross,{requiredCodes:['2090'],amountBasis:'GROSS'}).ready,true);
 assert.equal(C.auditReadiness(gross).ready,false,'legacy callers require verified net');
 assert.equal(C.auditReadiness(result,{amountBasis:'GROSS'}).ready,false,'net does not satisfy gross');
 for(const amountBasis of ['UNKNOWN','gross',null,''])assert.equal(C.auditReadiness(gross,{amountBasis}).ready,false);
 const missing={...gross,reports:gross.reports.map(f=>f.kind==='journal'?{...f,amountBasis:undefined}:f)};assert.equal(C.auditReadiness(missing,{amountBasis:'GROSS'}).ready,false);
 const base={v:1,tag:'oscsynthetic123',hotel:'h1',at:Date.now(),target:{property:'AB123',url:'https://example.oraclecloud.com/operacloud/OperaCloud'},...C.scanPlan('journal')};
 for(const journalAmountBasis of ['NET','GROSS'])assert.equal(C.jobIssue({...base,journalAmountBasis}),'');
 assert.equal(C.jobIssue(base),'','older requests retain the NET default');for(const journalAmountBasis of [null,'gross','UNKNOWN'])assert(C.jobIssue({...base,journalAmountBasis}));
});
test('learning preserves earlier verified capabilities after a later unsupported attempt, and never crosses properties',()=>{
 const first=C.mergeKnowledge(null,{...result,screens:[],reports:[report('journal')],packages:[{state:'read',catalogue:P.catalogue(tables)}]}, {},100);
 const next=C.mergeKnowledge(first,{...result,reports:[{kind:'journal',state:'unavailable',reason:'Layout changed'}]}, {},200);
 assert.equal(next.reports.journal.verifiedAt,100);assert.equal(next.reports.journal.latestState,'unavailable');assert.equal(next.packageCatalogue.length,3);assert.equal(C.mergeKnowledge(first,{...result,target:{property:'ZZ999'},reports:[]}).packageCatalogue.length,0);
});
test('optional reservation package inspection is bounded and requires the in-house list',()=>{
 const base={v:1,tag:'oscsynthetic123',hotel:'h1',at:Date.now(),target:{property:'AB123',url:'https://example.oraclecloud.com/operacloud/OperaCloud'},...C.scanPlan('packages'),packageLimit:5,historyDays:90};assert.equal(C.jobIssue(base),'');for(const patch of [{packageLimit:21},{packageLimit:0},{historyDays:366},{historyDays:1.5},{scopes:['arrivals']}])assert(C.jobIssue({...base,...patch}));
});

test('report collection uses an independent verified header even when every guest list is partial',()=>{
 const screens=[{kind:'inhouse',state:'partial',reason:'A reservation is missing its name'}],header={property:'AB123',propertyName:'Adagio Example',businessDate:'2026-12-03'};
 const ready=C.reportHeaderContext(screens,header,{property:'AB123'});assert.equal(ready.businessDate,'2026-12-03');assert.equal(ready.propertyName,'Adagio Example');assert.equal(ready.screens[0].state,'partial','partial lists do not become importable');
 assert.equal(C.reportHeaderContext(screens,{...header,property:'ZZ999'},{property:'AB123'}).businessDate,'');assert.equal(C.reportHeaderContext(screens,{...header,businessDate:''},{property:'AB123'}).businessDate,'');
 const old={kind:'inhouse',state:'complete',snapshot:{businessDate:'2026-12-02'}};assert.equal(C.reportHeaderContext([old],header,{property:'AB123'}).screens[0].state,'partial','a rollover cannot publish old daily lists');
});
