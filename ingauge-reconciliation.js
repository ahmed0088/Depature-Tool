// Read-only Opera/IN-Gauge reconciliation. Proposals require an explicit review before a financial run.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ingauge-audit-core.js'):root.InGaugeAuditCore,typeof module==='object'&&module.exports?require('./ingauge-monthly-assistant.js'):root.InGaugeMonthlyAssistant);if(typeof module==='object'&&module.exports)module.exports=api;else root.InGaugeReconciliation=api;})(typeof window!=='undefined'?window:globalThis,function(C,A){
 'use strict';
 const labels={EC:'Early check-in',LC:'Late checkout',BB:'Breakfast',ROOM:'Room upselling',DIN:'Dinner',LUNCH:'Lunch',HB:'Half board',FB:'Full board'},active=new Set(['CKIN','CKOT','DUEIN','DUEOUT','DUOT']);
 const text=v=>String(v??'').trim(),room=v=>text(v).replace(/^0+(?=\d)/,''),norm=v=>text(v).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\b(MR|MRS|MS|MISS|DR|MSTR|MASTER|PROF)\b/g,' ').match(/[A-Z]+/g)?.sort().join(' ')||'';
 function reportDate(value){
  const iso=C.day(value);if(iso)return iso;
  const match=text(value).match(/^(\d{1,2})[-/.]([A-Za-z]{3}|\d{1,2})[-/.](\d{2}|\d{4})$/);if(!match)return '';
  const month=/^\d+$/.test(match[2])?Number(match[2]):['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'].indexOf(match[2].toUpperCase())+1;
  return C.day((match[3].length===2?'20'+match[3]:match[3])+'-'+String(month).padStart(2,'0')+'-'+match[1].padStart(2,'0'));
 }
 const amount=v=>C.cents(text(v)||'0'),key=(...v)=>JSON.stringify(v),unique=rows=>[...new Map(rows.map(r=>[r.conf,r])).values()];
 const sum=(rows,field)=>rows.reduce((n,r)=>{const next=n+r[field];if(!Number.isSafeInteger(next))throw Error('The reconciliation total is outside the supported range.');return next;},0);
 function learnedStays(links,s){
  if(!s?.binding)return [];const out=[];
  for(const [tx,p] of Object.entries(links||{}))try{
   if(p?.schema!==1||p.verified!==true||p.transaction!==tx||!/^\d{1,24}$/.test(String(p.confirmation))||!C.sameBinding(p.binding,s.binding)||p.hotelId&&p.hotelId!==s.hotelId||!C.day(p.arrival)||!C.day(p.departure)||p.arrival>p.departure)continue;
   const raw=JSON.parse(p.sourceSignature);if(text(raw.TRX_NO)!==tx||!room(raw.ROOM)||!norm(raw.GUEST_FULL_NAME)||reportDate(raw.BUSINESS_DATE)!==p.day||p.day<p.arrival||p.day>p.departure)continue;
   out.push({...p,tx,room:raw.ROOM,guest:raw.GUEST_FULL_NAME,confirmation:String(p.confirmation)});
  }catch(_){}return out;
 }
 // Sales posted in the last days may not have reached IN-Gauge yet: lag window = today + N previous days (default 1).
