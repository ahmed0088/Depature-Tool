// Daily, read-only Opera scan contract. Financial audit evidence stays separate.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./opera-auto-core'):root.hoOperaAuto);if(typeof module==='object'&&module.exports)module.exports=api;else root.OperaScanCore=api;})(typeof window!=='undefined'?window:globalThis,function(A){
'use strict';
const KINDS=['departures','inhouse','arrivals'],LABELS={departures:'Departures',inhouse:'In house',arrivals:'Arrivals'},MAX_ROWS=600,MAX_AGE=30*60000;
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const property=s=>/^[A-Z0-9]{3,8}$/.test(String(s||''));
const active=r=>!['done','partial','failed','cancelled'].includes(r?.state)&&Date.now()-Number(r?.at||0)<2*3600000;
function fnbPeriod(p){return !!p&&iso(p.from)&&iso(p.to)&&p.from<=p.to&&(Date.parse(p.to)-Date.parse(p.from))<=86400000;}
function fnbReportPeriod(request,businessDate,kind){
 if(!fnbPeriod(request)||!iso(businessDate))throw Error('The F&B dates or Opera business date could not be verified.');
 if(kind==='reservations')return {...request};
 if(kind!=='journal')throw Error('F&B reads only the Journal and Reservation Detail.');
 if(request.from>businessDate)return null;
 return {from:request.from,to:request.to>businessDate?businessDate:request.to};
}
function jobIssue(j,now=Date.now()){
 if(!j||j.v!==1||!/^osc[a-z0-9]{8,60}$/.test(j.tag||''))return 'The scan request is invalid. Start a new scan.';
 if(!A?.validateOperaUrl(j.target?.url).ok||!property(j.target?.property)||!j.hotel||!/^[\w-]{1,80}$/.test(j.hotel))return 'Choose this hotel’s Opera link and property code before scanning.';
 const scopes=j.reportOnly===true&&j.scopes==null?[]:j.scopes;
 if(j.reportOnly!==undefined&&typeof j.reportOnly!=='boolean')return 'Choose a supported scan section.';
 if(!Array.isArray(scopes)||scopes.some(k=>!KINDS.includes(k))||new Set(scopes).size!==scopes.length||j.reportOnly===true&&scopes.length)return 'Choose supported daily lists.';
 if(j.authMethod!==undefined&&!['code','push'].includes(j.authMethod))return 'Choose an authenticator code or phone approval.';
 if(j.reservationDays!==undefined&&(!Number.isInteger(j.reservationDays)||j.reservationDays<0||j.reservationDays>90))return 'Choose between 0 and 90 days of earlier reservations.';
 if(j.packages!==undefined&&typeof j.packages!=='boolean')return 'Choose whether to read reservation packages.';
 if(j.packageLimit!==undefined&&(!Number.isInteger(j.packageLimit)||j.packageLimit<1||j.packageLimit>20))return 'Choose between 1 and 20 package bookings per scan.';
 if(j.historyDays!==undefined&&(!Number.isInteger(j.historyDays)||j.historyDays<0||j.historyDays>365))return 'Choose between 0 and 365 days of earlier package history.';
 if(j.packages&&!scopes.includes('inhouse'))return 'Include In house when reading reservation packages.';
 if(j.bills!==undefined&&typeof j.bills!=='boolean')return 'Choose whether to read bills.';
 if(j.billLimit!==undefined&&(!Number.isInteger(j.billLimit)||j.billLimit<1||j.billLimit>100))return 'Choose between 1 and 100 bills per scan.';
 if(j.reports!==undefined&&(!Array.isArray(j.reports)||j.reports.some(k=>!['journal','reservations','changes','tax'].includes(k))||new Set(j.reports).size!==j.reports.length))return 'Choose supported report types.';
 if(j.purpose!==undefined&&(j.purpose!=='fnb'||j.reportOnly!==true||!fnbPeriod(j.period)||scopes.length||j.bills||j.packages||j.historyDays||j.reservationDays||j.journalCodes?.length||j.authMethod!=='push'||j.reports?.length!==2||!j.reports.includes('journal')||!j.reports.includes('reservations')))return 'F&B reads only the Journal and Reservation Detail for one or two consecutive dates.';
 if(!scopes.length&&!j.reports?.length)return 'Choose at least one daily list or report.';
 if(j.bills&&!scopes.includes('departures'))return 'Include Departures when reading departure bills.';
 if(j.journalCodes!==undefined&&(!Array.isArray(j.journalCodes)||j.journalCodes.length>50||j.journalCodes.some(c=>typeof c!=='string'||(!/^\d{1,10}$/.test(c)||Number(c)===0))||new Set(j.journalCodes).size!==j.journalCodes.length))return 'Use unique journal transaction codes, separated by commas (up to 50 codes).';
 if(j.journalAmountBasis!==undefined&&!['NET','GROSS'].includes(j.journalAmountBasis))return 'Choose Net Revenue or Gross Revenue for the journal.';
 if(j.period&&(j.period.from||j.period.to)&&(!iso(j.period.from)||!iso(j.period.to)||j.period.from>j.period.to))return 'Choose a valid report date range.';
 if(!Number.isFinite(j.at)||now-j.at>30*60000||j.at>now+60000)return 'This scan request has expired. Start a new scan.';
 return '';
}
function scanPlan(mode='full',settings={}){
 const c=settings,parts={full:{scopes:c.scopes||KINDS,reports:c.reports||[],bills:!!c.bills,packages:!!c.packages,view:'overview'},lists:{scopes:c.scopes||KINDS,reports:[],bills:!!c.bills,view:'lists'},balances:{scopes:['departures','inhouse'],reports:[],bills:false,view:'balances'},audit:{scopes:c.packages?['inhouse']:[],reports:['journal','reservations','changes'],bills:false,packages:!!c.packages,view:'reports'},packages:{scopes:['inhouse'],reports:[],bills:false,packages:true,view:'reports'}};
 for(const kind of ['journal','reservations','changes','tax'])parts[kind]={scopes:[],reports:[kind],bills:false,view:'reports'};
 const plan=parts[mode];if(!plan)throw Error('Choose a supported scan section.');return {...plan,scopes:[...plan.scopes],reports:[...plan.reports]};
}
function reportHeaderContext(screens,header,target){
 if(header?.reason||header?.property!==target.property||!iso(header?.businessDate))return {screens,businessDate:'',propertyName:'',reason:header?.reason||'The report hotel and business date could not be verified.'};
 return {businessDate:header.businessDate,propertyName:String(header.propertyName||'').trim(),screens:screens.map(s=>s.state==='complete'&&s.snapshot?.businessDate!==header.businessDate?{kind:s.kind,state:'partial',reason:'Opera changed its business date during the scan. Run this list again.'}:s)};
}
function activityPeriod(period,days=0){
 if(!iso(period?.from)||!iso(period?.to)||period.from>period.to||!Number.isInteger(days)||days<0||days>365)throw Error('The package history period is invalid.');
 const start=new Date(period.from+'T12:00:00Z');start.setUTCDate(start.getUTCDate()-days);return {from:start.toISOString().slice(0,10),to:period.to};
}
function auditReadiness(result,{requiredCodes=[],amountBasis='NET'}={}){
 const validBasis=['NET','GROSS'].includes(amountBasis),journalLabel=amountBasis==='GROSS'?'Gross journal':amountBasis==='NET'?'Net journal':'Journal';
 const checks=[],files=result?.reports||[],financial=files.find(f=>f.kind==='journal'&&f.state==='collected')?.period;
 const add=(key,label,ok,why)=>checks.push({key,label,ok:!!ok,why});
 add('hotel','Verified Opera hotel',property(result?.target?.property)&&iso(result?.businessDate),'A verified hotel and business date are required.');
 add('finished','Finished scan',['done','partial'].includes(result?.state),'Wait for this scan to finish.');
 add('period','Financial period',iso(financial?.from)&&iso(financial?.to)&&financial.from<=financial.to&&financial.to<=result?.businessDate,'Collect the journal for the selected period, ending by the Opera business date.');
 for(const [kind,label]of [['journal',journalLabel],['reservations','Reservation Detail'],['changes-new','New Reservation log'],['changes-update','Update Reservation log']]){
  const candidates=files.filter(f=>f.kind===kind&&f.state==='collected'),f=candidates[0];
  const valid=candidates.length===1&&Number.isSafeInteger(f.bytes)&&f.bytes>0&&iso(f.period?.from)&&iso(f.period?.to)&&financial&&f.period.from<=financial.from&&f.period.to>=financial.to&&(kind!=='journal'||validBasis&&f.amountBasis===amountBasis)&&(!kind.startsWith('changes')||f.activity===kind.slice(8));
  add(kind,label,valid,'Collect one completed '+label+' covering the financial period.'+(kind==='journal'?' Its verified amount basis must match the selected journal basis.':''));
 }
 const journal=files.find(f=>f.kind==='journal'&&f.state==='collected'),codes=journal?.codes;
 add('codes','Included transaction codes',!!journal&&(journal.codeScope==='all'||Array.isArray(codes)&&codes.length>0&&requiredCodes.every(c=>codes.includes(c))),'Collect all kept Package Audit transaction codes, or an explicitly verified full journal.');
 return {ready:checks.every(c=>c.ok),checks,period:financial||null,history:files.filter(f=>f.kind.startsWith('changes')&&f.state==='collected').map(f=>({kind:f.kind,period:f.period})),note:'Readiness verifies source coverage. Booking, posting and seller checks still decide each proposed change.'};
}
function savedResultIssue(result,active,hotel){
 const savedUrl=A.validateOperaUrl(result?.target?.url),activeUrl=A.validateOperaUrl(active?.target?.url);
 if(!result||!savedUrl.ok||!activeUrl.ok||result.tag!==active?.tag||result.hotel!==hotel||!result.target?.property||result.target.property!==active?.target?.property||savedUrl.url!==activeUrl.url)return 'The saved result does not match this exact scan, hotel and Opera connection.';
 if(!['done','partial','failed','cancelled'].includes(result.state))return 'The saved scan has not returned a final result yet.';
 if(!Number.isFinite(result.finishedAt)||result.finishedAt<Number(active.at||0)||result.finishedAt>Date.now()+60000)return 'The saved result has no valid completion time.';
 return '';
}
function mergeKnowledge(previous,result,readerMappings={},now=Date.now()){
 const old=previous?.property===result.target?.property?previous:{};
 const merge=(prior,items,key)=>{const out={...(prior||{})};for(const item of items||[]){const id=key(item),last=out[id]||{},ok=item.state==='complete'||item.state==='collected'||item.state==='read';out[id]={...last,latestState:item.state,lastAttemptAt:now,reason:item.reason||'',...(ok?{verifiedAt:now,businessDate:item.snapshot?.businessDate||result.businessDate||'',period:item.period||null,labels:item.inventory||last.labels||[]}:{} )};}return out;};
 const catalogue=new Map((old.packageCatalogue||[]).map(i=>[i.code,i]));
 for(const read of result.packages||[])for(const item of read.catalogue?.items||[])catalogue.set(item.code,{...item,lastSeenAt:now,source:'observed_available_definition'});
 return {version:675,at:now,property:result.target.property,screens:merge(old.screens,result.screens,s=>s.kind),reports:merge(old.reports,result.reports,r=>r.kind),packageCatalogue:[...catalogue.values()].slice(-500),packageCoverage:{at:now,read:(result.packages||[]).filter(p=>p.state==='read').length,requested:result.packageLimit||0,scope:'Sampled current reservations; not monthly revenue or seller proof'},readerMappings};
}
function reportTasks(reports=[]){return reports.flatMap(kind=>kind==='changes'?[{kind:'changes-new',group:'changes',activity:'new'},{kind:'changes-update',group:'changes',activity:'update'}]:[{kind,group:kind}]);}
function reportGroupsComplete(reports,files=[]){return reports.filter(group=>reportTasks([group]).every(task=>files.filter(f=>f.kind===task.kind&&f.state==='collected'&&(!task.activity||f.activity===task.activity)).length===1)).length;}
function coverage(s,target){
 if(!s||!KINDS.includes(s.kind))return 'The expected Opera list was not readable.';
 if(!property(s.prop)||s.prop!==target.property)return 'The Opera property could not be verified against the selected hotel.';
 if(!iso(s.businessDate)||s.date!==s.businessDate)return 'The Opera business date and daily list date could not be verified.';
 if(s.filtered)return 'Opera has search filters applied. Clear them before using a full daily scan.';
 if(!s.countKnown||!Number.isSafeInteger(s.total)||s.total<0)return 'Opera did not provide a reliable result count.';
 if(!Array.isArray(s.rows)||s.total>MAX_ROWS||s.rows.length!==s.total)return 'Only part of this list was read. Existing HotelOps data has been kept.';
 const keys=new Set();
 for(const r of s.rows){
  if(!r||!r.conf||!r.name)return 'A reservation has no unique confirmation or guest name. Review this list first.';
  const key=String(r.conf);if(keys.has(key))return 'A confirmation appears more than once. Review the source list first.';keys.add(key);
  if(s.kind==='departures'&&r.departure!==s.businessDate)return 'The departure list includes a different business date.';
  if(s.kind==='arrivals'&&r.arrival!==s.businessDate)return 'The arrival list includes a different business date.';
 }
 return '';
}
function importIssue(result,ctx,now=Date.now()){
 if(!result||!['done','partial'].includes(result.state))return 'Wait for this scan to finish.';
 if(result.hotel!==ctx.hotel||result.target?.property!==ctx.property||A.validateOperaUrl(result.target?.url).url!==A.validateOperaUrl(ctx.url).url)return 'These scan results belong to a different hotel or Opera link.';
 if(!Number.isFinite(result.finishedAt)||now-result.finishedAt>MAX_AGE||result.finishedAt>now+60000)return 'These results are out of date. Run a fresh scan.';
 const accepted=(result.screens||[]).filter(x=>x.state==='complete');
 if(!accepted.length)return 'No complete daily lists are ready to update.';
 if(accepted.some(x=>x.kind!==x.snapshot?.kind||coverage(x.snapshot,result.target)))return 'A list failed its hotel, date or completeness check. Run a fresh scan.';
 if(new Set(accepted.map(x=>x.kind)).size!==accepted.length||new Set(accepted.map(x=>x.snapshot.businessDate)).size!==1)return 'The scan spans conflicting lists or business dates. Run it again.';
 return '';
}
function balanceCents(value){
 if(typeof value!=='number'&&typeof value!=='string'||typeof value==='string'&&!/^-?\d+(?:\.\d{1,2})?$/.test(value.trim()))return null;
 const amount=Number(value),cents=Math.round(amount*100);
 return Number.isFinite(amount)&&Number.isSafeInteger(cents)&&Math.abs(amount*100-cents)<0.000001?cents:null;
}
function balanceReview(result,ctx,{minimum='',scope='guests',query='',now=Date.now()}={}){
 const empty={rows:[],totalCents:0,dueCents:0,conflicts:0,unknown:0,pmCount:0,warnings:[]},min=minimum===''?0:balanceCents(minimum);
 if(min===null||min<0)return {...empty,issue:'Enter a minimum of zero or more, with up to two decimal places.'};
 const issue=importIssue(result,ctx,now);if(issue)return {...empty,issue};
 const sources=(result.screens||[]).filter(s=>['departures','inhouse'].includes(s.kind)&&s.state==='complete');
 if(!sources.length)return {...empty,issue:'Include In house or Departures in a fresh scan to read balances.'};
 const warnings=['departures','inhouse'].filter(k=>!sources.some(s=>s.kind===k)).map(k=>LABELS[k]+' was not completely read. These amounts cover the verified lists only.');
 const day=sources[0].snapshot.businessDate,groups=new Map();
 for(const s of sources)for(const r of s.snapshot.rows){const conf=String(r.conf);if(!groups.has(conf))groups.set(conf,[]);groups.get(conf).push({...r,source:s.kind,cents:balanceCents(r.balance)});}
 // A visible folio can be partial: differing bill evidence holds a balance for
 // review rather than replacing the list with a guessed settled amount.
 for(const b of result.bills||[]){const conf=String(b.conf),s=b.snapshot,prior=groups.get(conf);if(!prior||b.state!=='read'||s?.prop!==result.target.property||s.businessDate!==day||s.rows?.length!==1||String(s.rows[0].conf)!==conf)continue;const cents=balanceCents(s.folio?.balance);if(cents!==null)prior.push({...prior[0],...s.rows[0],source:'bill',cents});}
 const candidates=[];let unknown=0,pmCount=0;
 for(const [conf,observed] of groups){
  const valid=observed.filter(r=>r.cents!==null),amounts=[...new Set(valid.map(r=>r.cents))].sort((a,b)=>a-b);
  if(!amounts.length){unknown++;continue;}if(amounts.at(-1)<=0)continue;
  const r=observed.find(r=>r.source==='inhouse')||observed[0],rooms=[...new Set(observed.map(r=>r.room).filter(Boolean))],pm=rooms.some(room=>/^\d+$/.test(room)&&Number(room)>=9000);
  if(pm)pmCount++;
  const dates=[...new Set(observed.map(r=>r.departure).filter(Boolean))],conflict=amounts.length>1;
  candidates.push({conf,room:r.room||'',name:r.name,arrival:r.arrival||'',departure:r.departure||'',sources:[...new Set(observed.map(r=>r.source))],amounts,cents:conflict?null:amounts[0],maxCents:amounts.at(-1),conflict,pm,dueToday:dates.length===1&&dates[0]===day,stayChanged:dates.length>1});
 }
 const q=String(query).trim().toLowerCase(),rows=candidates.filter(r=>r.maxCents>=min&&(scope==='pm'?r.pm:!r.pm&&(scope==='departures'?r.dueToday:scope==='inhouse'?r.sources.includes('inhouse'):true))&&(!q||[r.conf,r.room,r.name].join(' ').toLowerCase().includes(q))).sort((a,b)=>b.maxCents-a.maxCents||a.conf.localeCompare(b.conf));
 const stable=rows.filter(r=>!r.conflict),total=stable.reduce((sum,r)=>sum+r.cents,0),due=stable.filter(r=>r.dueToday).reduce((sum,r)=>sum+r.cents,0);
 return {issue:'',rows,minimumCents:min,totalCents:Number.isSafeInteger(total)?total:null,dueCents:Number.isSafeInteger(due)?due:null,conflicts:rows.filter(r=>r.conflict).length,unknown,pmCount,warnings,businessDate:day};
}
function balanceWorkbook(result,ctx,options={}){
 const review=balanceReview(result,ctx,options);if(review.issue)throw Error(review.issue);
 const scopeNames={guests:'Guest balances',departures:'Departures today',inhouse:'In-house guests',pm:'PM / holding accounts'},scope=Object.hasOwn(scopeNames,options.scope)?options.scope:'guests',hotel=String(result.target.name||result.hotel),readAt=new Date(result.finishedAt).toLocaleString('en-GB',{timeZone:'Asia/Dubai'}),generated=new Date(options.now??Date.now()).toLocaleString('en-GB',{timeZone:'Asia/Dubai'}),amount=c=>c===null?null:c/100;
 const styles=[{color:'243449',wrap:true},{bold:true,color:'FFFFFF',fill:'172033',size:18},{color:'52647A',fill:'EEF2F8',wrap:true},{bold:true,color:'FFFFFF',fill:'5145A6',wrap:true},{fill:'F4F6FA',wrap:true},{numFmtId:4,align:'right'},{fill:'F4F6FA',numFmtId:4,align:'right'},{bold:true,fill:'DCEDE8',color:'145345',numFmtId:4,wrap:true},{fill:'FFF1D6',color:'854D0E',wrap:true},{fill:'FFF1D6',color:'854D0E',numFmtId:4,wrap:true},{numFmtId:3,align:'right'},{fill:'F4F6FA',numFmtId:3,align:'right'},{fill:'FFF1D6',color:'854D0E',numFmtId:3,align:'right'}],sheets=[];
 const min=options.minimum===''||options.minimum===undefined?'All positive balances':'Minimum AED '+amount(review.minimumCents).toFixed(2),search=String(options.query||'').trim();
 function sheet(name,headers,data,cols,{total=null,conflicts=[],currency=()=>false}={}){
  const rows=[['HIGH BALANCES · '+name.toUpperCase()],[hotel+' · Opera '+result.target.property],['Business date '+review.businessDate+' · Read '+readAt+' Dubai'],[scopeNames[scope]+' · '+min+' · Search: '+(search||'none')],['Exported '+generated+' Dubai · Observed balances; check full billing and payment terms.'],headers,...data];if(total)rows.push(total);
  const end=String.fromCharCode(64+headers.length),conflictRows=new Set(conflicts.map(i=>i+6));
  sheets.push({name,rows,cols,freezeRows:6,filterRow:6,filterEnd:6+data.length,merges:[1,2,3,4,5].map(n=>'A'+n+':'+end+n),rowHeights:Object.fromEntries(rows.map((_,i)=>[i,i===0?34:i<5?28:i===5?32:40])),styleAt:(r,c)=>r===0?1:r<5?2:r===5?3:total&&r===rows.length-1?7:conflictRows.has(r)?(typeof rows[r][c]==='number'?(currency(r-6,c)?9:12):8):typeof rows[r][c]==='number'?(currency(r-6,c)?(r%2?6:5):(r%2?11:10)):(r%2?4:0)});
 }
 sheet('Summary',['Metric','Value','Explanation'],[
  ['Bookings shown',review.rows.length,'Matches the selected minimum, view and search.'],
  ['Balance shown · AED',amount(review.totalCents),'Only non-conflicting balances; each confirmation is counted once.'],
  ['Departing today · AED',amount(review.dueCents),'Subset of shown balances with a consistent departure on the business date.'],
  ['Conflicting bookings',review.conflicts,'Shown in the detail sheet with blank balance cells; excluded from totals.'],
  ['Unread source balances',review.unknown,'All source bookings without a readable amount; unknown does not mean zero.'],
  ['PM accounts in sources',review.pmCount,'Holding accounts are separate from guest totals; choose the PM view to export them.'],
  ['Scope',scopeNames[scope],'Balances are observations, not confirmed amounts to collect.'],
  ['Minimum · AED',amount(review.minimumCents),min],['Search',search||'None','Applied to the room, confirmation and guest.'],
  ['Stay amount check','Not performed','Full stay amounts, routing, payments and approved credit need billing review.']
 ],[30,26,88],{currency:(r,c)=>c===1&&[1,2,7].includes(r)});
 const headers=['#','Room','Confirmation','Guest','Arrival','Departure','Balance · AED','Observed amounts · AED','Departing today','Sources','Status','Next check'];
 const rows=review.rows.map((r,i)=>[i+1,String(r.room),String(r.conf),r.name,r.arrival,r.departure,amount(r.cents),r.amounts.map(c=>(c/100).toFixed(2)).join(' / '),r.dueToday?'Yes':'No',r.sources.map(k=>k==='bill'?'Scanned bill':LABELS[k]).join(' + '),r.conflict?'Conflicting readings':r.stayChanged?'Departure changed':r.pm?'PM holding account':'Review billing',r.conflict?'Run a fresh scan and check the full bill.':r.stayChanged?'Refresh the booking; departure changed between lists.':r.pm?'Verify the owning bill before settlement.':'Check payments, deposits, routing and approved credit before requesting payment.']);
 const total=['Total · non-conflicting shown','','','','','',amount(review.totalCents),'Conflicts excluded: '+review.conflicts];
 sheet('High balances',headers,rows,[7,12,22,30,15,15,19,28,20,30,24,70],{total,currency:(_r,c)=>c===6,conflicts:review.rows.map((r,i)=>r.conflict?i:-1).filter(i=>i>=0)});
 const checks=review.warnings.map(text=>['Coverage','Needs checking',text]);
 for(const kind of ['departures','inhouse']){const s=result.screens?.find(s=>s.kind===kind),valid=s?.state==='complete'&&!coverage(s.snapshot,result.target);checks.push([LABELS[kind],valid?s.snapshot.total+' reservations verified':s?.state||'Not read',valid?'Complete list for '+s.snapshot.businessDate:s?.reason||'Not included in this scan.']);}
 if(review.unknown)checks.push(['Unread amounts',review.unknown,'These source bookings are excluded from monetary totals.']);
 if(review.conflicts)checks.push(['Conflicting amounts',review.conflicts,'Do not sum both readings or assume either reading is final.']);
 if(review.pmCount)checks.push(['PM separation',review.pmCount,'PM rooms 9000 and above are separate from guest balances.']);
 checks.push(['Report basis','Observed balances','Only the displayed filtered rows are exported. No posting or payment has been changed.']);
 sheet('Checks and coverage',['Check','Result','Explanation'],checks,[30,30,88]);
 return {filename:'High_balances_'+result.target.property+'_'+review.businessDate+'_'+scope+'.xlsx',sheets,styles,review};
}
function findings(screens,board=[]){
 const snaps={};for(const s of screens||[])if(s.state==='complete'&&s.snapshot)snaps[s.kind]=s.snapshot;
 const due=new Map(),departures=new Set((snaps.departures?.rows||[]).map(r=>String(r.conf))),inhouse=new Set((snaps.inhouse?.rows||[]).map(r=>String(r.conf)));
 for(const b of board)if(b.conf&&['due','late','na','dnd'].includes(b.status)&&!due.has(String(b.conf)))due.set(String(b.conf),b);
 const out=[],add=(type,r,why,go)=>out.push({type,room:r.room||'',conf:r.conf||'',name:r.name||'',why,go});
 for(const r of snaps.departures?.rows||[])if(Number(r.balance)>0)add('balance',r,'Opera shows an open balance of '+Number(r.balance).toFixed(2)+'. Check the bill before checkout.','departures');
 for(const r of snaps.inhouse?.rows||[]){
  const b=r.conf?due.get(String(r.conf)):null;
  if(b&&r.departure>snaps.inhouse.businessDate)add('extension',r,'This same confirmation is still in house with departure '+r.departure+'. Review the departure board.','departures');
  if(!r.email)add('email',r,'No email was visible in the scanned list. Open the guest profile to verify it.','purpose');
  if(!r.nat)add('nationality',r,'No nationality was visible in the scanned list. This does not prove the profile is empty.','immig');
 }
 if(snaps.departures)for(const b of board.filter(b=>['due','late','na','dnd'].includes(b.status)))if(b.conf&&!departures.has(String(b.conf))&&!inhouse.has(String(b.conf)))add('check',b,'Not on the complete daily Departures list. Absence alone does not confirm checkout or extension.','departures');
 return out;
}
// ── saved authenticator key (RFC 6238 TOTP: SHA-1, 6 digits, 30 s) ──
// The setup key stays on the device; only the current six-digit code is ever sent to a run.
function b32dec(s){const A='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';const out=[];for(const c of String(s).toUpperCase().replace(/[\s=-]/g,'')){const v=A.indexOf(c);if(v<0)throw Error('bad key');bits+=v.toString(2).padStart(5,'0');}for(let i=0;i+8<=bits.length;i+=8)out.push(parseInt(bits.slice(i,i+8),2));return out;}
function sha1(bytes){
 let h0=0x67452301,h1=0xEFCDAB89,h2=0x98BADCFE,h3=0x10325476,h4=0xC3D2E1F0;
 const msg=bytes.slice(),ml=bytes.length*8;msg.push(0x80);
 while(msg.length%64!==56)msg.push(0);
 msg.push(0,0,0,0,(ml>>>24)&255,(ml>>>16)&255,(ml>>>8)&255,ml&255);
 const w=new Array(80);
 for(let b=0;b<msg.length;b+=64){
  for(let i=0;i<16;i++)w[i]=(msg[b+i*4]<<24)|(msg[b+i*4+1]<<16)|(msg[b+i*4+2]<<8)|msg[b+i*4+3];
  for(let i=16;i<80;i++){const x=w[i-3]^w[i-8]^w[i-14]^w[i-16];w[i]=(x<<1)|(x>>>31);}
  let a=h0,b1=h1,c=h2,d=h3,e=h4;
  for(let i=0;i<80;i++){
   let f,k;
   if(i<20){f=(b1&c)|(~b1&d);k=0x5A827999;}else if(i<40){f=b1^c^d;k=0x6ED9EBA1;}else if(i<60){f=(b1&c)|(b1&d)|(c&d);k=0x8F1BBCDC;}else{f=b1^c^d;k=0xCA62C1D6;}
   const t=(((a<<5)|(a>>>27))+f+e+k+w[i])|0;e=d;d=c;c=(b1<<30)|(b1>>>2);b1=a;a=t;
  }
  h0=(h0+a)|0;h1=(h1+b1)|0;h2=(h2+c)|0;h3=(h3+d)|0;h4=(h4+e)|0;
 }
 const out=[];for(const h of [h0,h1,h2,h3,h4])out.push((h>>>24)&255,(h>>>16)&255,(h>>>8)&255,h&255);return out;
}
function hmacSha1(key,msg){let k=key.length>64?sha1(key):key.slice();while(k.length<64)k.push(0);const o=k.map(x=>x^0x5c),i=k.map(x=>x^0x36);return sha1(o.concat(sha1(i.concat(msg))));}
function totpCode(secret,nowMs=Date.now()){
 const key=b32dec(secret),ctr=Math.floor(nowMs/30000),msg=[0,0,0,0,(ctr>>>24)&255,(ctr>>>16)&255,(ctr>>>8)&255,ctr&255];
 const h=hmacSha1(key,msg),o=h[19]&15;
 return String((((h[o]&0x7f)<<24)|(h[o+1]<<16)|(h[o+2]<<8)|h[o+3])%1000000).padStart(6,'0');
}
function parseOtpKey(input){
 let s=String(input||'').trim();
 const uri=s.match(/^otpauth:\/\/totp\/[^?]*(\?.*)?$/i);
 if(uri)s=new URLSearchParams(uri[1]||'').get('secret')||'';
 s=s.toUpperCase().replace(/[\s=-]/g,'');
 if(!s)throw Error('Paste the authenticator setup key first.');
 if(/[^A-Z2-7]/.test(s))throw Error('This is not an authenticator setup key. Copy the letters Microsoft shows (A to Z and 2 to 7 only).');
 if(b32dec(s).length<10)throw Error('This key looks too short. Copy the full setup key from Microsoft.');
 return s;
}
// Never send a code in its last 10 seconds, and never the same code twice: wait for the next one.
function freshCode(secret,previous,nowMs=Date.now()){
 const remaining=30000-(nowMs%30000),code=totpCode(secret,nowMs);
 if(remaining<=10000||code===previous)return {code:'',waitMs:remaining+200};
 return {code,waitMs:0};
}
return {KINDS,LABELS,MAX_ROWS,MAX_AGE,iso,property,active,fnbPeriod,fnbReportPeriod,jobIssue,scanPlan,reportHeaderContext,activityPeriod,auditReadiness,savedResultIssue,mergeKnowledge,reportTasks,reportGroupsComplete,coverage,importIssue,balanceCents,balanceReview,balanceWorkbook,findings,b32dec,sha1,hmacSha1,totpCode,parseOtpKey,freshCode};
});
