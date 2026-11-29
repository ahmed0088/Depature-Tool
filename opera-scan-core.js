// Daily, read-only Opera scan contract. Financial audit evidence stays separate.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./opera-auto-core'):root.hoOperaAuto);if(typeof module==='object'&&module.exports)module.exports=api;else root.OperaScanCore=api;})(typeof window!=='undefined'?window:globalThis,function(A){
'use strict';
const KINDS=['departures','inhouse','arrivals'],LABELS={departures:'Departures',inhouse:'In house',arrivals:'Arrivals'},MAX_ROWS=600,MAX_AGE=30*60000;
const iso=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
const property=s=>/^[A-Z0-9]{3,8}$/.test(String(s||''));
const active=r=>!['done','partial','failed','cancelled'].includes(r?.state)&&Date.now()-Number(r?.at||0)<2*3600000;
function jobIssue(j,now=Date.now()){
 if(!j||j.v!==1||!/^osc[a-z0-9]{8,60}$/.test(j.tag||''))return 'The scan request is invalid. Start a new scan.';
 if(!A?.validateOperaUrl(j.target?.url).ok||!property(j.target?.property)||!j.hotel||!/^[\w-]{1,80}$/.test(j.hotel))return 'Choose this hotel’s Opera link and property code before scanning.';
 if(!Array.isArray(j.scopes)||!j.scopes.length||j.scopes.some(k=>!KINDS.includes(k))||new Set(j.scopes).size!==j.scopes.length)return 'Choose at least one supported daily list.';
 if(j.authMethod!==undefined&&!['code','push'].includes(j.authMethod))return 'Choose an authenticator code or phone approval.';
 if(j.bills!==undefined&&typeof j.bills!=='boolean')return 'Choose whether to read bills.';
 if(j.billLimit!==undefined&&(!Number.isInteger(j.billLimit)||j.billLimit<1||j.billLimit>100))return 'Choose between 1 and 100 bills per scan.';
 if(j.reports!==undefined&&(!Array.isArray(j.reports)||j.reports.some(k=>!['journal','reservations','changes','tax'].includes(k))||new Set(j.reports).size!==j.reports.length))return 'Choose supported report types.';
 if(j.journalCodes!==undefined&&(!Array.isArray(j.journalCodes)||j.journalCodes.length>50||j.journalCodes.some(c=>typeof c!=='string'||(!/^\d{1,10}$/.test(c)||Number(c)===0))||new Set(j.journalCodes).size!==j.journalCodes.length))return 'Use unique journal transaction codes, separated by commas (up to 50 codes).';
 if(j.period&&(j.period.from||j.period.to)&&(!iso(j.period.from)||!iso(j.period.to)||j.period.from>j.period.to))return 'Choose a valid report date range.';
 if(!Number.isFinite(j.at)||now-j.at>30*60000||j.at>now+60000)return 'This scan request has expired. Start a new scan.';
 return '';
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
return {KINDS,LABELS,MAX_ROWS,MAX_AGE,iso,property,active,jobIssue,reportTasks,reportGroupsComplete,coverage,importIssue,balanceCents,balanceReview,findings};
});