function lagWindow(input){let v=input&&input.lagDays;if(!Number.isFinite(v)){try{v=Number(localStorage.getItem('ho_lag_days'));if(localStorage.getItem('ho_lag_days')===null)v=NaN;}catch(_){v=NaN;}}return Number.isFinite(v)?Math.max(0,Math.min(7,Math.round(v))):0;}
function recentStart(input,lag){const t=new Date(Number.isFinite(input&&input.asOf)?input.asOf:Date.now());t.setDate(t.getDate()-lag);const z=n=>String(n).padStart(2,'0');return t.getFullYear()+'-'+z(t.getMonth()+1)+'-'+z(t.getDate());}
function analyse(input){
  const {journal=[],reservations=[],snapshot:s,period,scope='all',breakfastCode='2090',codeMapping,productIds=null,excludedPackageCodes=[],mapping={}}=input||{};
  if(!s?.complete||s.invalidatedAt||!Number.isFinite(s.fetchedAt)||Date.now()-s.fetchedAt>21600000||!s.pagination?.verified||s.pagination.total!==s.records?.length||s.pagination.read!==s.records?.length)return {ready:false,reason:'Refresh the complete IN-Gauge snapshot before reviewing corrections.',cases:[]};
  if(!C.withinPeriod(period?.from,period)||!C.withinPeriod(period?.to,period)||!C.withinPeriod(period.from,s)||!C.withinPeriod(period.to,s))return {ready:false,reason:'Fetch IN-Gauge for the same selected posting period before reviewing corrections.',cases:[]};
  if(!['all','manual','automatic'].includes(scope))throw Error('Choose a valid reconciliation scope.');
  const map={...C.journalMapping({breakfastCode,codeMapping}),...mapping},products=new Map(s.products.map(p=>[String(p.id),p])),families=new Map(s.products.map(p=>[String(p.id),C.kind(p.name)||C.kind(p.code)||map[String(p.code||'')]]));
  const family=r=>C.kind(r.product)||families.get(String(r.productId))||'',sourceIndex=new Map(),confRecords=new Map(),unknownByDay=new Map(),allByConfFamily=new Map(),recordsByTransaction=new Map();
  for(const r of reservations){const name=norm(r.FULL_NAME),a=reportDate(r.TRUNC_BEGIN),d=reportDate(r.TRUNC_END),conf=text(r.CONFIRMATION_NO);if(!name||!/^\d+$/.test(conf)||!a||!d||!active.has(text(r.SHORT_RESV_STATUS)))continue;const row={conf,name,room:room(r.ROOM_NO||r.DISP_ROOM_NO),arrival:a,departure:d,roomType:text(r.ROOM_CATEGORY_LABEL)};if(!sourceIndex.has(name))sourceIndex.set(name,[]);sourceIndex.get(name).push(row);}
  for(const r of s.records){
   if(String(r.propertyId)!==String(s.binding.propertyId)||String(r.departmentId)!==String(s.binding.departmentId))throw Error('A saved record belongs to another hotel or department.');
   if((!productIds||productIds.includes(String(r.productId)))&&C.withinPeriod(r.businessDate,period)&&C.scopeAllows(scope,C.saleCategory(r))&&(C.isRevenueStatus(r.status)||r.status==='PENDING')&&!Number.isSafeInteger(C.reportingRecord(r).totalCents))return {ready:false,reason:C.recordAmountIssue(r),cases:[]};
   for(const tx of C.journalIds(r.memo)){if(!recordsByTransaction.has(tx))recordsByTransaction.set(tx,[]);recordsByTransaction.get(tx).push(r);}
   const f=family(r),k=key(text(r.confirmation),f);if(!allByConfFamily.has(k))allByConfFamily.set(k,[]);allByConfFamily.get(k).push(r);
   if(productIds&&!productIds.includes(String(r.productId)))continue;
   if(!C.withinPeriod(r.businessDate,period)||!C.scopeAllows(scope,C.saleCategory(r)))continue;
   if(!f){const u=key(text(r.confirmation),r.businessDate);if(!unknownByDay.has(u))unknownByDay.set(u,[]);unknownByDay.get(u).push(r);}
   const k2=key(text(r.confirmation),f,r.businessDate);if(!confRecords.has(k2))confRecords.set(k2,[]);confRecords.get(k2).push(r);
  }
  // Plain-language reason a posting has no single booking (read only, from the reports already loaded).
  const inactiveByName=new Map();for(const r of reservations){const name=norm(r.FULL_NAME),st=text(r.SHORT_RESV_STATUS);if(name&&!active.has(st)){if(!inactiveByName.has(name))inactiveByName.set(name,new Set());inactiveByName.get(name).add(st||'no status');}}
  const stayRows=[].concat(...sourceIndex.values()),diagnose=p=>{
   const day=p.day,rm=room(p.room),mine=sourceIndex.get(norm(p.guest))||[],cover=mine.filter(r=>r.arrival<=day&&day<=r.departure);
   const arr=stayRows.map(r=>r.arrival).sort(),rep=arr.length?' Loaded Reservation Detail: '+stayRows.length+' stays, earliest arrival '+arr[0]+'.':' No stays loaded.';
   if(mine.length&&!cover.length)return 'Guest found, but no stay covers '+day+' (stays: '+mine.slice(0,3).map(r=>r.arrival+' to '+r.departure).join(', ')+'). The reservation may be outside the loaded report window.'+rep;
   if(cover.length&&!cover.some(r=>r.room===rm))return 'Guest found on '+day+' in room '+[...new Set(cover.map(r=>r.room))].join('/')+', not room '+rm+'. Check room moves or billing routing.';
   if(cover.length>1)return cover.length+' stays of this guest cover '+day+' in this room. Pick the right confirmation.';
   if(inactiveByName.has(norm(p.guest)))return 'Guest only appears with a reservation status that is not counted ('+[...inactiveByName.get(norm(p.guest))].join(', ')+').';
   const sameRoom=stayRows.filter(r=>r.room===rm&&r.arrival<=day&&day<=r.departure);
   if(sameRoom.length)return 'Room '+rm+' has a booking on '+day+' under a different name ('+sameRoom.slice(0,2).map(r=>r.name).join(', ')+'). Check the guest name on the bill.';
   return 'Neither this guest nor room '+rm+' appears in the loaded reservation report for '+day+'. The stay is probably outside the report window or already checked out.'+rep;};
  const lagDays=lagWindow(input),recentFrom=recentStart(input,lagDays),recent=[],seenRecent=new Set();
  const upsCodes=C.upsellDefaultCodes(journal,period,reportDate,s.settings.currency),packageScope=C.packageCodeScope(excludedPackageCodes),groups=new Map(),unresolved=[],seen=new Map(),ignoredPostings=[],linkedPostings=[],linkedTx=C.linkedTransactions(journal,input.lineRules);let excluded=0,withBooking=0;
  for(const j of journal){
   const day=reportDate(j.BUSINESS_DATE),f=map[text(j.TRX_CODE)],automatic=/\[NA\s+Pkgs\./i.test(text(j.REFERENCE)+' '+text(j.REMARK));if((input.lineRules?.[C.lineInfo(j).key]==='ignore'||!input.lineRules?.[C.lineInfo(j).key]&&packageScope.excluded(j))||!C.withinPeriod(day,period)||!labels[f]||scope!=='all'&&(scope==='automatic')!==automatic){excluded++;continue;}
   const dec0=C.lineDecision(j,'',input.events,input.lineRules,{upsOnly:upsCodes.has(text(j.TRX_CODE))});if(dec0.ignore){if(dec0.postingIgnored){const d0=amount(j.CASHIER_DEBIT),c0=amount(j.CASHIER_CREDIT);ignoredPostings.push({id:text(j.TRX_NO),code:text(j.TRX_CODE),day,room:text(j.ROOM),guest:text(j.GUEST_FULL_NAME),cents:d0!==null&&c0!==null?d0-c0:0,currency:text(j.CURRENCY1).toUpperCase()});}withBooking++;continue;}
   const tx=text(j.TRX_NO),debit=amount(j.CASHIER_DEBIT),credit=amount(j.CASHIER_CREDIT);if(!/^\d+$/.test(tx)||debit===null||credit===null)throw Error('An Opera posting has no valid transaction ID or amount.');
   if(linkedTx.has(tx)){linkedPostings.push({id:tx,code:text(j.TRX_CODE),day,room:text(j.ROOM),guest:text(j.GUEST_FULL_NAME),cents:debit-credit,currency:text(j.CURRENCY1).toUpperCase(),partner:String(input.lineRules['trx:'+tx]||'').slice(5)});continue;}
   if(day>=recentFrom&&!recordsByTransaction.has(tx)){if(!seenRecent.has(tx)){seenRecent.add(tx);recent.push({id:tx,code:text(j.TRX_CODE),day,room:text(j.ROOM),guest:text(j.GUEST_FULL_NAME),cents:debit-credit,currency:text(j.CURRENCY1).toUpperCase()});}continue;}
   const signature=C.stable(j);if(seen.has(tx)){if(seen.get(tx)!==signature)throw Error('Conflicting copies of an Opera transaction.');continue;}seen.set(tx,signature);
   const note=[...new Set([text(j.REFERENCE),text(j.REMARK)].filter(Boolean))].join(' | '),rooms=new Set([room(j.ROOM)]);
   for(const m of note.matchAll(/#\s*(\d+)\s*(?:=>|→|->)[^#\[\]]*#\s*(\d+)/g))if([room(m[1]),room(m[2])].includes(room(j.ROOM))){rooms.add(room(m[1]));rooms.add(room(m[2]));}
   const rows=(sourceIndex.get(norm(j.GUEST_FULL_NAME))||[]).filter(r=>rooms.has(r.room)&&r.arrival<=day&&day<=r.departure),explicit=text(j.CONFIRMATION_NO||j.CONFIRMATION_NUMBER);
   let candidates=unique(rows),basis=rooms.size>1?'Exact guest, routed billing room and stay':'Exact guest, room and stay';
   if(explicit)candidates=candidates.filter(r=>r.conf===explicit);
   if(candidates.length>1&&automatic&&['BB','ROOM','DIN','HB','FB'].includes(f)){const nights=unique(rows.filter(r=>day<r.departure));if(nights.length===1){candidates=nights;basis='Automatic night posting: exact guest/room and arrival ≤ posting date < departure';}}
   if(candidates.length>1&&!explicit&&Array.isArray(input.learnedStays)){const hints=learnedStays(Object.fromEntries(input.learnedStays.map(x=>[x?.transaction,x])),s),hit=[...new Set(hints.filter(x=>x&&x.verified===true&&C.sameBinding(x.binding,s.binding)&&x.sourceSignature&&room(x.room)===room(j.ROOM)&&norm(x.guest)===norm(j.GUEST_FULL_NAME)&&x.arrival<=day&&day<=x.departure&&candidates.some(c=>c.conf===String(x.confirmation)&&c.arrival===x.arrival&&c.departure===x.departure)).map(x=>String(x.confirmation)))];if(hit.length===1){candidates=candidates.filter(c=>c.conf===hit[0]);basis='Learned from your earlier choice: same guest and room inside the stay of confirmation '+hit[0];}}
   const pm=C.pmOwner(j,reservations,s,reportDate);if(pm){candidates=pm.confirmation?[{conf:pm.confirmation,arrival:pm.arrival,departure:pm.departure,room:pm.room,roomType:pm.roomType}]:[];basis=pm.reason;}
   const historical=!pm&&A?.booking(input.historyBookings,j,s,reportDate);
   if(historical&&(!explicit||explicit===historical.confirmation)){if(historical.kind==='reviewer-confirmed'){candidates=[{conf:historical.confirmation,arrival:historical.arrival,departure:historical.departure,room:room(j.ROOM),roomType:''}];basis='Confirmation supplied and verified by the reviewer for this exact Opera posting';}else{const live=s.records.find(r=>r.id===historical.recordId),product=s.products.find(p=>p.id===live.productId);if((C.kind(live.product)||C.kind(product?.name)||C.kind(product?.code))===f){candidates=[{conf:historical.confirmation,arrival:historical.arrival,departure:historical.departure,room:room(j.ROOM),roomType:''}];basis='Previously verified bill link; current IN-Gauge record still matches the saved review';}}}
   const verified=[input.reviewedBooking,...(input.reviewedBookings||[])].filter(Boolean).find(b=>b.transaction===tx);
   if(verified?.transaction===tx){
    if(verified.schema!==1||verified.verified!==true||verified.snapshotId!==s.id||!C.sameBinding(verified.binding,s.binding)||C.stable(verified.period)!==C.stable(period)||verified.sourceSignature!==signature||!/^\d{1,24}$/.test(verified.confirmation)||!C.day(verified.arrival)||!C.day(verified.departure)||verified.arrival>verified.departure||explicit&&explicit!==verified.confirmation)throw Error('The booking evidence changed. Check the confirmation against the current Opera posting again.');
    candidates=[{conf:verified.confirmation,arrival:verified.arrival,departure:verified.departure,room:room(j.ROOM),roomType:verified.roomType||''}];basis='Reviewer verified confirmation '+verified.confirmation+' against the Opera bill; posting date retained. Stay '+verified.arrival+' → '+verified.departure;
   }
   const post={id:tx,code:text(j.TRX_CODE),day,family:f,cents:debit-credit,currency:text(j.CURRENCY1).toUpperCase(),automatic,note,room:pm?.room||text(j.ROOM),...(pm?{pmHolding:true,pmRoom:pm.pmRoom}:{}),guest:text(j.GUEST_FULL_NAME),cashier:text(j.CASHIER_NAME),login:text(j.USER_NAME||j.INSERT_USER),sourceLine:j.line||'',candidates:candidates.map(r=>r.conf),basis};
   if(candidates.length!==1){unresolved.push(post);continue;}
   post.conf=candidates[0].conf;post.arrival=candidates[0].arrival;post.departure=candidates[0].departure;post.sourceSignature=signature;const roomTypes=[...new Set((verified?.transaction===tx?candidates:rows.filter(r=>r.conf===post.conf)).map(r=>r.roomType).filter(Boolean))];if(roomTypes.length===1)post.roomType=roomTypes[0];const packageCode=note.match(/\[NA\s+Pkgs\.([^\]]+)/i)?.[1]||'';
   post.logEvidence=(input.events?.[post.conf]||[]).filter(e=>e.code===packageCode&&(!e.from||reportDate(e.from)&&reportDate(e.from)<=day)&&(!e.to||day<=reportDate(e.to))).slice().sort((a,b)=>Number(b.ts)-Number(a.ts)).slice(0,3).map(e=>({action:e.action,code:e.code,price:e.price,user:e.user,from:e.from,to:e.to}));if(C.lineDecision(j,post.conf,input.events,input.lineRules,{upsOnly:upsCodes.has(text(j.TRX_CODE))}).ignore){withBooking++;continue;}const k=key(post.conf,f,day);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(post);
  }
  const cases=[],consumed=new Set(),onceGroups=new Map();
  const make=(kind,posts,records,reason,how,extras={})=>{const conf=extras.confirmation??posts[0]?.conf??'',approved=records.filter(r=>C.isRevenueStatus(r.status)).map(C.reportingRecord),pending=records.filter(r=>r.status==='PENDING').map(C.reportingRecord),source=sum(posts,'cents'),item={key:'money-'+kind+'-'+(posts.length?posts.map(p=>p.id):records.map(r=>'r'+r.id)).sort().join('-'),kind,confirmation:conf,family:posts[0]?.family||'',product:labels[posts[0]?.family]||'Sale',from:posts.map(p=>p.day).sort()[0],to:posts.map(p=>p.day).sort().at(-1),journalCents:source,approvedCents:sum(approved,'totalCents'),pendingCents:sum(pending,'totalCents'),gapCents:source-sum(approved,'totalCents'),posts,records:records.map(sourceRecord=>{const r=C.reportingRecord(sourceRecord);return {id:r.id,confirmation:r.confirmation,day:r.businessDate,product:r.product,seller:r.seller,status:r.status,cents:r.totalCents,contributorId:r.contributorId};}),reason,how,...extras};if(records.some(r=>!Number.isSafeInteger(r.unitCents)||!Number.isSafeInteger(r.totalCents))){item.canReview=false;item.reason+=' The original API amount has precision that requires an exact amount review.';item.how='Reports display currency precision. Verify the original charge in IN-Gauge before changing this entry; no automatic amount rounding is submitted.';}cases.push(item);return item;};
  for(const [k,posts] of groups){if(['EC','LC'].includes(posts[0].family)){const b=key(posts[0].conf,posts[0].family);if(!onceGroups.has(b))onceGroups.set(b,[]);onceGroups.get(b).push(...posts);}}
  for(const [k,posts] of onceGroups){
   if(posts.some(p=>(recordsByTransaction.get(p.id)||[]).some(r=>r.confirmation!==p.conf||family(r)!==p.family)))continue;
   if(posts.length!==1||posts.some(p=>p.cents<=0||p.currency!==text(s.settings.currency).toUpperCase()))continue;const p=posts[0],all=(allByConfFamily.get(k)||[]).filter(r=>!productIds||productIds.includes(String(r.productId))),records=all.filter(r=>C.withinPeriod(r.businessDate,period)&&C.scopeAllows(scope,C.saleCategory(r))&&(C.isRevenueStatus(r.status)||['PENDING','DENIED'].includes(r.status)));
   const settled=records.filter(r=>C.isRevenueStatus(r.status));if(records.length>1&&settled.length===1&&records.every(r=>C.isRevenueStatus(r.status)||r.status==='DENIED')&&settled[0].totalCents===p.cents&&settled[0].businessDate===p.day){consumed.add(key(p.conf,p.family,p.day));continue;}
   const outside=all.filter(r=>!C.withinPeriod(r.businessDate,period)&&!['PURGED','DELETED'].includes(r.status));
   if(outside.length&&(records.length!==1||records[0].businessDate!==p.day||records[0].totalCents!==p.cents||!C.isRevenueStatus(records[0].status))){make('held',posts,records,'This one-off fee also has an existing request outside the selected posting period.','Verify the current charge against its history. Older completed entries must not be edited or duplicated from this period.',{canReview:false});consumed.add(key(p.conf,p.family,p.day));continue;}
   if(records.length>1){make('duplicate',posts,records,'This one-off fee has one Opera posting and several approved/reviewed/pending IN-Gauge entries.','Check the guest bill. Choose one entry to keep at the posted amount; review each extra entry before denying it.',{canReview:true});consumed.add(key(p.conf,p.family,p.day));}
   else if(records.length===1&&records[0].businessDate!==p.day){make('date',posts,records,'The same one-off fee exists under another business date.','Review the posting date and amount on the existing entry; do not add another request.',{canReview:true});consumed.add(key(p.conf,p.family,p.day));}
   else if(!records.length&&all.some(r=>!C.withinPeriod(r.businessDate,period)&&!['PURGED','DELETED'].includes(r.status))){make('held',posts,[],'This one-off product already exists outside the selected posting period.','Check the existing request and bill. An older completed sale must not be edited or duplicated from this period.',{canReview:false});consumed.add(key(p.conf,p.family,p.day));}
  }
  const dated=new Map();for(const posts of groups.values()){const p=posts[0];if(['EC','LC'].includes(p.family))continue;const k=key(p.conf,p.family);if(!dated.has(k))dated.set(k,[]);dated.get(k).push(...posts);}
  for(const [k,posts]of dated){
   if(posts.length!==1)continue;const p=posts[0],records=(allByConfFamily.get(k)||[]).filter(r=>!productIds||productIds.includes(String(r.productId))).filter(r=>C.withinPeriod(r.businessDate,period)&&C.scopeAllows(scope,C.saleCategory(r))&&(C.isRevenueStatus(r.status)||r.status==='PENDING'));
   if(records.length!==1||records[0].businessDate===p.day||records[0].totalCents!==p.cents||p.cents<=0||p.currency!==text(s.settings.currency).toUpperCase())continue;
   const r=records[0];if((recordsByTransaction.get(p.id)||[]).some(linked=>linked.id!==r.id)||C.journalIds(r.memo).some(tx=>tx!==p.id))continue;
   make('date',posts,records,'The same booking and product has one Opera charge and one IN-Gauge entry for the same amount, on different business dates.','Confirm the posting date on the Opera bill. Move the existing entry to '+p.day+' through the reviewed automation; preserve its seller and do not add another sale.',{canReview:true});consumed.add(key(p.conf,p.family,p.day));
  }
  for(const [k,posts] of groups){
   if(consumed.has(k))continue;const p=posts[0],records=confRecords.get(k)||[],unknown=unknownByDay.get(key(p.conf,p.day))||[],net=sum(posts,'cents');
   const hiddenExisting=productIds?(allByConfFamily.get(key(p.conf,p.family))||[]).filter(r=>r.businessDate===p.day&&!productIds.includes(String(r.productId))&&!['DENIED','PURGED','DELETED'].includes(r.status)):[];if(hiddenExisting.length){make('held',posts,hiddenExisting,'An existing request for this booking and product family is outside the selected packages.','Include that package in Settings before reviewing the existing request. Do not create a duplicate sale.',{canReview:false});continue;}
   if(net===0&&posts.some(p=>p.cents>0)&&posts.some(p=>p.cents<0)&&posts.every(p=>p.currency===text(s.settings.currency).toUpperCase())&&records.some(r=>C.isRevenueStatus(r.status)||r.status==='PENDING')){make('reversed',posts,records.filter(r=>C.isRevenueStatus(r.status)||r.status==='PENDING'),'Opera’s original charge and reversal net to zero, but IN-Gauge still contains this sale.','Check the original charge and reversal on the bill. Review each existing entry before denying it; no replacement sale is created.',{canReview:true});continue;}
   const zeroNotes=posts.filter(q=>{let raw;try{raw=JSON.parse(seen.get(q.id));}catch(_){return false;}return q.cents===0&&C.cents(text(raw.CASHIER_DEBIT))===0&&C.cents(text(raw.CASHIER_CREDIT))===0&&q.note;});
   const settled=records.filter(r=>C.isRevenueStatus(r.status)),links=posts.flatMap(q=>recordsByTransaction.get(q.id)||[]);
   if(zeroNotes.length&&posts.some(q=>q.cents>0)&&posts.every(q=>q.currency===text(s.settings.currency).toUpperCase()&&(q.cents>0||zeroNotes.includes(q)))&&settled.length===1&&records.every(r=>C.isRevenueStatus(r.status)||r.status==='DENIED')&&Number.isSafeInteger(settled[0].unitCents)&&settled[0].totalCents===net&&!unknown.length&&links.every(r=>r.confirmation===p.conf&&r.businessDate===p.day&&family(r)===p.family)&&C.journalIds(settled[0].memo).every(tx=>posts.some(q=>q.id===tx))){
    const live=settled[0],named=[...new Map(posts.map(q=>seller(q,s,input.aliases||[])).filter(c=>c.basis==='Opera note'&&c.person).map(c=>[c.person.id,{id:c.person.id,name:c.person.name}])).values()],different=named.some(c=>c.id!==live.contributorId),credit={recordId:live.id,currentSeller:live.seller,currentContributorId:live.contributorId,named,conflict:different,zeroIds:zeroNotes.map(q=>q.id)};
    if(named.length===1&&!different)continue;
    make('note-match',posts,records,'Opera includes a zero-value note and an actual posted charge. The zero-value note adds no revenue; the approved amount already matches the posted net total.'+(named.length?' The note names '+named.map(c=>c.name).join(' / ')+', while the approved entry credits '+(live.seller||'an unassigned seller')+'.':''),'No amount correction or new sale is needed. '+(different?'Verify who sold this package. If the note is correct, change only the contributor on the existing approved entry; preserve its amount and dates.':named.length?'The named seller already matches the approved entry. No seller change is indicated by this note.':'Check the seller named in the note against the existing approved entry before changing credit.')+(records.some(r=>r.status==='DENIED')?' Denied requests are excluded from the settled total. This zero-value note does not justify reopening them.':''),{canReview:false,noteCredit:credit});continue;
   }
   if(posts.some(p=>p.currency!==text(s.settings.currency).toUpperCase())||net<=0||posts.some(p=>p.cents<=0)){make('held',posts,records,'The posting contains a currency difference, zero charge or reversal.','Reconcile the original fee and reversal together before selecting a financial change.',{canReview:false});continue;}
   const linked=[...new Map(posts.flatMap(p=>recordsByTransaction.get(p.id)||[]).map(r=>[r.id,r])).values()];
   if(linked.some(r=>r.confirmation!==p.conf||r.businessDate!==p.day||family(r)!==p.family)){
    if(posts.length===1&&linked.length===1&&!records.length&&linked[0].confirmation===p.conf&&linked[0].businessDate===p.day&&C.withinPeriod(linked[0].businessDate,period)&&['APPROVED','PENDING'].includes(linked[0].status))make('product',posts,linked,'Opera transaction '+p.id+' already exists in IN-Gauge as '+linked[0].product+', but transaction code '+p.code+' maps to '+labels[p.family]+'.','Correct the product on existing record #'+linked[0].id+'. Keep the reviewed seller and posted amount; do not add another sale. This corrects the product totals without adding revenue.'+(p.roomType?' Opera reports room type '+p.roomType+'; match its SKU in the verified hotel catalog.':''),{canReview:true});
    else make('held',posts,linked,'This Opera transaction is already linked to an existing request under another booking, date or product.','Review the existing entry and billing identity before making a change. Do not add the source transaction again.',{canReview:false});
    continue;
   }
   if(posts.some(q=>q.pmHolding)&&net!==sum(records.filter(r=>C.isRevenueStatus(r.status)).map(C.reportingRecord),'totalCents')){make('pm-holding',posts,records,'A PM account holds transferred charges for the original booking. The transfer itself does not require an IN-Gauge correction.','Check the original guest bill and existing sale if the net amounts differ. Never add an upsell for a PM room.',{canReview:false});continue;}
   if(records.length>1){if(net!==sum(records.filter(r=>C.isRevenueStatus(r.status)).map(C.reportingRecord),'totalCents')||records.some(r=>r.status==='PENDING'))make('held',posts,records,'Several source postings or IN-Gauge entries share this booking, family and date.','Check split charges, quantities and sellers before editing a specific record.',{canReview:false});continue;}
   if(posts.length>1&&!records.length){
    const credit=splitSeller(posts,s,input.aliases||[]),sameStay=posts.every(q=>q.arrival===p.arrival&&q.departure===p.departure&&norm(q.guest)===norm(p.guest)&&room(q.room)===room(p.room));
    const elsewhere=(allByConfFamily.get(key(p.conf,p.family))||[]).filter(r=>r.businessDate!==p.day&&!['PURGED','DELETED','DENIED'].includes(r.status)&&C.reportingRecord(r).totalCents===net);
    const outsideScope=s.records.filter(r=>r.confirmation===p.conf&&r.businessDate===p.day&&(!family(r)||family(r)===p.family)&&!C.scopeAllows(scope,C.saleCategory(r)));
    if(outsideScope.length)make('held',posts,outsideScope,'An existing request is outside the chosen manual / automatic filter.','Choose Both and review the existing request before adding these charges.',{canReview:false});
    else if(elsewhere.length)make('held',posts,elsewhere,'An existing IN-Gauge entry on another date may already cover this combined amount.','Check the existing request and its posting date before adding a combined sale.',{canReview:false});
    else if(unknown.length)make('held',posts,unknown,'An unidentified IN-Gauge entry may already cover these charges.','Identify the existing product and request before adding any split charge.',{canReview:false});
    else if(posts.length>100||posts.some(p=>p.automatic)||!sameStay||!C.day(p.arrival)||!C.day(p.departure)||['EC','LC'].includes(p.family)||credit.conflict)make('held',posts,records,credit.conflict?'The Opera notes name different sellers for these charges.':'These postings need their package, stay or separate-fee identity checked.','Keep separate seller credits and check each bill entry; automatic imports and one-off fees require their own review.',{canReview:false});
    else make('split-missing',posts,[],'Opera has '+posts.length+' separate manual charges for this booking and day, totalling '+s.settings.currency+' '+(net/100).toFixed(2)+'. No matching IN-Gauge request is loaded.','Review every charge against the bill, confirm the seller for all included charges, then add one combined manual sale. Each Opera transaction stays linked to the new request.',{canReview:true});
    continue;
   }
   if(records.length===1){const r=records[0],product=products.get(String(r.productId));
    if(posts.length>1){const named=posts.map(p=>seller(p,s,input.aliases||[])).filter(c=>c.basis==='Opera note'&&c.person),ids=new Set(named.map(c=>c.person.id));if(ids.size>1||ids.size===1&&!ids.has(r.contributorId)){make('held',posts,records,'The posting notes identify different seller credit from the existing combined entry.','Keep these charges and seller credits separate. Verify each posting against the bill before editing a specific entry.',{canReview:false});continue;}}
    if(C.journalIds(r.memo).some(tx=>!posts.some(p=>p.id===tx))){make('held',posts,records,'This existing entry is linked to a different Opera posting. Matching amounts do not prove that it is the same charge.','Verify the related postings together in Enter confirmation number; do not replace one charge with another.',{canReview:false});continue;}
    const reported=C.reportingRecord(r);if(reported.reportingOnly&&C.isRevenueStatus(r.status)&&reported.totalCents===net){let matches=false;try{matches=!!product&&reported.totalCents===C.amountTotal(C.values(reported),product,s.settings);}catch(_){}if(matches)continue;}
    if(!['APPROVED','REVIEWED','PENDING','DENIED'].includes(r.status)){make('held',posts,records,'The existing entry is locked, removed or uses a dedicated audit status.','Use the appropriate IN-Gauge workflow for this status.',{canReview:false});continue;}
    if(r.status==='DENIED'){make('denied',posts,records,'A denied request already exists for this sale.','Check the rejection and bill. Reopening requires an explicit reason; never add a duplicate.',{canReview:true});continue;}
    let calculationMatches=false;try{calculationMatches=!!product&&r.totalCents===C.amountTotal(C.values(r),product,s.settings);}catch(_){}
    if(r.totalCents===net&&C.isRevenueStatus(r.status)&&calculationMatches)continue;
    if(!product||product.recurring&&s.settings.validation!=='BUSINESS_DATE'){make('held',posts,records,'The hotel uses a stay-based calculation or the product is not verified.','Verify charge days and allocation in the existing record before changing the amount.',{canReview:false});continue;}
    const amountWhy=net===2*r.totalCents?'Opera posted twice this entry’s amount. Check whether two units or guests were charged while IN-Gauge credits one.':p.logEvidence?.some(e=>C.cents(e.price)===net)?'Opera’s activity log and posted journal agree on the customized fee, while IN-Gauge has a different amount.':'The approved/requested amount differs from the net fee posted in Opera. Check the fee or quantity against the bill.';
    make(r.totalCents===net&&calculationMatches?'pending':'amount',posts,records,(r.totalCents===net&&calculationMatches?'The request is already submitted and pending; its amount matches Opera.':amountWhy)+(posts.length>1?' All '+posts.length+' Opera postings for this booking, product and day are included; do not replace one posting with another.':'')+(r.status==='REVIEWED'?' This sale is already Reviewed and counted in revenue. Correct the existing record after checking the earlier decision.':''),'Review the posted amount and quantity, preserve the reviewed seller, and save the correction.'+(posts.length>1?' Confirm every included charge belongs to this seller; charges sold by different people must stay separate.':'')+' A pending request needs approval to enter approved revenue.',{canReview:true});
   }else if(unknown.length){make('unmapped',posts,unknown,'An unidentified IN-Gauge product already exists for this booking and date.','Identify the existing product and seller instead of adding a second request.',{canReview:unknown.length===1});}
   else if(p.automatic){make('held',posts,[],'An automatic Opera package has no matched imported IN-Gauge record in this snapshot.','Check import timing and billing before creating a manual replacement. Do not add a request from absence alone.',{canReview:false});}
   else make('missing',posts,[],'This manual posting has no matching IN-Gauge sale in the complete snapshot.','Check the confirmation, seller and current requests. Add a reviewed manual sale; Pending affects approved revenue only after approval.',{canReview:true});
  }
  for(const p of unresolved){
   if(p.pmHolding){make('pm-holding',[p],[],'This is a PM holding account, not a guest upsell booking.','Verify the transfer to the original room. No PM sale or correction is proposed.',{canReview:false});continue;}
   const linked=recordsByTransaction.get(p.id)||[];if(linked.length){
    const r=linked[0],pending=linked.length===1&&r.status==='PENDING'&&C.withinPeriod(r.businessDate,period)&&r.businessDate===p.day&&family(r)===p.family&&r.totalCents===p.cents&&p.cents>0&&p.currency===text(s.settings.currency).toUpperCase()&&p.candidates.includes(r.confirmation);
    make(pending?'pending-booking':'identity',[p],linked,'This Opera transaction already exists in IN-Gauge'+(pending?' as a Pending request. Reservation stays overlap the posting date; approval keeps its existing confirmation '+r.confirmation+'.':', but its owning booking is not uniquely verified.'),'Verify the guest bill and existing confirmation'+(p.candidates.length?' (candidate confirmations: '+p.candidates.join(' / ')+')':'')+' before approval. If that confirmation is wrong, leave this approval unselected and correct the booking through IN-Gauge. Do not add the same transaction again.',{canReview:pending,confirmation:pending?r.confirmation:'',candidates:p.candidates});continue;
   }
   const possible=s.records.filter(r=>C.withinPeriod(r.businessDate,period)&&r.businessDate===p.day&&room(r.room)===room(p.room)&&family(r)===p.family&&r.totalCents===p.cents&&(C.isRevenueStatus(r.status)||r.status==='PENDING'));
   if(possible.length===1){make('identity',[p],possible,'A charge with the same room, date and amount already exists, but the journal confirmation is not uniquely verified.','Check the reservation or routed bill. No addition or denial is proposed from this match alone.',{canReview:false,candidates:p.candidates});}
   else make('booking',[p],[],p.candidates.length?'More than one reservation matches this posting.':'Reservation Detail does not uniquely identify this posting. '+diagnose(p),'Check the bill and choose the owning confirmation before reviewing a request.',{canReview:!p.automatic&&p.candidates.length>0&&p.cents>0&&p.currency===text(s.settings.currency).toUpperCase(),candidates:p.candidates});
  }
  const referenced=new Set(cases.flatMap(c=>c.records.map(r=>r.id)));
  for(const [k,rows]of confRecords){
   if(groups.has(k)||consumed.has(k))continue;
   const records=rows.filter(r=>!referenced.has(r.id)&&!C.journalIds(r.memo).some(tx=>seen.has(tx))&&(C.isRevenueStatus(r.status)||r.status==='PENDING'));if(!records.length)continue;const r=records[0],f=family(r);if(!labels[f]||!Object.values(map).includes(f)||!text(r.confirmation))continue;
   // An unresolved posting or another date for this booking can explain the apparent absence.
   if(unresolved.some(p=>p.family===f&&(p.candidates.includes(r.confirmation)||p.day===r.businessDate&&records.some(row=>room(row.room)&&room(row.room)===room(p.room))))||[...groups.values()].some(ps=>ps[0].conf===r.confirmation&&ps[0].family===f))continue;
   make('ingauge-only',[],records,'IN-Gauge contains this sale, but no Opera posting matches its confirmation, product and business date. Absence alone does not prove that it is wrong.','Confirm the journal covers this hotel, all relevant codes and the full period. Check the guest bill, routing and posting date; deny only an entry you have confirmed is unsupported.',{confirmation:r.confirmation,family:f,product:labels[f],from:r.businessDate,to:r.businessDate,canReview:input.coverageVerified===true,coverageVerified:input.coverageVerified===true});
  }
  for(const item of cases)item.canChooseBooking=['booking','identity'].includes(item.kind)&&!item.confirmation&&item.posts.length===1&&item.posts[0].cents>0&&item.posts[0].currency===text(s.settings.currency).toUpperCase();
  cases.sort((a,b)=>(b.canReview-a.canReview)||Math.abs(b.gapCents)-Math.abs(a.gapCents)||a.from.localeCompare(b.from));
  return {ready:true,cases,recent,recentFrom,lagDays,ignoredPostings,linkedPostings,recentCents:recent.reduce((n,x)=>n+(x.currency===String(s.settings.currency).toUpperCase()?x.cents:0),0),period:{...period},snapshotId:s.id,binding:C.binding(s.binding),scope,excluded,withBooking,stats:{amount:cases.filter(c=>['amount','date','unmapped','product'].includes(c.kind)).length,missing:cases.filter(c=>['missing','split-missing'].includes(c.kind)).length,pending:cases.filter(c=>['pending','pending-booking'].includes(c.kind)).length,review:cases.filter(c=>!c.canReview||['duplicate','booking','denied'].includes(c.kind)).length}};
 }
 function bookingDetails(input,caseKey,confirmation,loose){
  const result=analyse(input),item=result.cases.find(c=>c.key===caseKey);if(!result.ready||!item?.canChooseBooking)throw Error(result.reason||'This case changed or needs a different billing review. Refresh the comparison.');
  const conf=text(confirmation);if(!/^\d{1,24}$/.test(conf))throw Error('Enter the booking confirmation number using digits only.');
  const p=item.posts[0],raw=input.journal.find(j=>text(j.TRX_NO)===p.id),explicit=text(raw.CONFIRMATION_NO||raw.CONFIRMATION_NUMBER);if(explicit&&explicit!==conf)throw Error('The journal already names confirmation '+explicit+'. Check the number against the Opera bill.');
  const reservations=input.reservations||[],known=reservations.filter(r=>text(r.CONFIRMATION_NO)===conf),named=known.filter(r=>norm(p.guest)&&(norm(r.FULL_NAME)===norm(p.guest)||loose===true&&nameMatch(p.guest,r.FULL_NAME)));
  if(known.some(r=>norm(r.FULL_NAME))&&!named.length)throw Error('That confirmation belongs to a different guest in Reservation Detail. Check the number or upload the corrected reservation report.');
  const records=input.snapshot.records.filter(r=>r.confirmation===conf),stays=(named.length?named.map(r=>({arrival:reportDate(r.TRUNC_BEGIN),departure:reportDate(r.TRUNC_END),room:room(r.ROOM_NO||r.DISP_ROOM_NO),roomType:text(r.ROOM_CATEGORY_LABEL)})):records.map(r=>({arrival:C.day(r.arrival),departure:C.day(r.departure),room:room(r.room),roomType:''}))).filter(r=>r.arrival&&r.departure&&r.arrival<=r.departure);
  const dates=[...new Map(stays.map(r=>[key(r.arrival,r.departure),r])).values()],stay=dates.length===1?dates[0]:null,warnings=[];
  if(!known.length)warnings.push('Confirmation not found in Reservation Detail. Verify it against the Opera bill.');
  if(stay&&stays.every(r=>r.room&&r.room!==room(p.room)))warnings.push('The reported room differs from the posting room. Check any room move or routed bill.');
  if(stay&&(p.day<stay.arrival||p.day>stay.departure))warnings.push('The payment was posted outside the stay dates. The Opera posting date remains '+p.day+'.');
  if(!stay)warnings.push('Enter the actual arrival and departure from the booking. The posting date is separate.');
  const relatedPostings=result.cases.flatMap(c=>c.posts).filter(other=>other.id!==p.id&&other.day===p.day&&other.family===p.family&&other.cents>0&&other.currency===p.currency&&room(other.room)===room(p.room)&&norm(other.guest)===norm(p.guest)&&(other.conf===conf||other.candidates.includes(conf)));
  return {item,post:p,confirmation:conf,arrival:stay?.arrival||'',departure:stay?.departure||'',roomType:stay?.roomType||'',source:named.length?'Reservation Detail':stay?'Existing IN-Gauge stay':'Opera bill required',needsStay:!stay,warnings,relatedPostings:[...new Map(relatedPostings.map(p=>[p.id,p])).values()],records:records.map(r=>({id:r.id,product:r.product,seller:r.seller,status:r.status,day:r.businessDate,cents:C.reportingRecord(r).totalCents})),sourceSignature:C.stable(raw)};
 }
 function resolveBooking(input,caseKey,choice={}){
  const details=bookingDetails(input,caseKey,choice.confirmation,choice.loose===true);if(choice.bookingVerified!==true)throw Error('Confirm that you checked this confirmation against the Opera bill.');
  if(choice.sourceSignature!==details.sourceSignature)throw Error('The Opera posting changed since the booking check. Check it again.');
  const arrival=details.arrival||C.day(choice.arrival),departure=details.departure||C.day(choice.departure);if(!arrival||!departure||arrival>departure)throw Error('Enter the actual booking arrival and departure dates in the correct order.');
  const p=details.post,proof={schema:1,verified:true,transaction:p.id,confirmation:details.confirmation,sourceSignature:details.sourceSignature,snapshotId:input.snapshot.id,binding:C.binding(input.snapshot.binding),period:{...input.period},day:p.day,arrival,departure,roomType:details.roomType,source:details.source,warnings:details.warnings};
  const extraIds=[...new Set(choice.additionalTransactions||[])];if(extraIds.some(id=>!details.relatedPostings.some(p=>p.id===id)))throw Error('The related postings changed. Check the booking and bill again.');
  const proofs=[proof,...extraIds.map(transaction=>{const raw=input.journal.find(j=>text(j.TRX_NO)===transaction);return {...proof,transaction,sourceSignature:C.stable(raw)};})];
  const result=analyse({...input,reviewedBookings:proofs}),found=result.cases.filter(c=>c.posts.some(post=>post.id===p.id));
  if(!result.ready)throw Error(result.reason);if(!found.length)return {settled:true,details,proof,proofs,note:'This confirmation already has a matching approved or reviewed sale. No addition is needed.'};
  if(found.length!==1)throw Error('Several billing cases need checking. Review the source postings before selecting a change.');
  const item={...found[0],key:caseKey,bookingReview:proof,bookingReviews:proofs};item.reason+=' Confirmation '+proof.confirmation+' was entered and checked by the reviewer for Opera posting'+(proofs.length>1?'s ':' ')+proofs.map(b=>b.transaction).join(', ')+'; the posting date stays '+p.day+'.';
  return {item,details,proof,proofs,settled:false};
 }

 // Flexible guest-name match for the bulk booking suggestions: order, case, accents, titles and partial names.
 function nameTokens(v){return (norm(v)||'').split(' ').filter(Boolean);}
 function lev1(a,b){if(a===b)return true;if(Math.abs(a.length-b.length)>1||Math.min(a.length,b.length)<5)return false;let i=0;while(i<a.length&&i<b.length&&a[i]===b[i])i++;if(a.length===b.length)return a.slice(i+1)===b.slice(i+1);const [l,t]=a.length>b.length?[a,b]:[b,a];return l.slice(i+1)===t.slice(i);}
 function nameMatch(a,b){const x=nameTokens(a),y=nameTokens(b);if(!x.length||!y.length)return '';if(x.join(' ')===y.join(' '))return 'exact';
  const [small,big]=x.length<=y.length?[x,y]:[y,x];if(small.length<2&&small[0].length<4)return '';
  const used=new Set();for(const t of small){const i=big.findIndex((u,k)=>!used.has(k)&&(u===t||lev1(u,t)));if(i<0)return '';used.add(i);}return 'partial';}
 function suggestBookings(input){
  const result=analyse(input);if(!result.ready)return {ready:false,reason:result.reason,auto:[],pick:[],none:[]};
  const stays=[];for(const r of input.reservations||[]){const conf=text(r.CONFIRMATION_NO),a=reportDate(r.TRUNC_BEGIN),d=reportDate(r.TRUNC_END);if(!/^\d{1,24}$/.test(conf)||!a||!d||!norm(r.FULL_NAME)||!active.has(text(r.SHORT_RESV_STATUS)))continue;stays.push({conf,name:text(r.FULL_NAME),room:room(r.ROOM_NO||r.DISP_ROOM_NO),arrival:a,departure:d});}
  const dayNum=d=>Date.parse(d+'T12:00:00Z')/86400000,gap=(day,r)=>day<r.arrival?dayNum(r.arrival)-dayNum(day):day>r.departure?dayNum(day)-dayNum(r.departure):0;
  const out={ready:true,auto:[],pick:[],none:[],stays:stays.length};
  for(const item of result.cases){if(!item.canChooseBooking)continue;const p=item.posts[0],rm=room(p.room);
   const head={caseKey:item.key,id:p.id,guest:p.guest,room:p.room,day:p.day,cents:p.cents,product:item.product};
   const named=stays.map(r=>({...r,how:nameMatch(p.guest,r.name),dist:gap(p.day,r),roomOk:r.room===rm})).filter(r=>r.how);
   const byConf=rows=>[...new Map(rows.sort((a,b)=>a.dist-b.dist).map(r=>[r.conf+'|'+r.arrival+'|'+r.departure,r])).values()];
   const opt=r=>({conf:r.conf,name:r.name,room:r.room,arrival:r.arrival,departure:r.departure,dist:r.dist,how:r.how,roomOk:r.roomOk});
   if(!named.length){const same=byConf(stays.filter(r=>r.room===rm&&gap(p.day,r)===0).map(r=>({...r,how:'room only',dist:0,roomOk:true})));
    if(same.length)out.pick.push({...head,reason:'No guest named like this in Reservation Detail. Room '+p.room+' is booked on '+p.day+' by:',options:same.slice(0,5).map(opt)});
    else out.none.push({...head,reason:'No guest named like this and nothing in room '+p.room+' on '+p.day+' in the loaded Reservation Detail ('+stays.length+' stays). The booking is outside that report.'});continue;}
   const cover=byConf(named.filter(r=>r.dist===0));
   let best=cover;if(cover.length>1){const withRoom=cover.filter(r=>r.roomOk);if(withRoom.length===1)best=withRoom;}
   if(best.length===1){const r=best[0];
    if(r.how==='exact'||r.roomOk)out.auto.push({...head,...opt(r),note:(r.how==='partial'?'Partial name "'+r.name+'", room matches. ':'')+(r.roomOk?'':'Room '+r.room+' in the booking, '+p.room+' on the posting (room move?). ')});
    else out.pick.push({...head,reason:'Partial name match and a different room. Check it.',options:[opt(r)]});continue;}
   if(best.length>1){out.pick.push({...head,reason:best.length+' stays of this guest cover '+p.day+'. Choose one.',options:best.slice(0,5).map(opt)});continue;}
   const near=byConf(named).slice(0,5);out.pick.push({...head,reason:'No stay of this guest covers '+p.day+'. Nearest stay'+(near.length>1?'s':'')+':',options:near.map(opt)});
  }
  return out;
 }

 // Fast bulk version of bookingDetails + resolveBooking: one analysis, indexed lookups, same proof shape.
 async function bulkProofs(input,picks,progress){
  const result=analyse(input);if(!result.ready)throw Error(result.reason);
  const cases=new Map(result.cases.map(c=>[c.key,c])),raw=new Map(input.journal.map(j=>[text(j.TRX_NO),j])),byConf=new Map();
  for(const r of input.reservations||[]){const c=text(r.CONFIRMATION_NO);if(!byConf.has(c))byConf.set(c,[]);byConf.get(c).push(r);}
  const proofs=[],failed=[];let n=0;
  for(const pick of picks){
   try{
    const item=cases.get(pick.caseKey);if(!item?.canChooseBooking)throw Error('This case changed. Refresh the comparison.');
    const conf=text(pick.confirmation);if(!/^\d{1,24}$/.test(conf))throw Error('Bad confirmation number.');
    const p=item.posts[0],row=raw.get(p.id),explicit=text(row.CONFIRMATION_NO||row.CONFIRMATION_NUMBER);if(explicit&&explicit!==conf)throw Error('The journal already names confirmation '+explicit+'.');
    const known=byConf.get(conf)||[],named=known.filter(r=>norm(p.guest)&&(norm(r.FULL_NAME)===norm(p.guest)||nameMatch(p.guest,r.FULL_NAME)));
    if(known.some(r=>norm(r.FULL_NAME))&&!named.length)throw Error('Confirmation '+conf+' belongs to a different guest.');
    const stays=named.map(r=>({arrival:reportDate(r.TRUNC_BEGIN),departure:reportDate(r.TRUNC_END),room:room(r.ROOM_NO||r.DISP_ROOM_NO),roomType:text(r.ROOM_CATEGORY_LABEL)})).filter(r=>r.arrival&&r.departure&&r.arrival<=r.departure);
    const dates=[...new Map(stays.map(r=>[key(r.arrival,r.departure),r])).values()];let stay=dates.length===1?dates[0]:dates.find(r=>r.arrival===pick.arrival&&r.departure===pick.departure)||null;
    if(!stay&&C.day(pick.arrival)&&C.day(pick.departure)&&pick.arrival<=pick.departure&&!known.length)stay={arrival:pick.arrival,departure:pick.departure,roomType:''};
    if(!stay)throw Error('No single stay for confirmation '+conf+'.');
    const warnings=[];if(!known.length)warnings.push('Confirmation not found in Reservation Detail. Verify it against the Opera bill.');
    if(stays.length&&stays.every(r=>r.room&&r.room!==room(p.room)))warnings.push('The reported room differs from the posting room. Check any room move or routed bill.');
    if(p.day<stay.arrival||p.day>stay.departure)warnings.push('The payment was posted outside the stay dates. The Opera posting date remains '+p.day+'.');
    proofs.push({schema:1,verified:true,transaction:p.id,confirmation:conf,sourceSignature:C.stable(row),snapshotId:input.snapshot.id,binding:C.binding(input.snapshot.binding),period:{...input.period},day:p.day,arrival:stay.arrival,departure:stay.departure,roomType:stay.roomType||'',source:'Reservation Detail',warnings});
   }catch(error){failed.push({caseKey:pick.caseKey,reason:error.message});}
   n++;if(progress&&(n%25===0||n===picks.length)){progress(n,picks.length);await new Promise(r=>setTimeout(r,0));}
  }
  return {proofs,failed};
 }
 function seller(post,s,aliases=[]){
  const note=post.note||'';for(const re of [/\*{1,2}\s*([A-Za-z][A-Za-z .'-]*?)(?=\s+-\s+\d|\*{1,2}|\||$)/gi,/(?:upsold|upsell|sold)\s*(?:by\s+)?([A-Za-z][A-Za-z .'-]+)\s*$/gi,/(?:breakfast|pax)\s+([A-Za-z][A-Za-z .'-]+)\s*$/gi]){for(const m of note.matchAll(re)){const who=C.resolveSeller(m[1].trim(),s.contributors,aliases);if(who.state==='matched')return {person:who.person,basis:'Opera note',named:m[1].trim(),reason:'The note names '+m[1].trim()+'. Posted by '+(post.cashier||post.login)+'. Confirm credit before saving.'};}}
  const who=C.resolveSeller(post.login||post.cashier,s.contributors,aliases),fallback=who.state==='matched'?who:C.resolveSeller(post.cashier,s.contributors,aliases);
  return {person:fallback.person,basis:'Posting user fallback',alias:fallback.state==='matched'&&/Confirmed login alias/.test(fallback.reason||''),named:post.cashier||post.login,reason:'No uniquely confirmed seller is named in the note. Posted by '+(post.cashier||post.login)+'. The posting user may differ from the seller; confirm credit.'};
 }
 function splitSeller(posts,s,aliases=[]){
  const credits=posts.map(p=>seller(p,s,aliases)),named=credits.filter(c=>c.basis==='Opera note'&&c.person),ids=[...new Set(named.map(c=>c.person.id))],fallbacks=[...new Set(credits.map(c=>c.person?.id).filter(Boolean))];
  const selected=ids.length===1?named[0]:!ids.length&&fallbacks.length===1&&credits.every(c=>c.person)?credits.find(c=>c.person):null;
  return {conflict:ids.length>1,person:selected?.person,basis:ids.length===1?'Opera note':'Posting user fallback',named:ids.length===1?named.map(c=>c.named).join(' / '):'',reason:ids.length===1?'A posting note identifies '+selected.person.name+'. Confirm that every listed charge belongs to this seller.':selected?'Posting-user evidence suggests '+selected.person.name+'. Posting a charge does not establish who sold it; confirm credit for every charge.':'The posting users do not identify one seller. Choose the actual seller only after checking every included charge.',credits};
 }
 function proposal(item,s,period,choice={},aliases=[]){
  if(!item.canReview)throw Error(item.how||'This case needs billing review before automation.');
  if(['ingauge-only','reversed'].includes(item.kind)){
   const row=s.records.find(r=>r.id===String(choice.recordId||item.records[0]?.id));if(!row||!item.records.some(r=>r.id===row.id)||!C.withinPeriod(row.businessDate,period))throw Error('Choose the exact existing record in this posting period.');
   return {key:'r-'+row.id,action:'deny',source:'Monthly reconciliation',recordId:row.id,expected:C.fingerprint(row),confirmation:row.confirmation,productId:row.productId,contributorId:row.contributorId,values:C.values(row),statusAfter:'DENIED',reason:'',evidence:item.reason+' · '+item.how,reconciliation:{schema:1,key:item.key,kind:item.kind,family:item.family,codes:[...new Set(item.posts.map(p=>p.code))],role:'unsupported',snapshotId:s.id,period:{...period},journalIds:item.posts.map(p=>p.id),recordIds:item.records.map(r=>r.id),journalCents:0,currency:s.settings.currency,coverageVerified:item.coverageVerified===true,why:item.reason,how:item.how,reviewed:false}};
  }
  if(item.posts.some(p=>p.cents<=0||p.currency!==text(s.settings.currency).toUpperCase()||!C.withinPeriod(p.day,period)))throw Error('Verify the positive posting amount, currency and selected period first.');
  const p=item.posts[0],conf=item.confirmation||text(choice.confirmation);if(!/^\d+$/.test(conf)||item.kind==='booking'&&!item.candidates?.includes(conf))throw Error('Choose the verified owning confirmation from the booking candidates.');
  let row=item.records.length?s.records.find(r=>r.id===String(choice.recordId||item.records[0].id)):null;
  if(item.kind==='booking'){const existing=s.records.filter(r=>r.confirmation===conf&&r.businessDate===p.day&&C.kind(r.product)===item.family&&!['PURGED','DELETED'].includes(r.status));if(existing.length>1)throw Error('Several existing requests use that confirmation. Review those entries before adding.');if(existing.length===1)row=existing[0];}
  if(item.kind==='duplicate'&&!choice.recordId)throw Error('Choose the entry to retain or review as extra.');
  if(row&&((item.kind!=='booking'&&!item.records.some(r=>r.id===row.id))||!C.withinPeriod(row.businessDate,period)))throw Error('The chosen record is outside this case or posting period.');
  if(row&&C.journalIds(row.memo).some(tx=>!item.posts.some(p=>p.id===tx)))throw Error('This existing entry is linked to a different Opera posting. Verify both postings together in Enter confirmation number; do not replace one charge with another.');
  const action=item.kind==='duplicate'&&choice.action==='deny'?'deny':['pending','pending-booking'].includes(item.kind)?'approve':row?'edit':'add';
  const roomType=item.family==='ROOM'&&p.roomType,roomMatch=roomType?C.resolveProduct({sku:roomType},s.products.filter(product=>(C.kind(product.name)||C.kind(product.code))==='ROOM')):null,desired=roomMatch?.state==='matched'?roomMatch:C.resolveProduct({kind:item.family},s.products),product=row&&!['unmapped','product'].includes(item.kind)?s.products.find(r=>r.id===row.productId):desired.product;
  const values=row?C.values(row):{unitCents:p.cents,totalCents:p.cents,chargeDays:1,arrival:p.arrival||p.day,departure:p.departure||p.day,businessDate:p.day,room:p.room,memo:'Opera journal '+p.id+' · '+p.note};
  if(['add','edit'].includes(action)){values.unitCents=item.journalCents;values.totalCents=product?C.amountTotal(values,product,s.settings):item.journalCents;if(['date','duplicate'].includes(item.kind))values.businessDate=p.day;if(item.posts.length>1)values.memo=[values.memo,...item.posts.filter(p=>!C.journalIds(values.memo).includes(p.id)).map(p=>'Opera journal '+p.id)].filter(Boolean).join(' · ');}
  const credit=row?null:item.kind==='split-missing'?splitSeller(item.posts,s,aliases):seller(p,s,aliases),person=row?s.contributors.find(r=>r.id===row.contributorId):credit.person;
  const op={key:row?'r-'+row.id:'t-'+p.id,action,source:'Monthly reconciliation',journalFamily:item.family,journalCodes:[...new Set(item.posts.map(p=>p.code).filter(Boolean))],confirmation:conf,productId:product?.id||'',contributorId:person?.id||'',values,statusAfter:action==='approve'||item.kind==='split-missing'&&s.permissions.canApprove?'APPROVED':row?.status==='DENIED'?'':row?.status==='REVIEWED'?'APPROVED':row?.status||'PENDING',reason:'',evidence:item.reason+' · '+item.how+' · Guest: '+p.guest+' · Room '+p.room+' · Opera transaction '+item.posts.map(p=>p.id).join(', ')+' · '+p.note+(p.logEvidence?.length?' · Changes Log: '+p.logEvidence.map(e=>e.action+' '+e.code+' · '+e.price+' · '+e.user).join(' / '):''),reconciliation:{schema:1,key:item.key,kind:item.kind,family:item.family,codes:[...new Set(item.posts.map(p=>p.code).filter(Boolean))],role:item.kind==='duplicate'?(action==='deny'?'extra':'keep'):'',snapshotId:s.id,period:{...period},journalIds:item.posts.map(p=>p.id),recordIds:item.records.map(r=>r.id),journalCents:item.journalCents,currency:s.settings.currency,why:item.reason,how:item.how,reviewed:false}};
  if(item.kind==='split-missing'){
   if(row||item.records.length||item.posts.length<2||item.posts.some(q=>q.automatic||q.conf!==conf||q.day!==p.day||q.arrival!==p.arrival||q.departure!==p.departure)||credit.conflict)throw Error('Recheck every split charge, booking and seller before adding this sale.');
   op.reconciliation.postings=item.posts.map(q=>({id:q.id,code:q.code,confirmation:q.conf,day:q.day,cents:q.cents,currency:q.currency,arrival:q.arrival,departure:q.departure,sourceSignature:q.sourceSignature,guest:q.guest,room:q.room,note:q.note,cashier:q.cashier,login:q.login,namedContributorId:seller(q,s,aliases).basis==='Opera note'?seller(q,s,aliases).person?.id||'':''}));
   // These links become evidence only after explicit review and a fresh, matching saved result.
   op.reconciliation.bookings=op.reconciliation.postings.map(q=>({schema:1,verified:true,transaction:q.id,confirmation:conf,sourceSignature:q.sourceSignature,snapshotId:s.id,binding:C.binding(s.binding),period:{...period},day:q.day,arrival:q.arrival,departure:q.departure,source:'Reviewer checked all split charges against the Opera bill'}));
   op.evidence+=' · All '+item.posts.length+' charges require one verified seller and one combined request.';
  }
  if(item.bookingReview){op.reconciliation.booking=item.bookingReview;op.reconciliation.bookings=item.kind==='split-missing'?[...new Map([...(op.reconciliation.bookings||[]),...(item.bookingReviews||[])].map(b=>[b.transaction,b])).values()]:item.bookingReviews;if(!row){op.values.arrival=item.bookingReview.arrival;op.values.departure=item.bookingReview.departure;}}
  if(row){op.recordId=row.id;op.expected=C.fingerprint(row);if(!person&&['add','edit'].includes(action)){op.requireAssignment=true;op.assignmentReviewed=false;op.assignmentContributorId='';}}
  else{const previous=[...new Set(s.records.filter(r=>r.confirmation===conf&&C.kind(r.product)===item.family&&C.isRevenueStatus(r.status)).map(r=>r.seller))].filter(Boolean);if(previous.length)credit.reason+=' Other dates on this package credit '+previous.join(' / ')+'. Confirm the seller of this extra manual charge separately.';op.transaction=p.id;op.requireAssignment=true;op.assignmentReviewed=false;op.assignmentContributorId='';op.sellerCredit={named:credit.named,recommendedContributorId:credit.basis==='Opera note'||credit.alias?person?.id||'':'',basis:credit.basis,aliasConfirmed:!!credit.alias&&credit.basis!=='Opera note',warning:credit.basis==='Opera note'||credit.alias?'':'Posting identity is a suggestion requiring confirmation.',postedBy:item.kind==='split-missing'?[...new Set(item.posts.map(q=>q.cashier||q.login))].join(' / '):p.cashier||p.login,postingLogin:item.kind==='split-missing'?[...new Set(item.posts.map(q=>q.login).filter(Boolean))].join(' / '):p.login,explanation:credit.reason};}
  return op;
 }
 function approvedDelta(op,s){const before=s.records.find(r=>r.id===String(op.recordId||'')),old=C.isRevenueStatus(before?.status)?before.totalCents:0,nextStatus=op.action==='approve'?'APPROVED':['deny','delete'].includes(op.action)?'':op.statusAfter,next=C.isRevenueStatus(nextStatus)?(op.action==='approve'?before?.totalCents:op.values?.totalCents):0;return Number.isSafeInteger(next)?next-old:0;}
 // Match live IN-Gauge records to one journal sub-line (a package inside a code, such as
 // 2090|BBWIN), so the reviewer can deny exactly that sub-type in one reviewed batch. Exact means an
 // Opera memo link, a saved booking confirmation, or a unique amount+date+room fit that no other
 // line shares. Anything doubtful comes back ambiguous and is never pre-ticked. Read-only.
 function packageDenyMatches(input,comparison,lineKey){
  const line=(comparison?.lines||[]).find(l=>l.key===lineKey),out={line:line||null,lineKey,exact:[],ambiguous:[]};
  if(!line||!input?.snapshot?.records)return out;
  const period=input.period||{},postings=(line.rows||[]).map(r=>({id:text(r.t),day:reportDate(r.d),room:room(r.m),cents:Number(r.c)||0})).filter(p=>p.id),byId=new Map(postings.map(p=>[p.id,p]));
  const others=(comparison.lines||[]).filter(l=>l.key!==lineKey).flatMap(l=>(l.rows||[]).map(r=>({day:reportDate(r.d),room:room(r.m),cents:Number(r.c)||0})));
  const links=input.bookingLinks||{},verdicts=[];
  for(const raw of input.snapshot.records){
   const r=C.reportingRecord(raw);
   if(!r.id||!['APPROVED','REVIEWED','PENDING','ERROR'].includes(String(r.status||'').toUpperCase()))continue;
   if(period.from&&String(r.businessDate)<period.from||period.to&&String(r.businessDate)>period.to)continue;
   const family=C.kind(r.product)||'';if(line.family&&family&&family!==line.family)continue;
   const rec={id:String(r.id),raw,confirmation:text(r.confirmation),day:String(r.businessDate||''),room:text(r.room),seller:text(r.seller),product:text(r.product),status:String(r.status||''),cents:r.totalCents};
   if(!Number.isSafeInteger(rec.cents))continue;
   const memoIds=C.journalIds(raw.memo),inLine=memoIds.filter(id=>byId.has(id));
   if(memoIds.length){
    if(!inLine.length)continue;
    const matched=inLine.map(id=>byId.get(id));
    if(inLine.length!==memoIds.length)verdicts.push({...rec,postings:matched,ok:false,why:'its Opera links point inside and outside this line'});
    else if(matched.reduce((n,p)=>n+p.cents,0)!==rec.cents)verdicts.push({...rec,postings:matched,ok:false,why:'its linked Opera postings total a different amount'});
    else verdicts.push({...rec,postings:matched,ok:true,via:'Opera journal link'});
    continue;
   }
   const confirmed=rec.confirmation?postings.filter(p=>String(links[p.id]?.confirmation||'')===rec.confirmation):[];
   if(confirmed.length){
    if(confirmed.reduce((n,p)=>n+p.cents,0)===rec.cents)verdicts.push({...rec,postings:confirmed,ok:true,via:'saved booking confirmation'});
    else verdicts.push({...rec,postings:confirmed,ok:false,why:'the saved booking postings total a different amount'});
    continue;
   }
   const same=postings.filter(p=>p.cents===rec.cents&&(!room(rec.room)||!p.room||p.room===room(rec.room))&&(!rec.day||p.day===rec.day));
   if(same.length===1){
    const p=same[0],clash=others.some(o=>o.cents===p.cents&&o.day===p.day&&(!o.room||!p.room||o.room===p.room));
    verdicts.push(clash?{...rec,postings:[p],ok:false,why:'the same amount also appears in another line that day'}:{...rec,postings:[p],ok:true,via:'unique amount, date and room'});
   }else if(same.length>1)verdicts.push({...rec,postings:same,ok:false,why:same.length+' identical postings that day'});
   else{const byRoom=postings.filter(p=>p.room&&room(rec.room)&&p.room===room(rec.room));if(byRoom.length>1&&byRoom.reduce((n,p)=>n+p.cents,0)===rec.cents)verdicts.push({...rec,postings:byRoom,ok:false,why:'one entry covering several postings; tick it only after checking the bill'});}
  }
  const claims=new Map();
  for(const v of verdicts)if(v.ok)for(const p of v.postings)claims.set(p.id,(claims.get(p.id)||0)+1);
  for(const v of verdicts){
   if(v.ok&&!v.postings.some(p=>claims.get(p.id)>1))out.exact.push(v);
   else if(v.ok)out.ambiguous.push({...v,ok:false,why:'another entry matches the same Opera posting'});
   else out.ambiguous.push(v);
  }
  return out;
 }
 return {learnedStays,analyse,proposal,seller,approvedDelta,bookingDetails,resolveBooking,suggestBookings,nameMatch,bulkProofs,packageDenyMatches};
});
