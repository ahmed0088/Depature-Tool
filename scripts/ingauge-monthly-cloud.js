'use strict';
// One explicitly authorised monthly audit, continued on the cloud computer.
// Guest/source data and financial outcomes remain in the hotel's private database.
const crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const C=require('../ingauge-audit-core'),Scan=require('../opera-scan-core'),M=require('../manual-upsells'),T=require('../monthly-tally'),Pins=require('../ingauge-seller-pins');
const {execute,sellerPinGuard,refreshAfterApply,invalidateOverviewReads,targetKey}=require('./ingauge-audit-cloud');
const {connectDb,privateError}=require('./manual-sales-cloud');
const sha=v=>crypto.createHash('sha256').update(v).digest('hex');
const validId=v=>/^[a-z][a-z0-9-]{5,79}$/.test(String(v||''));
const list=v=>Array.isArray(v)?v:Object.values(v||{});
const terminal=new Set(['done','attention','cancelled','error','failed']);
const identity=b=>C.stable(Pins.identity(b));
function authorizationIssue(a,{id,hotel,sourceTag,key,now=Date.now()}={}){
  if(!a||a.schema!==1||a.id!==id||!validId(id)||a.policy!=='verified-monthly-v1'||a.hotel!==hotel||!a.uid||typeof a.uid!=='string')return 'This automatic audit has no valid authorisation for the selected hotel.';
  if(!['collecting','queued','ready'].includes(a.stage))return 'This automatic audit was already started or finished. Start a fresh audit instead of replaying it.';
  if(!Number.isFinite(a.authorizedAt)||now-a.authorizedAt>86400000||a.authorizedAt>now+60000)return 'This automatic audit authorisation expired. Start a fresh audit.';
  if(a.stopRequested)return 'The automatic audit was stopped before any further change.';
  if(!C.day(a.period?.from)||!C.day(a.period?.to)||a.period.from>a.period.to||a.period.from.slice(0,7)!==a.period.to.slice(0,7))return 'Choose one valid monthly posting period.';
  if(!/^osc[a-z0-9]{8,60}$/.test(sourceTag||'')||a.sourceTag!==sourceTag)return 'The selected report result does not match this automatic audit.';
  try{if(key!==targetKey(a.binding,hotel))return 'The automatic audit does not hold this hotel’s property queue.';}catch(_){return 'The selected IN-Gauge binding is invalid.';}
  const mapped=Object.keys(C.journalMapping(a.settings||{})).filter(c=>C.journalMapping(a.settings||{})[c]!=='exclude');
  if(C.stable(mapped.slice().sort())!==C.stable((a.codes||[]).slice().sort()))return 'The authorisation’s package mapping and included Opera codes disagree.';
  if(!Array.isArray(a.codes)||!a.codes.length||a.codes.length>50||a.codes.some(c=>typeof c!=='string'||!/^\d{1,10}$/.test(c)||Number(c)===0)||new Set(a.codes).size!==a.codes.length)return 'The included Opera codes were not verified.';
  if(a.settings?.journalAmountBasis!==undefined&&!['NET','GROSS'].includes(a.settings.journalAmountBasis))return 'The authorised report amount basis is invalid.';
  if(!['all','manual','automatic'].includes(a.scope||a.settings?.scope||'all'))return 'The selected sale types are invalid.';
  return '';
}
function sourceIssue(a,r,now=Date.now()){
  const target=a.target||a.sourceTarget;
  if(!target?.property||!target.url||!r||r.tag!==a.sourceTag||r.hotel!==a.hotel)return 'The collected report result belongs to another automatic audit.';
  if(Scan.savedResultIssue(r,{tag:a.sourceTag,target,at:a.authorizedAt},a.hotel))return 'The collected result does not match this authorised Opera connection and completion time.';
  if(now-r.finishedAt>2*3600000)return 'The collected reports are too old for this automatic audit.';
  const ready=Scan.auditReadiness({...r,reports:list(r.reports)},{requiredCodes:a.codes,amountBasis:a.settings?.journalAmountBasis||'NET'});
  if(!ready.ready)return ready.checks.filter(c=>!c.ok).map(c=>c.why).join(' ');
  if(C.stable(ready.period)!==C.stable(a.period))return 'The collected journal has different posting dates.';
  return '';
}
function reportBytes(file){
  const encoded=typeof file?.base64==='string'?file.base64:file?.encoding==='base64-chunks-v1'?list(file.base64Chunks).join(''):'';
  if(!encoded||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)||encoded.length%4)throw Error('A required collected report has no readable file bytes.');
  const data=Buffer.from(encoded,'base64');
  if(data.length!==file.bytes||data.length>16*1024*1024)throw Error('The collected report bytes do not match the verified file size.');
  return data;
}
async function activityEvents(files){
  const pdfjs=require('pdfjs-dist/legacy/build/pdf.js'),noop=()=>{},element=()=>({style:{},classList:{add:noop,remove:noop,toggle:noop},addEventListener:noop,appendChild:noop,querySelector:()=>null,querySelectorAll:()=>[]});
  const sandbox={console:{log:noop,warn:noop,error:noop},Date,JSON,Math,Map,Set,setTimeout:()=>0,clearTimeout:noop,setInterval:()=>0,localStorage:{getItem:()=>null,setItem:noop,removeItem:noop},document:{getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],addEventListener:noop,createElement:element,body:element(),readyState:'complete'},addEventListener:noop,navigator:{onLine:true}};
  sandbox.window=sandbox;sandbox.globalThis=sandbox;vm.createContext(sandbox);vm.runInContext(fs.readFileSync(require.resolve('../package-audit.js'),'utf8'),sandbox);
  const events={};
  for(const file of files){
    const pdf=await pdfjs.getDocument({data:new Uint8Array(reportBytes(file)),verbosity:0,disableFontFace:true,isEvalSupported:false}).promise;
    try{sandbox.pdf=pdf;const parsed=await vm.runInContext('_pkgParsePdfEvents(pdf,null,{chromeWords:[]})',sandbox);for(const [conf,rows]of Object.entries(parsed||{})){const prior=events[conf]||[];events[conf]=[...new Map([...prior,...rows].map(row=>[C.stable(row),row])).values()];}}
    finally{await pdf.destroy();}
  }
  return events;
}
async function parseSourceBundle(a,result,{parseEvents=activityEvents}={}){
  const issue=sourceIssue(a,result);if(issue)throw Error(issue);
  const files=list(result.reports),journal=files.find(f=>f.kind==='journal'),reservations=files.find(f=>f.kind==='reservations');
  const j=M.parseJournal(reportBytes(journal).toString('utf8')),r=M.parseReservations(reportBytes(reservations).toString('utf8'));
  const events=await parseEvents(files.filter(f=>['changes-new','changes-update'].includes(f.kind)));
  return {journal:j.rows,reservations:r.rows,events,sourceTag:result.tag,sourceVerified:true};
}
function sourceHistory(a,source,snapshot,context){return require('../ingauge-monthly-assistant').confirmed({choices:context.bookingLinks||{},rules:context.bookingRules||{},snapshot,binding:a.binding,hotelId:a.hotel,period:a.period,journal:source.journal,reservations:source.reservations,dateOf:M.date});}
function comparison(a,source,snapshot){
  const settings=a.settings||{};
  const r=T.compare({...settings,journal:source.journal,reservations:source.reservations,events:source.events,snapshot,month:a.period.from.slice(0,7),asOf:a.period.to,scope:a.scope||settings.scope||'all',binding:a.binding,hotelId:a.hotel,dateOf:M.date,kind:C.kind});
  if(!r.snapshotReady||!r.journalReady)throw Error('The current records do not fully cover the authorised hotel and posting period.');
  return r;
}
function snapshotIssue(s,a,id){
  if(!s?.complete||s.invalidatedAt||s.id!==id||s.hotelId!==a.hotel||!C.sameBinding(s.binding,a.binding)||s.from!==a.period.from||s.to!==a.period.to||!Array.isArray(s.records)||!Array.isArray(s.products)||!Array.isArray(s.contributors)||!s.pagination?.verified||s.pagination.total!==s.records.length||s.pagination.read!==s.records.length||!Number.isFinite(s.fetchedAt)||s.fetchedAt>Date.now()+60000||Date.now()-s.fetchedAt>21600000)return 'The fresh IN-Gauge read did not verify every page for this hotel and period.';
  if(s.records.some(r=>r.propertyId!==a.binding.propertyId||r.departmentId!==a.binding.departmentId))return 'The fresh IN-Gauge read contains another hotel or department.';
  return '';
}
async function auditContext(db,a){
  const key='t'+sha(identity(a.binding)).slice(0,40),context=await db.get('ingauge/targets/'+key+'/auditContext')||{};
  const legacy=await db.get('ingauge/legacyContext'),bound=legacy?.schema===1?legacy.binding:await db.get('ingauge/binding'),isLegacy=Pins.sameTarget(bound,a.binding);
  const pins=isLegacy?await db.get('pkgPins')||{}:context.pins||{},aliases=Object.values(isLegacy?await db.get('packageAudit/staff')||{}:context.staff||{});
  return {key,context,pins,aliases};
}
function actionIssue(op,a,snapshot){const actions=a.actions||a.settings?.actions||{},before=snapshot.records.find(r=>r.id===op.recordId);return actions[op.action]===false||op.statusAfter==='APPROVED'&&(op.action==='add'||before?.status==='PENDING')&&actions.approve===false?'This action is disabled in the requesting account’s automation settings.':'';}
function skipIssue(op,a,pins){return Object.values(pins||{}).some(p=>p?.skip&&Pins.applicable(p,a.binding)&&String(p.confirmation)===op.confirmation&&String(p.productId)===op.productId)?'This booking/package has a saved Skip decision. No automatic change is authorised.':'';}
async function runMonthly({db,id,hotel,sourceTag,key,portal,policy,parseEvents,runId='',runUrl='',maxBatches=3}){
  const path='ingauge/monthlyAutomation/'+id,a=await db.get(path),issue=authorizationIssue(a,{id,hotel,sourceTag,key});
  if(issue)throw Error(issue);
  const shared=Object.values(await db.get('ingauge/journalChoices')||{}).filter(v=>v?.binding&&C.sameBinding(v.binding,a.binding)&&typeof v.json==='string').sort((x,y)=>Number(y.at||0)-Number(x.at||0));
  if(shared.length){let saved;try{saved=JSON.parse(shared[0].json);}catch(_){}if(saved?.journalAmountBasis&&(saved.journalAmountBasis!==(a.settings?.journalAmountBasis||'NET')))throw Error('The hotel’s report amount setting changed. Refresh HotelOps and start a new automatic audit using the saved amount basis.');}
  const user=await db.get('users/'+a.uid);if(!user?.active||!['owner','manager'].includes(user.role))throw Error('The requesting account is no longer an active owner or manager.');
  if(db.hotelId&&db.hotelId!==hotel)throw Error('The worker account is connected to another HotelOps hotel.');
  const original=C.stable({uid:a.uid,hotel:a.hotel,binding:a.binding,period:a.period,codes:a.codes,settings:a.settings,scope:a.scope,target:a.target||a.sourceTarget,authorizedAt:a.authorizedAt,approveNew:a.approveNew});
  let snapshot=null,before=null,after=null,allResults=[],jobs=[],held=[],claimed=false;
  const current=async()=>{
    const [live,profile,binding]=await Promise.all([db.get(path),db.get('users/'+a.uid),db.get('ingauge/binding')]);
    if(!live||live.stopRequested||live.policy!==a.policy||live.approvalMode!==a.approvalMode||!profile?.active||!['owner','manager'].includes(profile.role))return false;
    return C.stable({uid:live.uid,hotel:live.hotel,binding:live.binding,period:live.period,codes:live.codes,settings:live.settings,scope:live.scope,target:live.target||live.sourceTarget,authorizedAt:live.authorizedAt,approveNew:live.approveNew})===original;
  };
  const progress=async(stage,note,extra={})=>db.patch(path,{stage,note,updatedAt:Date.now(),...extra});
  const counts=()=>({applied:allResults.filter(r=>r.state==='applied').length,already:allResults.filter(r=>r.state==='unchanged').length,held:allResults.filter(r=>r.state==='held').length+held.length,uncertain:allResults.filter(r=>r.state==='uncertain').length});
  const saveSnapshot=async s=>{await db.put('ingauge/snapshots/'+s.id,s);if(C.sameBinding(await db.get('ingauge/binding'),a.binding))await db.put('ingauge/latestSnapshot',s.id);await db.put('ingauge/targets/'+(await auditContext(db,a)).key+'/latestSnapshot',s.id);};
  try{
    if(!await current())throw Object.assign(Error('The automatic audit was stopped or its hotel, account or authorisation changed.'),{cancelled:true});
    const result=await db.get('operaScanRuns/'+sourceTag+'/result'),source=await parseSourceBundle(a,result,{parseEvents});
    if(!await current())throw Object.assign(Error('The automatic audit was stopped before signing in to IN-Gauge.'),{cancelled:true});
    claimed=true;await progress('reading','Reading fresh IN-Gauge records for the selected month',{runId,run:runUrl,startedAt:Date.now(),approvalMode:'automatic-evidence'});
    if(portal.login)await portal.login();
    const initialId='igauto'+sha(id+'|initial').slice(0,40);snapshot=await portal.snapshot(a.binding,a.period.from,a.period.to,a.hotel,initialId,{refreshReferences:true});
    const snapshotError=snapshotIssue(snapshot,a,initialId);if(snapshotError)throw Error(snapshotError);await saveSnapshot(snapshot);
    before=comparison(a,source,snapshot);after=before;
    await progress('checking','Checking the actual source rows, bookings, sellers and amounts',{snapshotId:snapshot.id,before:{operaCents:before.opera,approvedCents:before.approved,pendingCents:before.pending,gapCents:before.gap,currency:before.currency}});
    const prepare=policy||require('../ingauge-auto-policy').prepare;
    for(let batch=0;batch<Math.min(3,maxBatches);batch++){
      if(!await current())throw Object.assign(Error('The automatic audit was stopped. Verified changes remain in history.'),{cancelled:true});
      const context=await auditContext(db,a),input={...(a.settings||{}),journal:source.journal,reservations:source.reservations,events:source.events,snapshot,period:{...a.period},scope:a.scope||a.settings?.scope||'all',coverageVerified:true,gapCents:after.gap,historyBookings:sourceHistory(a,source,snapshot,context.context),learnedStays:require('../ingauge-reconciliation').learnedStays(context.context.bookingLinks||{},snapshot)};
      const validate=op=>skipIssue(op,a,context.pins)||Pins.issue(op,snapshot,context.pins,context.aliases)||actionIssue(op,a,snapshot);
      const prepared=prepare(input,{sourceVerified:true,approveNew:a.approveNew===true,aliases:context.aliases,validate});
      if(!prepared.ready)throw Error(prepared.reason||'The automatic audit could not verify its source evidence.');held=prepared.held||[];
      const operations=prepared.operations||[];if(!operations.length)break;
      const tag='igauto'+sha(id+'|'+batch+'|'+snapshot.id).slice(0,40),plan={schema:2,mode:'apply',jobTag:tag,hotelId:a.hotel,binding:C.binding(a.binding),snapshotId:snapshot.id,period:{...a.period},scope:input.scope,operations,automaticAudit:{schema:1,authorizationId:id,sourceTag,policy:'verified-monthly-v1',approvalMode:'automatic-evidence'}};
      C.validatePlan(plan,snapshot);if(operations.length>100)throw Error('The automatic correction batch exceeds the verified operation limit.');
      const hash=sha(C.stable(plan));jobs.push(tag);
      const record={tag,hash,test:false,planJson:C.stable(plan),approvedBy:a.uid,reviewedAt:a.authorizedAt,approvalMode:'automatic-evidence',authorizationId:id,state:'running',results:[],run:runUrl};
      await db.put('ingauge/jobs/'+tag,record);if(C.sameBinding(await db.get('ingauge/binding'),a.binding))await db.put('ingauge/latestJob',tag);
      await progress('applying','Applying only the corrections proved by the collected sources',{latestJob:tag,jobs:[...jobs],batch:batch+1,planned:operations.length});
      const pinGuard=await sellerPinGuard(db,plan,snapshot),verifySeller=async op=>{if(!await current())throw Object.assign(Error('The automatic audit was stopped before the next financial request.'),{cancelled:true});const fresh=await auditContext(db,a);const issue=skipIssue(op,a,fresh.pins)||Pins.issue(op,snapshot,fresh.pins,fresh.aliases);if(issue)throw Error(issue);await pinGuard(op);};
      const outcome=await execute(plan,snapshot,{portal,db,test:false,stop:async()=>!await current(),verifySeller,publish:async results=>{await db.patch('ingauge/jobs/'+tag,{results,state:'running',at:Date.now()});await progress('applying','Applying and verifying the selected corrections',{done:allResults.length+results.length});}});
      allResults.push(...outcome.results);await invalidateOverviewReads(db,plan,snapshot,outcome.results);
      const sent=outcome.results.some(r=>['applied','unchanged','uncertain'].includes(r.state));
      if(sent){await db.patch('ingauge/snapshots/'+snapshot.id,{invalidatedAt:Date.now(),invalidatedBy:tag});await progress('verifying','Reading IN-Gauge again to measure the actual remaining difference');const fresh=await refreshAfterApply({db,portal,plan,snapshot,results:outcome.results,tag,stop:async()=>false,progress});if(!fresh)throw Error('The changes need a fresh verification read before another automatic action.');snapshot=fresh;await saveSnapshot(snapshot);after=comparison(a,source,snapshot);}
      await db.patch('ingauge/jobs/'+tag,{state:outcome.uncertain?'error':outcome.stopped?'stopped':'done',results:outcome.results,at:Date.now(),verifiedSnapshotId:sent?snapshot.id:'',note:require('./ingauge-audit-cloud').completionNote(outcome,false,operations.length)});
      await progress('verifying','The remaining difference is based on a fresh, complete read',{snapshotId:snapshot.id,verifiedSnapshotId:snapshot.id,after:{operaCents:after.opera,approvedCents:after.approved,pendingCents:after.pending,gapCents:after.gap,currency:after.currency},counts:counts()});
      if(outcome.uncertain){await progress('attention','A submission outcome needs verification. No further change was sent.',{counts:counts(),held});return {state:'attention',before,after,results:allResults,jobs,held};}
      if(outcome.stopped||!await current())throw Object.assign(Error('Stopped. Verified changes remain in history.'),{cancelled:true});
      if(!sent)break;
    }
    // A final policy pass reports real remaining blockers after the last verified read.
    const finalContext=await auditContext(db,a),final=prepare({...(a.settings||{}),journal:source.journal,reservations:source.reservations,events:source.events,snapshot,period:{...a.period},scope:a.scope||a.settings?.scope||'all',coverageVerified:true,gapCents:after.gap,historyBookings:sourceHistory(a,source,snapshot,finalContext.context)},{sourceVerified:true,approveNew:a.approveNew===true,aliases:finalContext.aliases,validate:op=>skipIssue(op,a,finalContext.pins)||Pins.issue(op,snapshot,finalContext.pins,finalContext.aliases)||actionIssue(op,a,snapshot)});
    held=final.held||held;const state=after.gap===0&&!final.operations?.length&&!held.some(h=>h.gapCents)?'done':'attention';
    await progress(state,state==='done'?'The verified monetary difference is zero. Financial corrections and their final reads are saved in history.':final.operations?.length?'The verified batch limit was reached. Start another automatic audit for the remaining proven corrections.':'The remaining difference needs stronger booking, billing or seller evidence; no unsupported correction was sent.',{finishedAt:Date.now(),snapshotId:snapshot.id,verifiedSnapshotId:snapshot.id,jobs,latestJob:jobs.at(-1)||'',counts:counts(),held,remainingReady:final.operations?.length||0,after:{operaCents:after.opera,approvedCents:after.approved,pendingCents:after.pending,gapCents:after.gap,currency:after.currency}});
    return {state,before,after,results:allResults,jobs,held};
  }catch(error){
    await progress(error.cancelled?'cancelled':'attention',privateError(error),{finishedAt:Date.now(),jobs,latestJob:jobs.at(-1)||'',counts:counts(),...(snapshot?{snapshotId:snapshot.id}:{}),...(after?{after:{operaCents:after.opera,approvedCents:after.approved,pendingCents:after.pending,gapCents:after.gap,currency:after.currency}}:{})});
    throw error;
  }
}
async function handoffMonthly(FB,job,result,{token=process.env.GITHUB_TOKEN,repository=process.env.GITHUB_REPOSITORY||'ahmed0088/Depature-Tool',request=fetch}={}){
  const id=job?.auditImport?.automationId;if(!id)return false;
  if(!validId(id))throw Error('The automatic audit reference is invalid.');
  const path='ingauge/monthlyAutomation/'+id,a=await FB.get(path),hotel=String(job.hotel||'');
  if(!a||a.id!==id||a.uid!==job.auditImport.uid||a.hotel!==hotel||!C.sameBinding(a.binding,job.auditImport.binding)||C.stable(a.period)!==C.stable(job.auditImport.period)||(a.settings?.journalAmountBasis||'NET')!==(job.auditImport.journalAmountBasis||'NET')||(a.settings?.journalAmountBasis||'NET')!==(job.journalAmountBasis||'NET')||!Array.isArray(a.codes)||!Array.isArray(job.auditImport.codes)||C.stable(a.codes.slice().sort())!==C.stable(job.auditImport.codes.slice().sort()))throw Error('The scan does not match its automatic audit authorisation.');
  const key=targetKey(a.binding,hotel),issue=authorizationIssue(a,{id,hotel,sourceTag:job.tag,key})||sourceIssue(a,result);
  if(issue){await FB.patch(path,{stage:a.stopRequested?'cancelled':'attention',note:issue,updatedAt:Date.now()});return false;}
  if(!token||repository!=='ahmed0088/Depature-Tool'){await FB.patch(path,{stage:'attention',note:'The cloud follow-up could not start. Check the workflow’s Actions permission.',updatedAt:Date.now()});return false;}
  await FB.patch(path,{stage:'queued',note:'Opera reports are verified. Starting the IN-Gauge automatic audit.',updatedAt:Date.now()});
  const response=await request('https://api.github.com/repos/'+repository+'/actions/workflows/monthly-audit.yml/dispatches',{method:'POST',headers:{Accept:'application/vnd.github+json','Content-Type':'application/json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'},body:JSON.stringify({ref:'main',inputs:{hotel,automation_id:id,source_tag:job.tag,target_key:key}})});
  if(response.status!==204){await FB.patch(path,{stage:'attention',note:'GitHub did not accept the automatic audit follow-up. No IN-Gauge change was sent.',updatedAt:Date.now()});return false;}
  return true;
}
async function cleanupMonthly(db,id,outcome='failure'){
  if(!validId(id))return;const path='ingauge/monthlyAutomation/'+id,a=await db.get(path);if(!a||terminal.has(a.stage))return;
  const stopped=outcome==='cancelled'||a.stopRequested;
  await db.patch(path,{stage:stopped?'cancelled':'attention',finishedAt:Date.now(),note:stopped?'The cloud audit was stopped. Verified changes remain in history; check any unfinished request before starting again.':'The cloud computer ended before final verification. Check the saved job outcome before another automatic run.',needsVerification:['applying','verifying'].includes(a.stage)});
  if(a.latestJob){const node='ingauge/jobs/'+a.latestJob,j=await db.get(node);if(j?.authorizationId===id&&j.state==='running')await db.patch(node,{state:stopped?'stopped':'error',note:'The automatic audit ended before its final verification. Saved individual results are retained.',at:Date.now()});}
}
async function main(){
  const E=process.env,id=String(E.AUTOMATION_ID||''),hotel=String(E.HOTELOPS_HOTEL||''),sourceTag=String(E.SOURCE_TAG||''),key=String(E.TARGET_KEY||''),db=await connectDb();if(E.MODE==='cleanup'){await cleanupMonthly(db,id,E.RUN_OUTCOME||'failure');return;}let browser;
  try{
    const {chromium}=require('playwright-core'),{InGaugeAccount}=require('./ingauge-account'),{ReferenceCache}=require('./ingauge-reference-cache');
    browser=await chromium.launch({headless:true,executablePath:E.CHROME_PATH||undefined,args:['--disable-dev-shm-usage']});const page=await browser.newPage();page.setDefaultTimeout(20000);
    const a=await db.get('ingauge/monthlyAutomation/'+id),portal=new InGaugeAccount(page,a?.binding?.portalUrl,{referenceCache:new ReferenceCache({store:db}),progress:async(stage,note)=>{await db.patch('ingauge/monthlyAutomation/'+id,{activity:{stage,note,at:Date.now()}});},stop:async()=>!!(await db.get('ingauge/monthlyAutomation/'+id))?.stopRequested});await portal.installGuard();
    const login=portal.login.bind(portal);portal.login=()=>login(E.INGAUGE_EMAIL,E.INGAUGE_PASS);
    await runMonthly({db,id,hotel,sourceTag,key,portal,runId:E.GITHUB_RUN_ID||'',runUrl:E.GITHUB_RUN_ID?'https://github.com/'+E.GITHUB_REPOSITORY+'/actions/runs/'+E.GITHUB_RUN_ID:''});
    console.log('Automatic monthly audit finished. Verified results are private in HotelOps.');
  }finally{if(browser)await browser.close();}
}
if(require.main===module)main().catch(()=>{console.error('Automatic monthly audit stopped. Open its private HotelOps result for the exact reason.');process.exitCode=1;});
module.exports={authorizationIssue,sourceIssue,reportBytes,parseSourceBundle,snapshotIssue,comparison,activityEvents,runMonthly,handoffMonthly,cleanupMonthly};
