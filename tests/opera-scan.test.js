'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../opera-scan-core');
const target={property:'AB123',name:'Synthetic Hotel',url:'https://example.oraclecloud.com/operacloud/OperaCloud'},now=Date.now(),day='2026-11-29';
const row={room:'0102',conf:'123456789',name:'Guest, Test',arrival:'2026-11-28',departure:day,balance:10};
const snapshot={kind:'departures',prop:target.property,date:day,businessDate:day,countKnown:true,total:1,filtered:false,rows:[row]};
const job={v:1,tag:'oscsynthetic123',hotel:'h1',target,at:now,scopes:C.KINDS,reports:['journal','reservations','changes','tax'],bills:true,billLimit:20};
test('only supported, current scan requests and private HTTPS hotel links',()=>{
 assert.equal(C.jobIssue(job,now),'');
 for(const change of [{journalCodes:['0']},{journalCodes:['000']},{journalCodes:['2090','2090']},{journalCodes:['abc']},{journalCodes:'2090'},{target:{...target,url:'https://evil.test/'}},{target:{...target,property:''}},{scopes:['billing']},{reports:['unknown']},{bills:'yes'},{billLimit:1000},{at:now-31*60000},{period:{from:day,to:'2026-11-01'}}])assert(C.jobIssue({...job,...change},now));
});
test('completeness includes hotel, business date, filters, identities and daily scope',()=>{
 assert.equal(C.coverage(snapshot,target),'');
 for(const change of [{prop:'ZZ999'},{date:'2026-11-28'},{businessDate:''},{filtered:true},{countKnown:false},{total:2},{rows:[{...row,conf:''}]},{rows:[{...row,departure:'2026-11-30'}]},{total:2,rows:[row,row]},{total:601}])assert(C.coverage({...snapshot,...change},target));
 assert.equal(C.coverage({...snapshot,total:0,rows:[]},target),'','verified zero is supported');
});
test('imports reject cross-hotel, stale, inconsistent or nonterminal evidence',()=>{
 const result={tag:job.tag,hotel:'h1',state:'done',target,finishedAt:now,screens:[{kind:'departures',state:'complete',snapshot}]},ctx={hotel:'h1',url:target.url,property:target.property};
 assert.equal(C.importIssue(result,ctx,now),'');
 assert(C.importIssue(result,{...ctx,hotel:'h2'},now));assert(C.importIssue(result,{...ctx,property:'ZZ999'},now));assert(C.importIssue(result,{...ctx,url:'https://other.oraclecloud.com/'},now));
 assert(C.importIssue({...result,state:'running'},ctx,now));assert(C.importIssue({...result,finishedAt:now-31*60000},ctx,now));
 assert(C.importIssue({...result,screens:[...result.screens,...result.screens]},ctx,now));
 assert(C.importIssue({...result,screens:[{kind:'departures',state:'complete',snapshot:{...snapshot,total:2}}]},ctx,now));
});
test('findings do not infer checkout from absence or empty profiles from missing list values',()=>{
 const source=[{kind:'departures',state:'complete',snapshot},{kind:'inhouse',state:'complete',snapshot:{...snapshot,kind:'inhouse',rows:[{...row,departure:'2026-12-01'}]}}];
 const board=[{...row,status:'due'},{conf:'987654321',name:'Another Guest',status:'due'}];
 const out=C.findings(source,board);assert(out.some(x=>x.type==='extension'));assert(out.some(x=>x.type==='balance'));
 assert(out.find(x=>x.type==='check').why.includes('does not confirm checkout'));assert(out.find(x=>x.type==='nationality').why.includes('does not prove'));
 assert.equal(C.findings(source,[{...board[0],conf:'111111111'}]).filter(x=>x.type==='extension').length,0,'shared room alone is not an extension');
});
test('cancelled workers clear only their own challenge and preserve completed financial evidence',async()=>{
 const {cleanup}=require('../scripts/opera-scan-cloud'),tag=job.tag,store={operaCloudWant:{tag:'im-other'},operaCloudCode:{tag:'im-other',code:'123456'},['operaScanRuns/'+tag+'/request']:job};
 const FB={get:async k=>store[k]??null,put:async(k,v)=>{store[k]=v;},del:async k=>{delete store[k];}};
 await cleanup(FB,tag);assert.equal(store.operaCloudCode.tag,'im-other');assert.equal(store.operaCloudWant.tag,'im-other');assert.equal(store['operaScanRuns/'+tag+'/result'].state,'cancelled');assert.equal(store['operaScanRuns/'+tag+'/request'],undefined);
 store['operaScanRuns/'+tag+'/result']={state:'done',reports:[{name:'evidence.txt'}]};await cleanup(FB,tag);assert.equal(store['operaScanRuns/'+tag+'/result'].state,'done');assert.equal(store['operaScanRuns/'+tag+'/result'].reports[0].name,'evidence.txt');
});
test('large report files are not resent with routine progress updates',async()=>{
 const {createResultPublisher}=require('../scripts/opera-scan-cloud'),calls=[],FB={put:async(p,v)=>calls.push({kind:'full',bytes:JSON.stringify(v).length}),patch:async(p,v)=>calls.push({kind:'progress',bytes:JSON.stringify(v).length})},publish=createResultPublisher(FB,'scan/result');
 const report={kind:'journal',state:'collected',bytes:1000000,rows:600,base64:'A'.repeat(1000000)},r={tag:job.tag,hotel:'h1',state:'running',stage:'reports',note:'Reading report 1',updatedAt:1,screens:[],reports:[report]};
 await publish(r);await publish({...r,updatedAt:2,note:'Reading report 2'});await publish({...r,updatedAt:3,note:'Reading report 2'});assert.equal(calls.length,2,'identical progress has no repeat write');assert.equal(calls[0].kind,'full');assert.equal(calls[1].kind,'progress');assert(calls[1].bytes<1000,'progress stays compact even with a 1 MB report');
 await publish({...r,state:'done',updatedAt:4});assert.equal(calls[2].kind,'full','final verified evidence is committed together');
});
test('both distinct activity exports are required to complete the changes report group',()=>{
 const tasks=C.reportTasks(['journal','changes','tax']);assert.deepEqual(tasks.map(t=>t.kind),['journal','changes-new','changes-update','tax']);
 const logs=[{kind:'changes-new',state:'collected',activity:'new'},{kind:'changes-update',state:'collected',activity:'update'}];
 assert.equal(C.reportGroupsComplete(['changes'],logs),1);
 assert.equal(C.reportGroupsComplete(['changes'],logs.slice(0,1)),0);
 assert.equal(C.reportGroupsComplete(['changes'],[{...logs[0]},{...logs[0],kind:'changes-update'}]),0,'a copied New log is not Update evidence');
 assert.equal(C.reportGroupsComplete(['changes'],[...logs,logs[0]]),0,'duplicate variants are not complete');
 assert.equal(C.reportGroupsComplete(['changes'],[{kind:'changes',state:'collected'}]),0,'legacy single log does not complete the pair');
});

