'use strict';
// Opera is read only. Guest rows go only to the private hotel database, never Actions logs/artifacts.
const fs=require('node:fs'),path=require('node:path'),Core=require('../opera-scan-core');
const RUN_STARTED=Date.now();
const E=process.env,ROOT=path.join(__dirname,'..'),{fbOpen,NO_PASSKEY,msSignIn,freshTotp,codeFromHotelOps,phoneApprovalFromHotelOps}=require('./opera-cloud');
const {signedInToOpera}=require('./opera-signin');
// A completed sign-in is kept as cookies on a private database path so the next run reuses it until Microsoft or Opera expire it. Cookies are as sensitive as a sign-in code: never written to Actions logs, artifacts or git, and a saved session is dropped when it is older than 30 days or fails to open Opera signed in.
const SESSION_MAX_AGE=30*86400000,SESSION_HOSTS=/(^|\.)(login\.microsoftonline\.com|login\.live\.com|oraclecloud\.com)$/i;
function sessionForSave(state){const cookies=(state&&state.cookies||[]).filter(c=>c&&typeof c.name==='string'&&c.name.length>0&&typeof c.value==='string'&&SESSION_HOSTS.test(String(c.domain||'')));return cookies.length?{v:1,at:Date.now(),cookies}:null;}
function sessionForLoad(saved,now=Date.now()){if(!saved||!Array.isArray(saved.cookies)||now-Number(saved.at||0)>SESSION_MAX_AGE)return null;const cookies=saved.cookies.filter(c=>c&&typeof c.name==='string'&&c.name.length>0&&typeof c.value==='string'&&SESSION_HOSTS.test(String(c.domain||'')));return cookies.length?{cookies,origins:[]}:null;}
const delay=ms=>new Promise(r=>setTimeout(r,ms));
async function install(page){
 await page.evaluate(()=>{window.__hoOp?.stop(true);sessionStorage.removeItem('ho_op_prop');window.__hoOpExt={v:'661',post:()=>true,on:()=>{}};});
 await page.addScriptTag({content:fs.readFileSync(path.join(ROOT,'tools/hotelops-opera.console.js'),'utf8')});
 await page.addScriptTag({content:fs.readFileSync(path.join(ROOT,'tools/hotelops-opera-scan.console.js'),'utf8')});
 await page.evaluate(()=>{const panel=document.querySelector('[data-hotelops="opera-reader"]');if(panel)panel.style.setProperty('display','none','important');});
}
async function readReportHeader(page,target,{cancel=async()=>false,pause=delay}={}){
 for(let i=0;i<40;i++){
  if(await cancel())throw Error('SCAN_CANCELLED');
  const h=await page.evaluate(()=>({property:window.__hoOperaScanDom.property(),propertyName:window.__hoOperaScanDom.propertyName?.()||'',businessDate:window.__hoOp?.header?.().businessDate||''}));
  if(h.property&&h.property!==target.property)return {...h,reason:'Opera shows a different property. No reports were requested.'};
  if(h.property===target.property&&Core.iso(h.businessDate))return h;
  await pause(300);
 }
 return {property:'',businessDate:'',reason:'The Opera header did not provide a verified property and business date. No reports were requested.'};
}
async function readList(page,kind,target,{cancel=async()=>false,progress=async()=>{},pause=delay}={}){
 let navigated=false;
 for(let attempt=0;attempt<5;attempt++){
  if(await cancel())throw Error('SCAN_CANCELLED');
  if(await page.evaluate(k=>window.__hoOperaScanDom.snapshot()?.kind===k,kind)){navigated=true;break;}
  const route=await page.evaluate(k=>window.__hoOperaScanDom.navigate(k),kind);
  if(route==='unavailable')break;
  if(route==='blocked'){await pause(400);continue;}
  await pause(400);await page.waitForFunction(()=>!window.__hoOperaScanDom.busy(),null,{timeout:10000}).catch(()=>{});
  if(route==='list'){
   await install(page);
   const opened=await page.waitForFunction(k=>window.__hoOperaScanDom.snapshot()?.kind===k,kind,{timeout:15000}).catch(()=>null);
   if(opened){navigated=true;break;}
  }
 }
 if(!navigated)return {kind,state:'unavailable',reason:'The '+Core.LABELS[kind]+' list could not be opened with the supported Opera navigation.'};
 // A previous read can leave Opera on its last page. Rewind before measuring full coverage.
 for(let i=0;i<35;i++){
  if(await cancel())throw Error('SCAN_CANCELLED');
  if(await page.evaluate(()=>window.__hoOperaScanDom.busy())){await pause(300);continue;}
  if(!await page.evaluate(()=>window.__hoOperaScanDom.previous()))break;
  await pause(450);
 }
 // Fresh reader for each list: no carried rows from a previous screen or filter.
 await install(page);
 let searched=false,lastSig='',stable=0,snapshot=null,previousPage='',expected=null;
 const seen=new Map();
 for(let attempt=0;attempt<100;attempt++){
  if(await cancel())throw Error('SCAN_CANCELLED');
  if(await page.evaluate(()=>window.__hoOperaScanDom.busy())){await pause(250);continue;}
  const s=await page.evaluate(()=>window.__hoOperaScanDom.snapshot());
  if(!s||s.kind!==kind){await pause(250);continue;}
  if(!s.prop&&attempt<30){await pause(250);continue;}
  if(s.prop!==target.property)return {kind,state:'blocked',reason:s.prop?'Opera shows property '+s.prop+'; this scan requires '+target.property+'.':'The selected Opera property could not be read from this header. Existing hotel data was kept.',evidence:{expectedProperty:target.property,observedProperty:s.prop||'',businessDate:s.businessDate||'',screenDate:s.date||'',title:s.title||'',total:s.total,countKnown:!!s.countKnown}};
  if(!Core.iso(s.businessDate)||s.date!==s.businessDate)return {kind,state:'blocked',reason:'The Opera business date or daily list date is not verified.'};
  if(s.filtered)return {kind,state:'partial',reason:'Opera has search filters applied. Clear the list filters and run again.'};
  if(!s.countKnown){if(!searched){searched=true;await page.evaluate(()=>window.__hoOperaScanDom.search());}await pause(300);continue;}
  const identity=JSON.stringify([s.prop,s.businessDate,s.date,s.total]);
  if(expected&&expected!==identity)return {kind,state:'partial',reason:'Opera changed its property, date or result count during this scan. Run a fresh scan.'};expected=identity;
  snapshot=s;
  for(const r of s.rows||[]){const key=r.conf?String(r.conf):JSON.stringify([r.room,r.name,r.arrival,r.departure]);const old=seen.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(r))return {kind,state:'partial',reason:'A reservation changed while the list was being read. Run a fresh scan.'};seen.set(key,r);}
  if(s.total>Core.MAX_ROWS)return {kind,state:'partial',reason:'This list exceeds the supported '+Core.MAX_ROWS+' reservation limit. Existing data has been kept.'};
  const sig=JSON.stringify(s);stable=sig===lastSig?stable+1:0;lastSig=sig;
  if(stable<1){await pause(300);continue;}
  const merged={...s,rows:[...seen.values()]},issue=Core.coverage(merged,target),partial=reason=>({kind,state:'partial',reason,evidence:{observedProperty:s.prop,businessDate:s.businessDate,screenDate:s.date,total:s.total,readCount:merged.rows.length,missingConfirmation:merged.rows.filter(r=>!r.conf).length,missingName:merged.rows.filter(r=>!r.name).length}});
  await progress(kind,Math.min(seen.size,s.total),s.total);
  if(!issue)return {kind,state:'complete',snapshot:merged};
  if(seen.size>=s.total)return partial(issue);
  if(previousPage===sig){await pause(300);continue;}
  const move=await page.evaluate(()=>window.__hoOperaScanDom.advance());
  if(!move)return partial(issue);
  previousPage=sig;stable=0;await pause(400);
 }
 return {kind,state:'partial',reason:snapshot?'Opera did not finish loading all reservations. Existing HotelOps data has been kept.':'Opera did not provide a readable reservation list.'};
}
async function cleanup(FB,tag,status='cancelled'){
 if(!/^osc[a-z0-9]{8,60}$/.test(tag))throw Error('Invalid scan tag.');
 const key='operaScanRuns/'+tag,request=await FB.get(key+'/request'),old=await FB.get(key+'/result');
 if(!old||!['done','partial','failed','cancelled'].includes(old.state)){
  const r={...(old||{}),v:1,tag,hotel:request?.hotel||E.HOTELOPS_HOTEL||'',target:old?.target||request?.target||null,at:old?.at||request?.at||Date.now(),finishedAt:Date.now(),state:status==='cancelled'?'cancelled':'failed',screens:old?.screens||[],reports:old?.reports||[],error:status==='cancelled'?'Stopped. No successful Opera changes are inferred.':'The cloud computer stopped before returning a complete result. Open its run for the startup error.'};
  await FB.put(key+'/result',r);
 }
 for(const p of ['operaCloudWant','operaCloudCode','operaCloudAuthChoice']){const v=await FB.get(p);if(v&&(v.tag===tag||(Number(v.at)>0&&Date.now()-Number(v.at)>600000)))await FB.del(p);}
 await FB.del(key+'/request');await FB.del('operaScanCancel/'+tag);
}
function storedReport(report){
 if(typeof report?.base64!=='string'||report.base64.length<=512*1024)return report;
 const {base64,...metadata}=report,base64Chunks=[];for(let i=0;i<base64.length;i+=512*1024)base64Chunks.push(base64.slice(i,i+512*1024));
 return {...metadata,encoding:'base64-chunks-v1',base64Chunks};
}
function createResultPublisher(FB,path){
 let previousEvidence='',previousMeta='';
 return async result=>{
  const meta=Object.fromEntries(['v','tag','hotel','target','at','state','scopes','requestedReports','businessDate','updatedAt','stage','note','error','failedStage','finishedAt','trace','billTotal','billLimit','packageTotal','packageLimit'].filter(k=>result[k]!==undefined).map(k=>[k,result[k]]));
  const evidence=JSON.stringify([(result.screens||[]).map(s=>[s.kind,s.state,s.snapshot?.total,s.snapshot?.rows?.length]),(result.reports||[]).map(r=>[r.kind,r.state,r.bytes,r.rows]),(result.bills||[]).map(b=>[b.conf,b.state]),(result.packages||[]).map(p=>[p.conf,p.state])]),signature=JSON.stringify({...meta,updatedAt:0});
  if(evidence===previousEvidence&&signature===previousMeta)return false;
  const full=!previousMeta||evidence!==previousEvidence||['done','partial','failed','cancelled'].includes(result.state)||!FB.patch;
  if(full)await FB.put(path,{...result,reports:(result.reports||[]).map(storedReport)});else await FB.patch(path,meta);
  previousEvidence=evidence;previousMeta=signature;return true;
 };
}
function scanPush(result){
 const st=result.state,name=String(result.target?.name||result.target?.property||'Opera').slice(0,60);
 const lists=(result.screens||[]).filter(s=>s.state==='complete').length,reps=(result.reports||[]).filter(s=>s.state==='collected').length;
 const head={done:'Opera scan done',partial:'Opera scan finished with gaps',cancelled:'Opera scan stopped'}[st]||'Opera scan failed';
 const what=lists+' daily lists, '+reps+' reports collected.';
 const body=st==='failed'?'Open HotelOps for the exact reason. Nothing in Opera was changed.':st==='cancelled'?'Stopped. Nothing in Opera was changed.':what+(st==='partial'?' Open HotelOps to see what is missing.':'');
 return {title:head+' · '+name,message:body,priority:st==='done'||st==='cancelled'?3:4,tags:[st==='done'?'white_check_mark':st==='cancelled'?'stop_button':'warning']};
}
async function notifyPhone(FB,result){
 try{const n=await FB.mine('ntfy');if(!n||!/^hotelops-[a-z0-9]{12,40}$/.test(String(n.topic||'')))return false;
  const r=await fetch('https://ntfy.sh/',{method:'POST',body:JSON.stringify({topic:n.topic,...scanPush(result)})});return r.ok;}catch(_){return false;}
}
async function main(){
 const FB=await fbOpen(),tag=String(E.RUN_TAG||'');if(!/^osc[a-z0-9]{8,60}$/.test(tag))throw Error('Invalid scan tag.');
 if(E.MODE==='inspect'){console.log('Saved scan read-only check: '+JSON.stringify(await require('./opera-scan-inspect').inspectSaved(FB,tag,String(E.HOTELOPS_HOTEL||''))));return;}
 if(E.MODE==='cleanup'){await cleanup(FB,tag,E.RUN_OUTCOME||'cancelled');return;}
 const key='operaScanRuns/'+tag,stored=await FB.get(key+'/request'),job=stored?.reportOnly===true&&stored.scopes==null?{...stored,scopes:[]}:stored;
 let result={v:1,tag,hotel:String(E.HOTELOPS_HOTEL||''),at:Date.now(),state:'failed',screens:[]};
 let browser;
 const publish=createResultPublisher(FB,key+'/result');
 const write=async patch=>{const at=Date.now(),trace=result.trace||[],note=String(patch.error||patch.note||'').slice(0,400),stage=patch.stage||result.stage||'starting';if(note&&(trace.at(-1)?.note!==note||trace.at(-1)?.stage!==stage))trace.push({at,stage,note});result={...result,...patch,trace:trace.slice(-100),updatedAt:at};await publish(result);};
 const cancelled=async()=>!!(await FB.get('operaScanCancel/'+tag));
 try{
  const issue=Core.jobIssue(job);if(issue)throw Error(issue);
  if(job.tag!==tag||job.hotel!==E.HOTELOPS_HOTEL)throw Error('This scan request belongs to a different hotel or run.');
  result={...result,hotel:job.hotel,target:job.target,scopes:job.scopes,requestedReports:job.reports||[],reports:[],bills:[],packages:[]};
  for(const key of ['OPERA_USER','OPERA_PASS'])if(!E[key])throw Error('The Opera account secrets are missing.');
  if(await cancelled())throw Error('SCAN_CANCELLED');
  await write({state:'running',stage:'starting',note:'Opening the selected hotel in Opera.'});
  const {chromium}=require('playwright-core');
  const sessionKey='operaScanSession/'+job.hotel,savedSession=sessionForLoad(await FB.priv.get(sessionKey).catch(()=>null)||await FB.get(sessionKey).catch(()=>null));
  browser=await chromium.launch({executablePath:[E.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),headless:true,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1400,height:900},acceptDownloads:true,...(savedSession?{storageState:savedSession}:{})});await ctx.addInitScript(NO_PASSKEY);const page=await ctx.newPage();page.setDefaultTimeout(15000);
  await page.goto(job.target.url,{waitUntil:'domcontentloaded'});
  let reused=false;
  if(savedSession)for(let i=0;i<20&&!reused;i++){
   if(await signedInToOpera(page).catch(()=>false)){reused=true;break;}
   let host='';try{host=new URL(page.url()).hostname;}catch(_){}
   if(/(^|\.)(login\.microsoftonline\.com|login\.live\.com)$/i.test(host)&&await page.locator('input[name="loginfmt"], input[name="passwd"], #i0118, input[name="otc"]').first().isVisible().catch(()=>false))break;
   await delay(1000);
  }
  if(reused){console.log('session: reused the saved sign-in');await write({stage:'signin',note:'Reused the saved sign-in session. No approval needed.'});}
  else{
   console.log(savedSession?'session: saved session did not open Opera signed in, fresh sign-in':'session: no saved session, fresh sign-in');
   if(savedSession){await FB.priv.del(sessionKey).catch(()=>{});await FB.del(sessionKey).catch(()=>{});}
   const reportApproval=phoneApprovalFromHotelOps(FB,tag);
   await msSignIn(page,E.OPERA_USER,E.OPERA_PASS,previous=>E.OPERA_TOTP?freshTotp(E.OPERA_TOTP,previous):codeFromHotelOps(FB,previous,tag,{cancel:cancelled}),{authMethod:job.authMethod==='push'?'push':'code',onApproval:async info=>{if(await cancelled())throw Error('SCAN_CANCELLED');return reportApproval(info);},progress:async(stage,note)=>{if(await cancelled())throw Error('SCAN_CANCELLED');await write({stage,note});}});
  }
  try{const keep=sessionForSave(await ctx.storageState());if(keep){await FB.priv.put(sessionKey,keep);console.log('session: saved for the next run');}else console.log('session: nothing to save');}catch(_){console.log('session: save failed (keeping the session is best effort)');}
  const [headers,screens]=await Promise.all([FB.get('operaTeach'),FB.get('operaScreens')]);
  const teach={h:{},s:{}};for(const [key,rows] of [['h',headers],['s',screens]])for(const row of Object.values(rows||{}))if(row&&typeof row.k==='string'&&typeof row.v==='string')teach[key][row.k]=row.v;
  await page.evaluate(t=>localStorage.setItem('ho_op_teach',JSON.stringify(t)),teach);
  await install(page);
  for(const kind of job.scopes){
   if(await cancelled())throw Error('SCAN_CANCELLED');
   await write({stage:kind,note:'Reading '+Core.LABELS[kind]+'.'});
   const screen=await readList(page,kind,job.target,{cancel:cancelled,progress:async(k,n,total)=>write({stage:k,note:'Reading '+Core.LABELS[k]+': '+n+' of '+total+' reservations.'})});
   result.screens.push(screen);await write({});
   if(screen.state==='blocked')break;
  }
  const dates=new Set(result.screens.filter(x=>x.state==='complete').map(x=>x.snapshot.businessDate));
  if(dates.size>1){result.screens=result.screens.map(s=>s.state==='complete'?{kind:s.kind,state:'partial',reason:'Opera changed its business date during the scan. Run it again.'}:s);}
  // Reports verify the Opera header independently; partial guest lists are not a report dependency.
  const header=await readReportHeader(page,job.target,{cancel:cancelled}),context=Core.reportHeaderContext(result.screens,header,job.target);
  result.screens=context.screens;const complete=result.screens.filter(s=>s.state==='complete').length,businessDate=context.businessDate;
  if(businessDate)result.businessDate=businessDate;
  if(context.propertyName)result.target={...result.target,name:context.propertyName};
  if(job.bills){
   const departures=result.screens.find(s=>s.kind==='departures'&&s.state==='complete');
   result.billTotal=departures?.snapshot.total||0;result.billLimit=job.billLimit||20;
   const cashier={attempted:false};
   if(departures)for(const record of departures.snapshot.rows.slice(0,job.billLimit||20)){
    if(await cancelled())throw Error('SCAN_CANCELLED');
    await write({stage:'bills',note:'Reading departure bill '+(result.bills.length+1)+' of '+Math.min(departures.snapshot.total,job.billLimit||20)+'.'});
    const list=await readList(page,'departures',job.target,{cancel:cancelled});
    if(list.state!=='complete'){result.bills.push({conf:record.conf,state:'unavailable',reason:'The complete daily list could not be reopened for this bill.'});await write({});break;}
    result.bills.push(await require('./opera-scan-bills').readBill(page,record,job.target,{pin:E.OPERA_CASHIER_PIN||'',cashier,cancel:cancelled,list:list.snapshot}));await write({});if(result.bills.at(-1)?.stopBilling)break;
   }
  }
  const reportTasks=Core.reportTasks(job.reports||[]),reportDeadline=Math.min(Date.now()+45*60000,RUN_STARTED+50*60000);
  for(const [reportIndex,task] of reportTasks.entries()){
   const {kind,group,activity}=task;
   if(Date.now()>=reportDeadline){result.reports.push({kind,state:'unavailable',reason:'The cloud report time budget was reached. Collected reports are kept; collect this report separately.'});await write({});continue;}
   if(await cancelled())throw Error('SCAN_CANCELLED');
   await write({stage:'reports',note:'Collecting '+({journal:'Journal by Transaction Code',reservations:'Reservation Detail',changes:'User Activity Log',tax:'Financial Transactions by Tax Type'}[group])+(activity?' — '+(activity==='new'?'New Reservation':'Update Reservation'):'')+'.'});
   if(!businessDate)result.reports.push({kind,state:'unavailable',reason:header?.reason||'A verified Opera property and business date are required before collecting reports.'});
   else{
    const isFnb=job.purpose==='fnb',period=isFnb?Core.fnbReportPeriod(job.period,businessDate,group):job.period?.from?job.period:{from:businessDate.slice(0,7)+'-01',to:businessDate};
    if(!period||(!isFnb&&period.to>businessDate))result.reports.push({kind,state:'unavailable',reason:isFnb?'No posted journal coverage for these future dates.':'The report end date is later than the Opera business date.'});
    else {try{let reportPeriod=group==='changes'?Core.activityPeriod(period,job.historyDays||0):group==='reservations'?Core.activityPeriod(period,job.reservationDays||0):period;const taskDeadline=Date.now()+Math.max(300,Math.floor((reportDeadline-Date.now())/(reportTasks.length-reportIndex))),runReport=()=>require('./opera-scan-reports').collectReport(page,group,job.target,reportPeriod,{timeoutMs:Math.max(300,Math.min(1200000,taskDeadline-Date.now())),cancel:cancelled,journalCodes:job.journalCodes||[],journalAmountBasis:job.journalAmountBasis||'NET',activity,progress:note=>write({stage:'reports',note})});let report=await runReport();if(group==='reservations'){for(const days of [60,30,14,0].filter(d=>d<(job.reservationDays||0))){if(report.state==='collected'||!/collection limit|too large|exceeds/i.test(report.reason||''))break;await write({stage:'reports',note:'Reservation Detail was too large. Trying '+days+' days before the period.'});reportPeriod=Core.activityPeriod(period,days);report=await runReport();}}if(Date.now()+30000<taskDeadline&&report.state==='unavailable'&&/did not finish returning its export file/.test(report.reason||'')){await write({stage:'reports',note:'Opera was slow to return a report. Asking for it once more.'});try{const again=await runReport();if(again.state==='collected')report=again;}catch(e){if(e.message==='SCAN_CANCELLED')throw e;}}result.reports.push({...report,kind,group,...(activity?{activity}:{})});}catch(e){if(e.message==='SCAN_CANCELLED')throw e;result.reports.push({kind,state:'unavailable',reason:'The report screen did not complete its verified collection. Existing daily-list evidence was kept.',detail:String(e.message||e).split('Call log:')[0].slice(0,350)});}}
   }
   await write({});
  }
  if(job.packages){
   const source=result.screens.find(s=>s.kind==='inhouse'&&s.state==='complete');result.packageTotal=source?.snapshot.total||0;result.packageLimit=job.packageLimit||5;
   if(source)for(const record of source.snapshot.rows.slice(0,result.packageLimit)){
    if(await cancelled())throw Error('SCAN_CANCELLED');
    await write({stage:'packages',note:'Reading reservation packages '+(result.packages.length+1)+' of '+Math.min(result.packageTotal,result.packageLimit)+'.'});
    const list=await readList(page,'inhouse',job.target,{cancel:cancelled});
    if(list.state!=='complete'){result.packages.push({conf:record.conf,state:'unavailable',reason:'The complete in-house list could not be reopened for this package read.'});await write({});break;}
    try{result.packages.push(await require('./opera-scan-packages').readPackages(page,record,job.target,list.snapshot,{cancel:cancelled}));}catch(e){if(e.message==='SCAN_CANCELLED')throw e;result.packages.push({conf:record.conf,state:'unavailable',stopPackages:true,reason:'The package panel did not finish its verified read. Collected reports were kept.'});}await write({});if(result.packages.at(-1)?.stopPackages)break;
   }
  }
  if(job.purpose!=='fnb')try{const learned=await FB.get('operaScanKnowledge/'+job.target.property);await FB.put('operaScanKnowledge/'+job.target.property,Core.mergeKnowledge(learned,result,{headers:Object.keys(teach.h).length,screens:Object.keys(teach.s).length}));}catch(_){result.knowledgeNote='This scan’s evidence was kept, but its learned screen index could not be updated.';}
  const collected=result.reports.filter(r=>r.state==='collected').length,total=job.scopes.length+(job.reports||[]).length;
  const groups=Core.reportGroupsComplete(job.reports||[],result.reports);
  const state=complete+groups===total&&(!job.packages||result.packages.length===Math.min(result.packageTotal,result.packageLimit)&&result.packages.every(p=>p.state==='read'&&!p.stopPackages))&&(!job.bills||result.bills.length===result.screens.find(s=>s.kind==='departures')?.snapshot?.total&&result.bills.every(b=>b.state==='read'))?'done':complete+collected?'partial':'failed';
  const blocker=result.screens.find(s=>s.state==='blocked')||result.screens.find(s=>s.reason)||result.reports.find(r=>r.reason);
  await write({state,stage:'finished',finishedAt:Date.now(),note:complete+' daily lists and '+collected+' reports collected. No Opera records were changed.',...(state==='failed'?{error:blocker?.reason||'No verified lists or reports were collected. Existing hotel data was kept.'}:{})});
  if(result.state==='failed')process.exitCode=1; // A completed GitHub job must not imply that zero collected evidence succeeded.
 }catch(e){
  const stopped=e.message==='SCAN_CANCELLED';
  // Provider messages can contain account details. Store the reason privately; never print it.
  await write({state:stopped?'cancelled':'failed',failedStage:result.stage||'starting',stage:'finished',finishedAt:Date.now(),error:stopped?'Stopped. No Opera records were changed.':String(e.message||'The scan stopped.').slice(0,300)});
  if(!stopped)process.exitCode=1;
 }finally{
  if(browser)await browser.close();
  if(job?.auditImport?.automationId){try{await require('./ingauge-monthly-cloud').handoffMonthly(FB,job,result);}catch(err){const id=job.auditImport.automationId,why=String(err&&err.message||'').replace(/[^\x20-\x7E]/g,' ').slice(0,160);if(/^[a-z][a-z0-9-]{5,79}$/.test(id))await FB.patch('ingauge/monthlyAutomation/'+id,{stage:'attention',note:'The automatic audit follow-up could not verify its authorisation or report result. No IN-Gauge change was sent.'+(why?' Reason: '+why:''),updatedAt:Date.now()}).catch(()=>{});}}
  for(const p of ['operaCloudWant','operaCloudCode','operaCloudAuthChoice']){const v=await FB.get(p).catch(()=>null);if(v?.tag===tag)await FB.del(p);}
  await FB.del(key+'/request');await FB.del('operaScanCancel/'+tag);
  const pushed=job?.purpose==='fnb'?false:await notifyPhone(FB,result);
  await FB.put('operaScanHistory/'+tag,{at:result.at,finishedAt:result.finishedAt||Date.now(),state:result.state,target:result.target||null,lists:result.screens.filter(s=>s.state==='complete').length,reports:(result.reports||[]).filter(s=>s.state==='collected').length,pushed});
  const history=await FB.get('operaScanHistory')||{};
  const expired=Object.entries(history).sort((a,b)=>Number(b[1]?.at||0)-Number(a[1]?.at||0)).filter((x,i)=>i>=10||Date.now()-Number(x[1]?.at||0)>7*864e5);
  for(const [old] of expired)if(/^osc[a-z0-9]{8,60}$/.test(old)&&old!==tag){await FB.del('operaScanRuns/'+old);await FB.del('operaScanHistory/'+old);}
  console.log('Opera scan finished. Results are available only inside HotelOps.');
 }
}
if(require.main===module)main().catch(()=>{console.error('Opera scan could not connect to its private HotelOps state.');process.exitCode=1;});
module.exports={readList,readReportHeader,install,cleanup,storedReport,createResultPublisher,sessionForSave,sessionForLoad};
