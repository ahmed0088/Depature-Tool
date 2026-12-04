'use strict';
// Read saved private audit data only. No browser, mutations, artifacts, or guest data in logs.
const crypto=require('node:crypto');
const C=require('../ingauge-audit-core'),T=require('../monthly-tally'),R=require('../ingauge-reconciliation'),A=require('../ingauge-monthly-assistant'),M=require('../manual-upsells'),E=require('../ingauge-easy-audit');
const {connectDb}=require('./manual-sales-cloud');
const list=value=>Array.isArray(value)?value:Object.values(value||{});
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');
function targetKey(binding){const b=C.binding(binding);return 't'+sha(C.stable({portalUrl:b.portalUrl,tenantId:b.tenantId,propertyId:b.propertyId,departmentId:b.departmentId})).slice(0,40);}
function uploadKey(value){let h=5381;for(const c of String(value||''))h=((h*33)^c.charCodeAt(0))>>>0;return 'h'+h.toString(36)+'_'+String(value||'').length;}
const normalize=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
function reportText(file){if(file?.state!=='collected'||Number(file.bytes)>4*1024*1024)return '';const b64=typeof file.base64==='string'?file.base64:file.encoding==='base64-chunks-v1'?list(file.base64Chunks).join(''):'';if(!b64||b64.length>6*1024*1024)return '';return Buffer.from(b64,'base64').toString('utf8');}
function countStates(rows){const counts={};for(const r of list(rows)){const key=['applied','unchanged','held','uncertain','tested','verified'].includes(r?.state)?r.state:'other';counts[key]=(counts[key]||0)+1;}return counts;}
const safeKinds=new Set(['missing','split-missing','amount','date','product','unmapped','pending','pending-booking','booking','identity','note-match','held','denied','duplicate','ingauge-only','reversed','pm-holding']);
function safeReason(error){const message=String(error?.message||'');return /stale|complete|pagination|snapshot|same.*period|selected.*period/i.test(message)?'refresh_or_coverage_needed':/amount|currency|precision|cent/i.test(message)?'exact_amount_review_needed':/duplicate|Conflicting/i.test(message)?'conflicting_source_needed':'source_validation_needed';}
async function inspectSaved(db,{tag,hotel,now=Date.now()}={}){
 if(!/^ig[a-z0-9-]{6,70}$/.test(String(tag||''))||!/^[-\w]{1,80}$/.test(String(hotel||''))||db.hotelId!==hotel)throw Error('Invalid saved audit reference.');
 // Expose only get to this diagnostic implementation, even when the authenticated helper also supports writes.
 const get=path=>db.get(path);
 const job=await get('ingauge/jobs/'+tag);if(!job?.planJson)return {readOnly:true,status:'saved_job_missing'};
 let plan;try{plan=JSON.parse(job.planJson);}catch(_){return {readOnly:true,status:'saved_plan_unreadable'};}
 if(plan.hotelId!==hotel||!plan.binding)return {readOnly:true,status:'saved_hotel_mismatch'};
 const key=targetKey(plan.binding),snapshotId=job.verifiedSnapshotId||job.snapshotId||plan.snapshotId;
 const output={readOnly:true,status:'inspected',job:{state:['done','queued','running','error','stopped'].includes(job.state)?job.state:'other',mode:['snapshot','apply','discover'].includes(plan.mode)?plan.mode:'other',test:job.test===true,resultStates:countStates(job.results)},sources:{journal:'missing',reservations:'missing',activity:'not_loaded'},settings:{source:'defaults',browserLineOverrides:'not_available_to_cloud_inspection'}};
 if(!/^ig[a-z0-9-]{6,70}$/.test(String(snapshotId||'')))return {...output,status:'saved_snapshot_missing'};
 const s=await get('ingauge/snapshots/'+snapshotId);if(!s||s.hotelId!==hotel||!C.sameBinding(s.binding,plan.binding))return {...output,status:'saved_snapshot_mismatch'};
 for(const field of ['records','products','contributors'])s[field]=list(s[field]);
 const period=plan.period||{from:plan.from||s.from,to:plan.to||s.to};
 if(!C.day(period.from)||!C.day(period.to)||period.from>period.to)return {...output,status:'saved_period_invalid'};
 const month=period.from.slice(0,7);output.period=period;output.snapshot={complete:s.complete===true,paginationVerified:s.pagination?.verified===true,records:s.records.length,ageMinutes:Math.max(0,Math.round((now-Number(s.fetchedAt||0))/60000))};
 const context=await get('ingauge/targets/'+key+'/auditContext')||{};
 const savedChoices=await get('ingauge/journalChoices')||{};
 const choices=list(savedChoices).filter(v=>v?.binding&&C.sameBinding(v.binding,s.binding)&&typeof v.json==='string').sort((a,b)=>Number(b.at||0)-Number(a.at||0));
 let settings={};for(const item of choices)try{const value=JSON.parse(item.json);C.journalMapping(value);settings=value;output.settings.source='saved_shared_choices';break;}catch(_){}
 const journalCodes=C.journalMapping(settings);output.settings.codes=Object.entries(journalCodes).filter(([code])=>/^\d{1,10}$/.test(code)).map(([code,family])=>({code,family}));
 output.settings.selectedProductCount=Array.isArray(settings.productIds)?settings.productIds.length:null;output.settings.excludedPackageCount=Array.isArray(settings.excludedPackageCodes)?settings.excludedPackageCodes.length:0;
 let journal=null,reservations=null,coverageVerified=false;
 const base='ingauge/uploadedReports/'+uploadKey(key);
 for(const kind of ['journal','reservations']){const cached=await get(base+'/'+kind+'/'+month);if(!cached?.text||cached.targetKey&&cached.targetKey!==key||cached.month&&cached.month!==month)continue;try{if(kind==='journal')journal=M.parseJournal(cached.text);else reservations=M.parseReservations(cached.text);output.sources[kind]='saved_month_upload';}catch(_){output.sources[kind]='saved_upload_invalid';}}
 if(!journal||!reservations){
  const history=await get('operaScanHistory')||{};
  const candidates=Object.entries(history).filter(([scan,h])=>/^osc[a-z0-9]{8,60}$/.test(scan)&&['done','partial'].includes(h?.state)&&normalize(h.target?.auditHotelName||h.target?.name)===normalize(s.binding.property)).sort((a,b)=>Number(b[1].at||0)-Number(a[1].at||0)).slice(0,2);
  for(const [scan]of candidates){const result=await get('operaScanRuns/'+scan+'/result');if(!result||result.hotel!==hotel||!['done','partial'].includes(result.state))continue;const reports=list(result.reports);for(const kind of ['journal','reservations']){if(kind==='journal'&&journal||kind==='reservations'&&reservations)continue;const file=reports.find(f=>f.kind===kind&&f.state==='collected'&&f.period?.from===period.from&&f.period?.to===period.to),text=reportText(file);if(!text)continue;try{if(kind==='journal'){journal=M.parseJournal(text);coverageVerified=file.amountBasis==='NET';}else reservations=M.parseReservations(text);output.sources[kind]='matching_collected_scan';}catch(_){output.sources[kind]='collected_scan_invalid';}}
    output.sources.activity=reports.filter(f=>['changes-new','changes-update'].includes(f.kind)&&f.state==='collected').length===2?'two_reports_available_events_not_loaded':'not_loaded';if(journal&&reservations)break;}
 }
 if(!journal)return {...output,status:'journal_source_missing'};
 output.sources.journalRows=journal.rows.length;output.sources.reservationRows=reservations?.rows.length||0;output.sources.coverageVerified=coverageVerified;
 const scope=['all','manual','automatic'].includes(job.scope)?job.scope:'all',input={journal:journal.rows,reservations:reservations?.rows||[],snapshot:s,period,scope,coverageVerified,codeMapping:journalCodes,productIds:settings.productIds||null,excludedPackageCodes:settings.excludedPackageCodes||[],learnedStays:R.learnedStays?.(context.bookingLinks||{},s)||[],events:{},lineRules:{}};
 try{input.historyBookings=A.confirmed({choices:context.bookingLinks||{},rules:context.bookingRules||{},snapshot:s,period,journal:input.journal,reservations:input.reservations});}catch(_){}
 try{const totals=T.compare({...input,month,binding:s.binding,hotelId:hotel,dateOf:A.date,kind:C.kind,asOf:period.to});output.totals={currency:/^[A-Z]{3}$/.test(totals.currency)?totals.currency:'unknown',operaCents:totals.opera,acceptedCents:totals.approved,pendingCents:totals.pending,gapCents:totals.gap,screenshotGapMatches:totals.gap===112246,scope,products:totals.products.map(p=>({family:/^[A-Z]+$/.test(p.family)?p.family:'unknown',operaCents:p.opera,acceptedCents:p.approved,gapCents:p.opera-p.approved})),warnings:totals.warnings.map(w=>({kind:/^[\w-]+$/.test(w.key)?w.key:'other',count:w.count})),excludedRows:totals.excluded,bookingPackageRows:totals.withBooking?.count||0};}catch(error){output.totals={state:safeReason(error)};}
 try{const result=R.analyse(input);output.reconciliation={ready:result.ready===true,kinds:{},automaticProposalCount:0,heldProposalCount:0,automaticAcceptedDeltaCents:0};
  if(!result.ready){output.reconciliation.state=safeReason(Error(result.reason));return output;}
  const candidates=[];for(const item of result.cases){const kind=safeKinds.has(item.kind)?item.kind:'other',entry=output.reconciliation.kinds[kind]||{count:0,gapCents:0,reviewable:0};entry.count++;entry.gapCents+=Number.isSafeInteger(item.gapCents)?item.gapCents:0;if(item.canReview)entry.reviewable++;output.reconciliation.kinds[kind]=entry;if(!item.canReview)continue;try{candidates.push({op:R.proposal(item,s,period,{},Object.values(context.staff||{})),label:'Saved difference'});}catch(_){output.reconciliation.heldProposalCount++;}}
  const batch=E.collect({candidates,snapshot:s,period,scope,validate:op=>C.operationError(op,s,period)});output.reconciliation.automaticProposalCount=batch.operations.length;output.reconciliation.heldProposalCount+=batch.held.length;output.reconciliation.automaticAcceptedDeltaCents=batch.operations.reduce((sum,o)=>sum+R.approvedDelta(o,s),0);
 }catch(error){output.reconciliation={ready:false,state:safeReason(error)};}
 return output;
}
async function main(){const db=await connectDb(),result=await inspectSaved(db,{hotel:String(process.env.HOTELOPS_HOTEL||''),tag:String(process.env.TAG||'')});console.log('Saved audit diagnostic: '+JSON.stringify(result));}
if(require.main===module)main().catch(()=>{console.error('Saved audit inspection could not read the selected private source. No data was changed.');process.exitCode=1;});
module.exports={inspectSaved,targetKey,uploadKey,safeReason,reportText};