test('separate scan sections keep report requests independent of daily lists and saved full-scan options',()=>{
 const settings={scopes:['arrivals'],reports:['tax'],bills:false};
 for(const [mode,reports]of [['journal',['journal']],['reservations',['reservations']],['changes',['changes']],['tax',['tax']],['audit',['journal','reservations','changes']]]){const plan=C.scanPlan(mode,settings);assert.deepEqual(plan.scopes,[]);assert.deepEqual(plan.reports,reports);assert.equal(plan.bills,false);assert.equal(C.jobIssue({...job,...plan},now),'');}
 assert.deepEqual(C.scanPlan('lists',settings).reports,[]);assert.deepEqual(C.scanPlan('balances',settings).scopes,['departures','inhouse']);assert.deepEqual(C.scanPlan('full',settings).reports,['tax']);assert.deepEqual(settings,{scopes:['arrivals'],reports:['tax'],bills:false});assert(C.jobIssue({...job,scopes:[],reports:[],bills:false},now));assert(C.jobIssue({...job,scopes:[],reports:['journal'],bills:true},now));assert.throws(()=>C.scanPlan('unknown',settings));assert.equal(C.jobIssue({...job,scopes:undefined,reportOnly:true,reports:['journal'],bills:false},now),'','Firebase omits an empty scopes array');assert(C.jobIssue({...job,scopes:undefined,reportOnly:false,reports:['journal'],bills:false},now));assert(C.jobIssue({...job,scopes:['departures'],reportOnly:true,reports:['journal'],bills:false},now));
});

test('large report strings are stored in bounded chunks and retain exact bytes and file metadata',async()=>{
 const {storedReport,createResultPublisher}=require('../scripts/opera-scan-cloud'),bytes=Buffer.alloc(9406650,65),file={kind:'tax',state:'collected',bytes:bytes.length,rows:25000,base64:bytes.toString('base64')},stored=storedReport(file);assert.equal(stored.base64,undefined);assert.equal(stored.encoding,'base64-chunks-v1');assert(stored.base64Chunks.every(s=>s.length<=512*1024));assert.deepEqual(Buffer.from(stored.base64Chunks.join(''),'base64'),bytes);assert.equal(stored.bytes,file.bytes);assert.equal(stored.rows,file.rows);const short={base64:'dGVzdA=='};assert.equal(storedReport(short),short);
 const calls=[],FB={put:async(p,v)=>{for(const f of v.reports)assert(!f.base64||f.base64.length<10*1024*1024,'Firebase single-string limit');calls.push(v);},patch:async()=>{}};await createResultPublisher(FB,'scan/result')({tag:job.tag,state:'done',reports:[file],screens:[]});assert.equal(calls.length,1);assert.equal(calls[0].reports[0].base64Chunks.join(''),file.base64);assert.equal(file.base64.length,12542200,'source bytes are not modified');
});

test('saved-result recovery requires the exact scan, hotel, valid Opera URL and completion',()=>{
 const active={tag:job.tag,target,at:now-1000},result={tag:job.tag,hotel:'h1',target,state:'done',finishedAt:now};assert.equal(C.savedResultIssue(result,active,'h1'),'');
 for(const patch of [{tag:'other'},{hotel:'h2'},{state:'running'},{target:{...target,property:'ZZ99'}},{target:{...target,url:'https://evil.test'}},{finishedAt:now-2000},{finishedAt:now+120000}])assert(C.savedResultIssue({...result,...patch},active,'h1'));
 assert(C.savedResultIssue({...result,target:{...target,url:''}},{...active,target:{...target,url:''}},'h1'));
});
test('saved-result inspection reads only safe metadata and never downloads guest rows or report content',async()=>{
 const {inspectSaved}=require('../scripts/opera-scan-inspect'),paths=[],base='operaScanRuns/'+job.tag+'/result',data={[base+'/tag']:job.tag,[base+'/hotel']:'h1',[base+'/state']:'done',[base+'/reports/0/kind']:'journal',[base+'/reports/0/bytes']:1000000};const summary=await inspectSaved({get:async path=>{paths.push(path);return data[path]??null;}},job.tag,'h1');assert(summary.tagMatches);assert(summary.hotelMatches);assert.equal(summary.reports[0].bytes,1000000);assert(!paths.some(p=>/base64|rows|screens|bills|\/request(?:\/|$)|Code/.test(p)));assert(!paths.includes(base));
});
