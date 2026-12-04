'use strict';
const fs=require('node:fs'),path=require('node:path'),Core=require('../opera-scan-core'),Parsers=require('../manual-upsells');
const ROOT=path.join(__dirname,'..'),MAX_BYTES=4*1024*1024,MAX_PDF_BYTES=16*1024*1024,MAX_TAX_BYTES=16*1024*1024;
const byId=(page,id)=>page.locator('[id='+JSON.stringify(id)+']');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function settle(page){await sleep(250);await page.waitForFunction(()=>!window.__hoOperaScanDom.busy(),null,{timeout:15000});await sleep(150);}
async function toggle(page,field,checked){
 if(field.checked===checked)return;
 const label=page.locator('label[for='+JSON.stringify(field.id)+']:visible');
 if(await label.count()!==1)throw Error('The report option '+field.label+' has no unique visible label.');
 await label.click();if(await byId(page,field.id).isVisible())await byId(page,field.id).press('Tab').catch(()=>{});else await page.keyboard.press('Tab');await settle(page);
}
async function prepareAdf(page,kind,target,period,journalCodes,activity,journalAmountBasis='NET'){
 let state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);
 if(!state?.matched)return {issue:'The selected report parameters do not match the requested report.'};
 if(kind==='reservations'){
  const stay=state.fields.filter(f=>f.type==='radio'&&/^Stay Dates$/i.test(f.label));if(stay.length!==1)return {issue:'The Reservation Detail stay-date scope could not be verified.'};await toggle(page,stay[0],true);await page.waitForFunction(()=>__hoOperaReports.adf('reservations')?.fields.some(f=>f.type==='checkbox'&&/^Departures$/i.test(f.label)),null,{timeout:7000}).catch(()=>{});state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);
  const departed=state.fields.filter(f=>f.type==='checkbox'&&/^Departures$/i.test(f.label));if(departed.length!==1)return {issue:'The Reservation Detail option to include departed stays could not be verified.'};await toggle(page,departed[0],true);
  for(const label of ['Reservations','Room Assignment']){const field=state.fields.filter(f=>f.type==='select-one'&&f.label===label),option=field[0]?.options?.filter(o=>/^All Reservations$/i.test(o.text.trim()));if(field.length!==1||option?.length!==1)return {issue:'The complete Reservation Detail selection could not be verified.'};await byId(page,field[0].id).selectOption(option[0].value);await settle(page);}
  for(const f of state.fields.filter(f=>f.type==='checkbox'&&/^(Departure Date Changes Only|VIP Only|Zero Rates Only|Checked In Today|Cancellations)$/i.test(f.label)))await toggle(page,f,false);
  const property=state.fields.filter(f=>f.type==='radio'&&/^Current Property$/i.test(f.label));if(property.length===1)await toggle(page,property[0],true);
  for(const f of state.fields.filter(f=>/^Arrival Time - (From|To)$/i.test(f.label))){await byId(page,f.id).fill(/From$/i.test(f.label)?'00:00':'23:59');await byId(page,f.id).press('Tab');await settle(page);}
  state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);
 }
 if(kind==='changes'){
  const code={new:'NEW',update:'UPDATE RESERVATION'}[activity];if(!code)return {issue:'A separate New Reservation or Update Reservation activity scope is required.'};
  for(const [label,value] of [['Activity Group','REP_RESERVATION'],['Activity Type',code],['Description','product'],['From Time','00:00'],['To Time','23:59']]){const found=state.fields.filter(f=>f.type==='text'&&f.label===label);if(!found.length&&/^(From|To) Time$/.test(label)){const from=state.fields.find(f=>f.label==='From Date')?.value,to=state.fields.find(f=>f.label==='To Date')?.value;if(from&&to&&from!==to)continue;}if(found.length!==1)return {issue:'The activity-log '+label+' control could not be verified.'};if(found[0].value!==value){await byId(page,found[0].id).fill(value);await byId(page,found[0].id).press('Tab');await settle(page);}}
  state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);
  if(state.fields.find(f=>f.label==='Activity Group')?.value!=='REP_RESERVATION'||state.fields.find(f=>f.label==='Activity Type')?.value!==code||state.fields.find(f=>f.type==='text'&&f.label==='Description')?.value!=='product')return {issue:'Opera did not accept the requested activity-log scope.'};
 }
 const input=state.fields.filter(f=>!['hidden','radio','checkbox','button','submit'].includes(f.type));
 const first=input.filter(f=>/^(From Date|Start Date|Begin Date|Business Date From)$/i.test(f.label)),last=input.filter(f=>/^(To Date|Through Date|End Date|Business Date To)$/i.test(f.label));
 if(first.length!==1||last.length!==1)return {issue:'The report needs verified start and end date controls.'};
 const code=input.filter(f=>/^Transaction Code$/i.test(f.label));
 for(const f of input){if(first.includes(f)||last.includes(f)||kind==='journal'&&code.includes(f))continue;if(/^Property$/i.test(f.label)&&f.value===target.property)continue;if(kind==='changes'&&(/^Activity Group$/i.test(f.label)&&f.value==='REP_RESERVATION'||/^Activity Type$/i.test(f.label)&&f.value==={new:'NEW',update:'UPDATE RESERVATION'}[activity]||/^From Time$/i.test(f.label)&&f.value==='00:00'||/^To Time$/i.test(f.label)&&f.value==='23:59'||/^Description$/i.test(f.label)&&f.value==='product'))continue;if(kind==='reservations'&&(/^Arrival Time - From$/i.test(f.label)&&f.value==='00:00'||/^Arrival Time - To$/i.test(f.label)&&f.value==='23:59'))continue;if(f.value&&!/^(all( codes)?|any|select|choose|[-–—*]+)$/i.test(f.value.trim()))return {issue:'The report is restricted by '+(f.label||'an unidentified parameter')+'. Its settings need review.'};}
 if(kind==='journal'){
  const revenue=state.fields.filter(f=>f.type==='radio'&&new RegExp('^'+(journalAmountBasis==='GROSS'?'Gross':'Net')+' Revenue$','i').test(f.label)),other=state.fields.filter(f=>f.type==='radio'&&new RegExp('^'+(journalAmountBasis==='GROSS'?'Net':'Gross')+' Revenue$','i').test(f.label)),negative=state.fields.filter(f=>f.type==='checkbox'&&/^Negative Postings Only$/i.test(f.label)),notes=state.fields.filter(f=>f.type==='checkbox'&&/^Supplement\/Reference\/Credit Card Number$/i.test(f.label));
  if(revenue.length!==1||other.length!==1||negative.length!==1||notes.length!==1)return {issue:'The journal '+journalAmountBasis.toLowerCase()+'-revenue, reversal and reference options could not be verified.'};
  await toggle(page,revenue[0],true);await toggle(page,negative[0],false);await toggle(page,notes[0],true);
  if(code.length!==1)return {issue:'The journal transaction-code control could not be verified.'};await byId(page,code[0].id).fill(journalCodes.join(','));await byId(page,code[0].id).press('Tab');await settle(page);
 }
 for(const [f,value] of [[first[0],period.from],[last[0],period.to]]){
  if(f.readOnly||f.disabled)return {issue:'The report dates are not editable.'};let out=value;
  if(f.type!=='date'){const d=f.placeholder.match(/dd([/. -])mm\1yyyy/i),y=f.placeholder.match(/yyyy([/. -])mm\1dd/i);if(d)out=[value.slice(8),value.slice(5,7),value.slice(0,4)].join(d[1]);else if(y)out=value.split('-').join(y[1]);else return {issue:'The report date format could not be verified.'};}
  await byId(page,f.id).fill(out);await byId(page,f.id).press('Tab');await settle(page);
 }
 state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);
 let a=state?.fields.find(f=>f.id===first[0].id),b=state?.fields.find(f=>f.id===last[0].id);
 const normal=value=>require('../manual-upsells').date(value);
 if(state?.matched&&normal(a?.value)===period.from&&normal(b?.value)!==period.to){const dmy=last[0].placeholder.match(/dd([/. -])mm\1yyyy/i),ymd=last[0].placeholder.match(/yyyy([/. -])mm\1dd/i),value=last[0].type==='date'?period.to:dmy?[period.to.slice(8),period.to.slice(5,7),period.to.slice(0,4)].join(dmy[1]):ymd?period.to.split('-').join(ymd[1]):'';if(!value)return {issue:'The report end-date format is not verified.'};await byId(page,last[0].id).fill(value);await byId(page,last[0].id).press('Tab');await settle(page);state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);a=state?.fields.find(f=>f.id===first[0].id);b=state?.fields.find(f=>f.id===last[0].id);}
 if(!state?.matched||normal(a?.value)!==period.from||normal(b?.value)!==period.to)return {issue:'Opera changed the report dates while they were being entered. No report was requested.'};
 if(kind==='journal'){
  const basisLabel=journalAmountBasis==='GROSS'?'Gross':'Net',otherLabel=journalAmountBasis==='GROSS'?'Net':'Gross';
  if(state.fields.filter(f=>f.type==='radio'&&new RegExp('^'+basisLabel+' Revenue$','i').test(f.label)&&f.checked).length!==1||state.fields.some(f=>f.type==='radio'&&new RegExp('^'+otherLabel+' Revenue$','i').test(f.label)&&f.checked)||state.fields.some(f=>f.type==='checkbox'&&/^Negative Postings Only$/i.test(f.label)&&f.checked))return {issue:'Opera did not retain the complete '+journalAmountBasis.toLowerCase()+'-revenue journal options.'};
  const rawCodes=state.fields.find(f=>f.id===code[0].id)?.value;if(typeof rawCodes!=='string')return {issue:'The accepted journal transaction codes could not be read.'};const actual=rawCodes.split(/[,;\s]+/).filter(Boolean).sort();if(journalCodes.length?JSON.stringify(actual)!==JSON.stringify([...journalCodes].sort()):rawCodes.trim()&&!/^all(?: codes)?$/i.test(rawCodes.trim()))return {issue:'Opera did not accept the requested journal transaction codes. No filtered export was treated as a full journal.'};
 }
 return {ok:true,adf:true,format:kind==='changes'?'pdf':'txt',codes:kind==='journal'?journalCodes:undefined,...(kind==='journal'?{amountBasis:journalAmountBasis}:{}),guard:state.fields.map(f=>({id:f.id,value:f.value,checked:!!f.checked}))};
}
async function verifyAdf(page,kind,prep){const state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);return !!state?.matched&&prep.guard.every(f=>{const now=state.fields.find(x=>x.id===f.id);return now&&now.value===f.value&&!!now.checked===f.checked;});}
// Only this action's main page and fresh report popups may supply a file.
// Oracle can deliver text/PDF inline from reportviewer, or download from the popup.
async function reportCollector(page,kind){
 const context=page.context(),origin=new URL(page.url()).origin,limit=kind==='changes'?MAX_PDF_BYTES:kind==='tax'?MAX_TAX_BYTES:MAX_BYTES;
 const sessions=[],popups=[],handlers=[],pending=new Set();let data=null,stopped=false,tooLarge=0,failure='',seen=false,transport='';
 const accept=(bytes,via)=>{if(stopped||data)return;if(bytes.length>limit){tooLarge=bytes.length;return;}if(kind==='changes'&&bytes.subarray(0,5).toString()!=='%PDF-')return;data=bytes;transport=via;};
 const native=async(download,owner)=>{seen=true;try{const file=await download.path();if(stopped)return;if(!file||await download.failure()){failure='Opera did not finish downloading this report.';return;}const stat=fs.statSync(file);if(!stat.size){failure='Opera returned an empty report file.';return;}if(stat.size>limit){tooLarge=stat.size;return;}accept(fs.readFileSync(file),owner===page?'page-download':'popup-download');}catch(_){if(!stopped)failure='Opera could not finish saving the downloaded report.';}};
 const attach=async owner=>{
  if(stopped)return;
  // Register immediately, before awaiting the opener: an attachment can arrive during popup creation.
  const onDownload=d=>{const task=(async()=>{if(owner===page||await owner.opener()===page)await native(d,owner);})().catch(()=>{});pending.add(task);task.finally(()=>pending.delete(task));};
  owner.on('download',onDownload);handlers.push([owner,onDownload]);
  if(owner!==page){if(await owner.opener()!==page){owner.off('download',onDownload);return;}popups.push(owner);}if(stopped)return;
  try{const session=await context.newCDPSession(owner);if(stopped){await session.detach().catch(()=>{});return;}sessions.push(session);session.on('Fetch.requestPaused',async event=>{
   try{
    const url=new URL(event.request.url),type=event.responseHeaders?.find(h=>h.name.toLowerCase()==='content-type')?.value||'';
    const supported=kind==='changes'?/^application\/pdf(?:;|$)/i.test(type):/^(?:text\/(?:plain|csv|tab-separated-values)|application\/(?:octet-stream|csv|x-download))(?:;|$)/i.test(type);
    if(!stopped&&url.origin===origin&&/\/operacloud\/reportviewer$/i.test(url.pathname)&&event.responseStatusCode===200&&supported){
     seen=true;const length=Number(event.responseHeaders?.find(h=>h.name.toLowerCase()==='content-length')?.value||0);
     if(length>limit)tooLarge=length;
     else{const body=await session.send('Fetch.getResponseBody',{requestId:event.requestId});accept(Buffer.from(body.body,body.base64Encoded?'base64':'utf8'),kind==='changes'?'inline-pdf':'inline-text');}
    }
   }catch(_){}finally{await session.send('Fetch.continueRequest',{requestId:event.requestId}).catch(()=>{});}
  });await session.send('Fetch.enable',{patterns:[{urlPattern:origin+'/*/operacloud/reportviewer*',requestStage:'Response'}]});}catch(_){}
 };
 // Context responses include a popup's very first navigation, before its page event
 // can install CDP interception. A direct inline text export needs this path.
 const onResponse=response=>{const task=(async()=>{try{
  const url=new URL(response.url());if(stopped||url.origin!==origin||!/\/operacloud\/reportviewer$/i.test(url.pathname)||response.status()!==200)return;
  const owner=response.request().frame().page();if(owner!==page&&await owner.opener()!==page)return;
  const headers=response.headers(),type=headers['content-type']||'',supported=kind==='changes'?/^application\/pdf(?:;|$)/i.test(type):/^(?:text\/(?:plain|csv|tab-separated-values)|application\/(?:octet-stream|csv|x-download))(?:;|$)/i.test(type);
  if(!supported)return;seen=true;const length=Number(headers['content-length']||0);if(length>limit){tooLarge=length;return;}accept(await response.body(),kind==='changes'?'inline-pdf':'inline-text');
 }catch(_){}})();pending.add(task);task.finally(()=>pending.delete(task));};
 const onPage=popup=>{const task=attach(popup).catch(()=>{});pending.add(task);task.finally(()=>pending.delete(task));};context.on('response',onResponse);context.on('page',onPage);await attach(page);
 return {read:()=>({data,tooLarge,failure,seen,transport}),close:async()=>{stopped=true;context.off('response',onResponse);context.off('page',onPage);for(const [owner,handler]of handlers)owner.off('download',handler);for(const session of sessions){await session.send('Fetch.disable').catch(()=>{});await session.detach().catch(()=>{});}for(const popup of popups)await popup.close().catch(()=>{});}};
}
// Older runners may still have the strict cents-only parser cached. Validate a
// structural copy, preserving the original export bytes and exact amounts below.
function parseJournalExport(text){
 try{return Parsers.parseJournal(text);}catch(error){
  if(!/Unrecognized amount/.test(error.message))throw error;
  const lines=text.replace(/\r\n?/g,'\n').split('\n'),h=lines.slice(0,40).findIndex(l=>l.split('\t').includes('TRX_NO'));if(h<0)throw error;
  const cols=lines[h].split('\t'),id=cols.indexOf('TRX_NO'),indices=['CASHIER_DEBIT','CASHIER_CREDIT'].map(k=>cols.indexOf(k)),seen=new Map();
  for(let n=h+1;n<lines.length;n++){const cells=lines[n].split('\t');if(!/^\d+$/.test(cells[id]||''))continue;if(seen.has(cells[id])&&seen.get(cells[id])!==lines[n])throw Error('Conflicting copies of a journal transaction.');seen.set(cells[id],lines[n]);for(const i of indices){const v=(cells[i]||'').trim().replace(/,/g,'').replace(/^\((.*)\)$/,'-$1');if(v&&!/^-?(?:\d+(?:\.\d{1,12})?|\.\d{1,12})$/.test(v))throw error;if(Math.abs(Number(v||0))*100>Number.MAX_SAFE_INTEGER)throw error;if(Parsers.amount(v)===null)cells[i]='0';}lines[n]=cells.join('\t');}
  return Parsers.parseJournal(lines.join('\n'));
 }
}
async function collectReport(page,kind,target,period,{timeoutMs=1200000,cancel=async()=>false,journalCodes=[],journalAmountBasis='NET',activity='',progress=async()=>{},onValidationFailure=async()=>{}}={}){
 if(kind==='journal'&&!['NET','GROSS'].includes(journalAmountBasis))return {kind,state:'unavailable',reason:'Choose a supported journal amount basis: Net Revenue or Gross Revenue.',inventory:[]};
 const adapter=fs.readFileSync(path.join(ROOT,'tools/hotelops-opera-reports.console.js'),'utf8');
 await page.addScriptTag({content:adapter});let opened=false,adf=false,searched=false;
 for(let i=0;i<18;i++){
  if(await cancel())throw Error('SCAN_CANCELLED');
  const state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);
  if(state?.stage==='parameters'&&state.matched){opened=true;adf=true;break;}
  if(state?.stage==='catalog'){
   if(state.issue)return {kind,state:'unavailable',reason:state.issue,inventory:[]};
   if(!searched){await byId(page,state.query.id).fill(state.search);await byId(page,state.query.id).press('Tab');const search=page.getByRole('button',{name:'Search',exact:true});if(await search.count()!==1)return {kind,state:'unavailable',reason:'The catalog Search action is not unique.',inventory:[]};await search.click();searched=true;await settle(page);continue;}
   if(state.rows.length>1)return {kind,state:'unavailable',reason:'Several configured reports match. No template was guessed.',inventory:[]};
   if(state.rows.length===1){await byId(page,state.rows[0].id).click();const edit=page.getByRole('button',{name:'Edit Report Parameters',exact:true});if(await edit.count()!==1)return {kind,state:'unavailable',reason:'The report parameters action is not unique.',inventory:[]};await edit.click();await settle(page);continue;}
   await sleep(400);continue;
  }
  const route=await page.evaluate(k=>__hoOperaReports.open(k),kind);
  if(route==='report'){opened=true;break;}
  if(route==='unavailable')break;
  await page.waitForTimeout(400);
 }
 const inventory=await page.evaluate(()=>__hoOperaReports.inventory());
 let step='find';const blocked=reason=>({kind,state:'unavailable',reason,inventory,found:opened,step});
 if(!opened)return blocked('The required report was not found in the supported Reports navigation.');
 step='parameters';await page.waitForTimeout(500);
 // Read property again from the same reader; a report screen may have no guest rows.
 const prop=await page.evaluate(()=>__hoOperaScanDom.property());
 if(prop!==target.property)return blocked('The report property differs from the selected hotel.');
 if(kind==='changes'&&activity&&!adf)return blocked('This report layout does not verify the separate New Reservation and Update Reservation filters.');
 await progress('Checking '+(kind==='changes'?(activity==='new'?'New Reservation':'Update Reservation')+' activity log':kind==='journal'?'journal':kind==='reservations'?'Reservation Detail':'tax journal')+' filters · '+period.from+' → '+period.to+'.');
 const prep=adf?await prepareAdf(page,kind,target,period,journalCodes,activity,journalAmountBasis):await page.evaluate(args=>__hoOperaReports.prepare(...args),[kind,period.from,period.to]);
 if(!prep.ok)return blocked(prep.issue);
 await page.waitForTimeout(250);
 if(!(adf?await verifyAdf(page,kind,prep):await page.evaluate(p=>__hoOperaReports.verify(p),prep)))return blocked('Opera changed the report parameters before downloading. The report was not requested.');
 if(await page.evaluate(()=>__hoOperaScanDom.property())!==target.property)return blocked('Opera changed hotel before downloading.');
 if(await cancel())throw Error('SCAN_CANCELLED');
 step='download';const collector=await reportCollector(page,kind);let data,transport='';
 try{
  if(adf&&kind!=='changes'){
   const format=page.getByRole('button',{name:/^Download As(?:\.\.\.|…)?$/i});if(await format.count()!==1)return blocked('The report-format action is not unique.');await format.click();
   await page.getByText('Delimited Data',{exact:true}).waitFor({state:'visible',timeout:10000}).catch(()=>{});
   const option=page.getByText('Delimited Data',{exact:true});if(await option.count()!==1||!await option.isVisible())return blocked('The verified Delimited Data export option is unavailable.');
   if(!await verifyAdf(page,kind,prep)||await page.evaluate(()=>__hoOperaScanDom.property())!==target.property)return blocked('Opera changed the report parameters before download. No report was requested.');
   await option.click();await settle(page);
  }
  if(await cancel())throw Error('SCAN_CANCELLED');
  const fired=collector.read().seen||await (adf?(async()=>{const button=page.getByRole('button',{name:kind==='changes'?'Preview / Download':'Download',exact:true});if(await button.count()!==1)return false;if(!await verifyAdf(page,kind,prep))return false;await button.click();return true;})():page.evaluate(()=>__hoOperaReports.download()));
  if(!fired)return blocked('The report download control is not supported in this layout.');
  const waitingName=kind==='reservations'?'Reservation Detail':kind==='journal'?'Journal':kind==='changes'?(activity==='new'?'New Reservation log':'Update Reservation log'):'Tax journal';
  await progress('Waiting for Opera’s finished '+waitingName+' · '+period.from+' → '+period.to+'.');
  const began=Date.now(),deadline=began+Math.max(300,Math.min(1200000,Number(timeoutMs)||1200000));let beat=began;
  // Opera can take many minutes to build a report. Wait up to 20 minutes, say so every 30 seconds, and stop at once if the user taps Stop.
  while(!collector.read().data&&!collector.read().tooLarge&&!collector.read().failure&&Date.now()<deadline){if(await cancel())throw Error('SCAN_CANCELLED');if(Date.now()-beat>=30000){beat=Date.now();const s=Math.round((beat-began)/1000);await progress('Waiting for Opera’s finished '+waitingName+' · '+period.from+' → '+period.to+' ('+Math.floor(s/60)+'m '+String(s%60).padStart(2,'0')+'s). Tap Stop any time.');}await sleep(300);}
  const output=collector.read();if(output.tooLarge)return blocked('The report exceeds its collection limit (4 MB journal/reservations, 16 MB tax/PDF). Choose a shorter report period.');
  if(output.failure&&!output.data)return blocked(output.failure);data=output.data;transport=output.transport;
  if(!data)return blocked('Report found, but Opera did not finish returning its export file. Scan this report again; the other collected reports remain in run history.');
 }finally{await collector.close();}
 step='validate';
 let rows=0;
 try{
  if(kind==='changes'){if(data.subarray(0,5).toString()!=='%PDF-')throw Error('Not PDF');}
  else{const text=data.toString('utf8');let parsed;if(kind==='tax'){const lines=text.replace(/\r/g,'').split('\n'),head=lines.findIndex(l=>['TAX_TRX_CODE','NAME_ID','ROOM','DISPLAY_NAME','CHAR_TRX_DATE'].every(k=>l.split('\t').includes(k)));if(head<0||!lines[head].includes('TAX_AMOUNT'))throw Error('Invalid tax report');const columns=lines[head].split('\t'),entries=lines.slice(head+1).map(l=>l.split('\t')).filter(c=>c.length>=columns.length),dateIndex=columns.indexOf('CHAR_TRX_DATE');rows=entries.length;if(!rows||entries.some(c=>{const day=Parsers.date(c[dateIndex]);return !Core.iso(day)||day<period.from||day>period.to;}))throw Error('Empty tax report or date coverage mismatch');}else{parsed=kind==='journal'?parseJournalExport(text):Parsers.parseReservations(text);rows=parsed.rows.length;}
   if(kind==='journal'&&parsed.rows.some(r=>{const day=Parsers.date(r.BUSINESS_DATE);return !Core.iso(day)||day<period.from||day>period.to;}))throw Error('Report date coverage mismatch');
  }
 }catch(error){
  await onValidationFailure({kind,bytes:data});
  // Structural diagnostics only: never include guest rows, identifiers or references.
  const message=String(error?.message||''),issue=/missing columns/i.test(message)?'columns':/date coverage/i.test(message)?'dates':/truncated|incomplete/i.test(message)?'truncated':/Conflicting copies/i.test(message)?'duplicates':/amount/i.test(message)?'amounts':/No transactions|No reservations|boundaries/i.test(message)?'empty-or-layout':'format';
  const columns=data.toString('utf8').replace(/^\uFEFF/,'').split(/\r?\n/).slice(0,40).find(line=>line.includes('\t')&&/TRX_NO|CONFIRMATION_NO/.test(line))?.split('\t').filter(v=>/^[A-Z][A-Z0-9_]{1,60}$/.test(v)).slice(0,150)||[];
  const detail={columns:'its required columns could not be verified',dates:'its posting dates did not match the requested period',truncated:'its exported row layout could not be read safely',duplicates:'it contained conflicting transaction copies',amounts:'an exported amount could not be read safely','empty-or-layout':'no supported records were found',format:'its format could not be verified'}[issue];
  return {...blocked('The report downloaded, but '+detail+'. It was not loaded into the audit.'),validation:{issue,bytes:data.length,columns,...(issue==='truncated'?{structure:(()=>{const lines=data.toString('utf8').replace(/\r\n?/g,'\n').split('\n'),n=Number(message.match(/line (\d+)/)?.[1]||0)-1;return {line:n+1,fieldCounts:lines.slice(Math.max(0,n-1),n+4).map(l=>l.split('\t').length),startTypes:lines.slice(Math.max(0,n-1),n+4).map(l=>/^[YN]\t/.test(l)?'journal-prefix':/^\t/.test(l)?'blank-prefix':'other')};})()}:{} )}};
 }
 const still=await page.evaluate(()=>__hoOperaScanDom.property());if(still!==target.property)return blocked('Opera changed hotel during the download.');
 return {kind,state:'collected',found:true,transport,name:({journal:'finjrnlbytrans',reservations:'res_detail',changes:'User Activity Log'+(activity?' - '+(activity==='new'?'New Reservation':'Update Reservation'):''),tax:'finjrnlbytax'}[kind])+'-'+period.from+'-'+period.to+'.'+prep.format,type:prep.format==='pdf'?'application/pdf':'text/plain',base64:data.toString('base64'),bytes:data.length,rows,period,inventory,...(kind==='journal'&&Array.isArray(prep.codes)?{codes:prep.codes,codeScope:prep.codes.length?'selected':'all'}:{}),...(adf&&kind==='journal'?{amountBasis:prep.amountBasis}:{}),...(kind==='changes'&&activity?{activity,searchText:'product'}:{} )};
}
module.exports={collectReport,reportCollector,MAX_BYTES,MAX_PDF_BYTES,MAX_TAX_BYTES};
