/* F&B posting sheet: render a selected stored journal in the browser. */
(function(W){
'use strict';
const P=W.ManualUpsells||(typeof module==='object'&&module.exports?require('./manual-upsells.js'):null);
const clean=v=>String(v??'').trim().replace(/\s+/g,' ');
const esc=v=>clean(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&P.date(v)===v;
const order=(a,b)=>a.localeCompare(b,'en',{numeric:true});
const caveat='Pax/covers: not in journal. A posting is a journal entry, not a package quantity or a meal entitlement.';
function prepare(text,meta){
 const {from,to}=meta?.period||{};
 if(!iso(from)||!iso(to)||from>to)throw Error('The date coverage of this stored journal could not be verified.');
 if(!String(text||'').replace(/^\uFEFF/,'').split(/\r?\n/).slice(0,40).some(line=>line.split('\t').includes('TRX_DESC')))throw Error('This journal has no transaction description column.');
 const {rows}=P.parseJournal(text),filtered=meta.codeScope==='selected'||!!meta.codes?.length;
 const codes=new Set(Array.isArray(meta.codes)?meta.codes.map(clean):[]),scope=filtered?(codes.size?'Transaction codes scanned: '+[...codes].sort(order).join(', ')+'.':'The scan was filtered; its code list is not available.'):(meta.codeScope==='all'?'The scan was requested without a transaction code filter.':'The scan’s transaction code scope is not recorded.');
 const days=new Map();
 for(const r of rows){
  const date=P.date(r.BUSINESS_DATE),code=clean(r.TRX_CODE),room=clean(r.ROOM),description=clean(r.TRX_DESC)||'Description not in journal';
  if(!iso(date)||date<from||date>to||!/^\d{1,10}$/.test(code)||codes.size&&!codes.has(code))throw Error('The journal did not match its saved date or code coverage.');
  const debit=Number(clean(r.CASHIER_DEBIT).replace(/,/g,'')),credit=Number(clean(r.CASHIER_CREDIT).replace(/,/g,''));
  const type=debit-credit<0?'credit':debit-credit===0?'zero':'positive';
  const day=days.get(date)||new Map(),key=JSON.stringify([code,description]);
  const product=day.get(key)||{key,code,description,rooms:new Map(),unassigned:0};
  if(!/^[0-9]{1,12}[A-Z]?$/i.test(room))product.unassigned++;
  else{const counts=product.rooms.get(room)||{total:0,credit:0,zero:0};counts.total++;if(type!=='positive')counts[type]++;product.rooms.set(room,counts);}
  day.set(key,product);days.set(date,day);
 }
 return {from,to,scope,days};
}
const num=v=>/^\d{1,4}$/.test(clean(v))?Number(v):null;
function prepareStays(text,meta){
 const {from,to}=meta?.period||{};
 if(!iso(from)||!iso(to)||from>to)throw Error('Reservation Detail has no verified date range.');
 const {rows,warnings}=P.parseReservations(text);
 if(warnings.length||!String(text).replace(/^\uFEFF/,'').split(/\r?\n/).slice(0,40).some(line=>['ROOM_NO','NO_OF_ROOMS','TRUNC_BEGIN','TRUNC_END','ADULTS','CHILDREN','NO_OF_NIGHTS'].every(k=>line.split('\t').includes(k))))throw Error('Reservation Detail does not have unambiguous stay columns.');
 const rooms=new Map();
 for(const r of rows){
  const room=clean(r.ROOM_NO),shown=clean(r.DISP_ROOM_NO),arrival=P.date(r.TRUNC_BEGIN),departure=P.date(r.TRUNC_END),status=clean(r.SHORT_RESV_STATUS);
  if(!/^[0-9]{1,12}[A-Z]?$/i.test(room)||['CXL','CANC','NS','NOSH','NO SHOW'].includes(status))continue;
  const nights=(Date.parse(departure)-Date.parse(arrival))/86400000,valid=(!shown||shown===room)&&Number.isInteger(nights)&&nights>0&&num(r.NO_OF_ROOMS)===1&&['CKIN','CKOT','DUEIN','DUEOUT','DUOT'].includes(status);
  const row={arrival,departure,valid,nights:valid&&num(r.NO_OF_NIGHTS)===nights?nights:null,adults:valid?num(r.ADULTS):null,children:valid?num(r.CHILDREN):null};
  const list=rooms.get(room)||new Map(),id=clean(r.CONFIRMATION_NO),prev=list.get(id),next=prev&&JSON.stringify(prev)!==JSON.stringify(row)?{...row,arrival:prev.arrival<arrival?prev.arrival:arrival,departure:prev.departure>departure?prev.departure:departure,valid:false}:row;
  list.set(id,next);rooms.set(room,list);
 }
 return {from,to,rooms};
}
function stayFor(source,date,room){
 const stays=source.stays;
 if(!stays||date<stays.from||date>stays.to)return null;
 const matches=[...(stays.rooms.get(room)?.values()||[])].filter(s=>s.arrival<=date&&date<=s.departure);
 if(matches.length!==1||!matches[0].valid||date>=matches[0].departure)return null;
 const {arrival,departure,nights,adults,children}=matches[0];return {arrival,departure,nights,adults,children};
}
function options(source,date){return [...(source.days.get(date)?.values()||[])].sort((a,b)=>order(a.code,b.code)||order(a.description,b.description));}
function report(source,date,keys){
 if(!iso(date)||date<source.from||date>source.to)throw Error('This saved journal does not cover that posting date. No count is available.');
 const selected=options(source,date).filter(p=>keys.includes(p.key));
 if(!selected.length)throw Error('Choose at least one posting description for this date.');
 const rows=[];let unassigned=0;
 for(const product of selected){unassigned+=product.unassigned;for(const [room,n] of product.rooms)rows.push({room,code:product.code,description:product.description,stay:stayFor(source,date,room),...n});}
 rows.sort((a,b)=>order(a.room,b.room)||order(a.code,b.code)||order(a.description,b.description));
 return {date,scope:source.scope,rows,unassigned,total:rows.reduce((n,r)=>n+r.total,0),roomCount:new Set(rows.map(r=>r.room)).size};
}
function dubaiDates(now=new Date()){
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now).map(x=>[x.type,x.value]));
 const today=[parts.year,parts.month,parts.day].join('-'),next=new Date(today+'T00:00:00Z');next.setUTCDate(next.getUTCDate()+1);return [today,next.toISOString().slice(0,10)];
}
function unavailable(source,date,today){
 if(date<source.from||date>source.to)return date>today?'No journal coverage for this future date. Journal shows postings, not a forecast.':'This saved journal does not cover this posting date.';
 if(!options(source,date).length)return 'No rows for this date in this saved export. This does not establish zero meals or packages.';
 return '';
}
function displayDate(iso){return new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(iso+'T00:00:00Z'));}
function sheet(result,property,{sample=false}={}){
 const count=n=>n==null?'Unknown':String(n),shortDate=d=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
 const table=rpt=>{
  const rows=rpt.rows.map(r=>`<tr><td><b>${esc(r.room)}</b></td><td><strong>${esc(r.description)}</strong><small>Code ${esc(r.code)}</small></td><td>${r.stay?`${esc(shortDate(r.stay.arrival))} to ${esc(shortDate(r.stay.departure))}`:'Unknown'}</td><td class="number">${count(r.stay?.nights)}</td><td class="number">${r.stay?.adults==null||r.stay?.children==null?'Unknown':`${r.stay.adults+r.stay.children}<small>${r.stay.adults} A / ${r.stay.children} C</small>`}</td><td class="number">${r.total}${r.credit||r.zero?`<small>${[r.credit&&r.credit+' credit',r.zero&&r.zero+' zero'].filter(Boolean).join(' · ')}</small>`:''}</td></tr>`).join('');
  const unknown=new Set(rpt.rows.filter(r=>r.stay?.nights==null||r.stay?.adults==null||r.stay?.children==null).map(r=>r.room)).size;
  return `<p class="summary"><span><b>${rpt.roomCount}</b> ${rpt.roomCount===1?'room':'rooms'}</span><span><b>${rpt.total}</b> journal ${rpt.total===1?'posting':'postings'}</span>${unknown?`<span><b>${unknown}</b> ${unknown===1?'room with':'rooms with'} unknown stay details</span>`:''}</p>${rpt.unassigned?`<p class="message">${rpt.unassigned} ${rpt.unassigned===1?'posting lacks':'postings lack'} a reportable room and ${rpt.unassigned===1?'is':'are'} not listed.</p>`:''}${rows?'<table><thead><tr><th>Room</th><th>Package / description</th><th>Stay dates</th><th class="number">Nights</th><th class="number">Booked pax</th><th class="number">Postings</th></tr></thead><tbody>'+rows+'</tbody></table>':'<p class="message">No room-level rows were available for the selected descriptions.</p>'}`;
 };
 const entries=result.entries||[result],dates=entries.map(e=>displayDate(e.date)).join(' and ');
 return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>F&amp;B package postings ${esc(result.date)}</title><style>
 @page{size:A4;margin:14mm}*{box-sizing:border-box}body{margin:0;color:#202a2c;background:white;font:14px/1.42 system-ui,sans-serif}main{max-width:940px;margin:auto;padding:25px}.report-head{border-top:5px solid #245d56;padding:13px 0 11px;border-bottom:1px solid #c6d4d2}.kicker{font-size:11px;letter-spacing:.13em;font-weight:700;color:#245d56;text-transform:uppercase}h1{font-size:32px;line-height:1.07;margin:7px 0 6px}h2{font-size:18px;margin:17px 0 6px;break-after:avoid}.meta{margin:0;color:#425254}.meta b{color:#202a2c}.warning{margin:12px 0;padding:8px 10px;border-left:3px solid #477b6f;background:#eef3f2}.summary{display:flex;flex-wrap:wrap;gap:6px 16px;margin:0 0 8px;color:#425254}.summary b{color:#20564f}.message{margin:0 0 7px;color:#425254}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border-bottom:1px solid #dee5e3;text-align:left;vertical-align:top;padding:8px 6px;overflow-wrap:anywhere}thead{display:table-header-group}th{background:#edf3f2;color:#204e48;font-size:11px}tr{break-inside:avoid}th:nth-child(1){width:11%}th:nth-child(2){width:28%}th:nth-child(3){width:21%}th:nth-child(4){width:10%}th:nth-child(5),th:nth-child(6){width:15%}.number{text-align:right;font-variant-numeric:tabular-nums}td small{display:block;color:#536064;margin-top:2px;font-size:10px;font-weight:400}footer{margin-top:16px;color:#425254;font-size:10px;break-inside:avoid}footer p{margin:0 0 10px}.handoff{display:grid;grid-template-columns:1fr 1fr;gap:8px 15px;color:#263334}.handoff span{border-bottom:1px solid #839693;padding-bottom:2px}.handoff span:last-child{grid-column:1/-1;margin-top:8px}button{font:inherit;padding:10px 14px;margin:0 0 12px;border:1px solid #477b6f;background:white;color:#245d56;font-weight:700;border-radius:4px}button:empty{display:none}@media(max-width:560px){main{padding:12px}h1{font-size:25px}th,td{padding:5px 3px;font-size:11px}td small{font-size:9px}}@media print{button{display:none!important}main{padding:0;max-width:none}body{font-size:11px}.warning,th,.report-head{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
 </style></head><body><main><button type="button" id="fnbPrint"></button><header class="report-head"><div class="kicker">${sample?'Sample only · ':''}Food &amp; Beverage · HotelOps</div><h1>${esc(property)}</h1><p class="meta"><b>Package posting handover</b> · ${esc(dates)}</p></header><p class="warning"><strong>Pax/covers: not in journal.</strong> Booked pax is room occupancy (A = adults, C = children), not meal covers. Nights are for the full stay, not package nights.</p>${entries.map(rpt=>`<section><h2>${esc(displayDate(rpt.date))}</h2>${rpt.message?'<p class="message">'+esc(rpt.message)+'</p>':table(rpt)}</section>`).join('')}<footer><p>Source: Opera Journal by Transaction Code and matching Reservation Detail where available. ${esc(result.scope)} Package inclusions and quantities are not verified. Posting counts include flagged credit/negative and zero entries.</p><div class="handoff"><span>Prepared by:</span><span>F&amp;B received by:</span><span>Notes:</span></div></footer></main></body></html>`;
}
function mount(host,source,property,guard,{now=new Date(),initialDates=null}={}){
 host.hidden=false; host.classList.add('fnb-report-card');
 const [today,tomorrow]=dubaiDates(now);
 host.innerHTML='<h3>F&amp;B package postings</h3><p class="osc-note">'+esc(caveat)+'</p><p class="osc-note">Saved journal: '+esc(displayDate(source.from))+' to '+esc(displayDate(source.to))+'. '+esc(source.scope)+'</p><div class="fnb-dates"><label class="fnb-date">Posting date <input aria-label="Posting date" type="date" class="fnb-day" required></label><label class="fnb-date">Second date (optional) <input aria-label="Second posting date" type="date" class="fnb-end"></label></div><div data-fnb-coverage aria-live="polite"></div><fieldset class="fnb-options"><legend>Choose posting descriptions</legend><div data-fnb-options></div></fieldset><div class="fnb-export"><p data-fnb-status class="osc-note" aria-live="polite"></p><button type="button" class="btn gold" data-fnb-print disabled>Print / Save PDF</button></div>';
 const date=host.querySelector('.fnb-day'),end=host.querySelector('.fnb-end'),coverage=host.querySelector('[data-fnb-coverage]'),choices=host.querySelector('[data-fnb-options]'),status=host.querySelector('[data-fnb-status]'),button=host.querySelector('[data-fnb-print]');
 const chosen=()=>[...choices.querySelectorAll('input:checked')].map(x=>x.value);
 const dates=()=>[...new Set([date.value,end.value].filter(iso))].sort();
 const entries=keys=>dates().map(d=>{const message=unavailable(source,d,today)||(!options(source,d).some(p=>keys.includes(p.key))?'No selected descriptions for this posting date in the saved export.':'');return message?{date:d,message}:report(source,d,keys);});
 const refresh=()=>{const keys=chosen();button.disabled=!keys.length;const summaries=keys.length?entries(keys):[];const total=summaries.reduce((n,r)=>n+(r.total||0),0),absent=summaries.reduce((n,r)=>n+(r.unassigned||0),0);if(keys.length)status.textContent=total+' selected room posting(s)'+(absent?' · '+absent+' without a reportable room':'')+'.';else status.textContent=choices.childElementCount?'Select only the codes or descriptions you want printed.':'No posting descriptions are available for these dates.';};
 function change(){choices.replaceChildren();coverage.replaceChildren();button.disabled=true;
  if(!iso(date.value)){status.textContent='Choose a posting date.';return;}
  const products=new Map();
  for(const d of dates()){
   const warning=unavailable(source,d,today);
   const n=host.ownerDocument.createElement('p');n.className='osc-note';n.textContent=displayDate(d)+': '+(warning||'Posted entries available in this saved export.');coverage.append(n);
   if(!warning)for(const p of options(source,d))products.set(p.key,p);
  }
  for(const p of [...products.values()].sort((a,b)=>order(a.code,b.code)||order(a.description,b.description))){const label=host.ownerDocument.createElement('label'),input=host.ownerDocument.createElement('input'),text=host.ownerDocument.createElement('span');input.type='checkbox';input.value=p.key;text.textContent=p.code+' · '+p.description;label.append(input,text);choices.append(label);}
  refresh();
 }
 date.value=initialDates?.[0]||today;end.value=initialDates?initialDates[1]:tomorrow;date.addEventListener('input',change);end.addEventListener('input',change);choices.addEventListener('change',refresh);change();
 button.addEventListener('click',()=>{try{guard();const out={date:date.value,scope:source.scope,entries:entries(chosen())},win=W.open('','_blank');if(!win)throw Error('Allow the report window to open, then try again.');win.opener=null;win.document.open();win.document.write(sheet(out,property));win.document.close();const print=win.document.getElementById('fnbPrint');print.textContent='Print / Save PDF';print.addEventListener('click',()=>win.print());win.focus();}catch(e){status.textContent=e.message;}});
}
const api={prepare,prepareStays,options,report,sheet,mount,dubaiDates,unavailable};if(typeof module==='object'&&module.exports)module.exports=api;else W.OperaFnb=api;
})(typeof window==='object'?window:globalThis);
