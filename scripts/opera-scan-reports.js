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
 await label.click();await byId(page,field.id).press('Tab').catch(()=>{});await settle(page);
}
async function prepareAdf(page,kind,target,period,journalCodes,activity){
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
  const net=state.fields.filter(f=>f.type==='radio'&&/^Net Revenue$/i.test(f.label)),negative=state.fields.filter(f=>f.type==='checkbox'&&/^Negative Postings Only$/i.test(f.label)),notes=state.fields.filter(f=>f.type==='checkbox'&&/^Supplement\/Reference\/Credit Card Number$/i.test(f.label));
  if(net.length!==1||negative.length!==1||notes.length!==1)return {issue:'The journal net-revenue, reversal and reference options could not be verified.'};
  await toggle(page,net[0],true);await toggle(page,negative[0],false);await toggle(page,notes[0],true);
  if(journalCodes.length){if(code.length!==1)return {issue:'The journal transaction-code control could not be verified.'};await byId(page,code[0].id).fill(journalCodes.join(','));await byId(page,code[0].id).press('Tab');await settle(page);}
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
  if(!state.fields.find(f=>f.type==='radio'&&/^Net Revenue$/i.test(f.label))?.checked||state.fields.some(f=>f.type==='checkbox'&&/^Negative Postings Only$/i.test(f.label)&&f.checked))return {issue:'Opera did not retain the complete net-revenue journal options.'};
  if(journalCodes.length){const actual=state.fields.find(f=>f.id===code[0].id)?.value.split(/[,;\s]+/).filter(Boolean).sort();if(JSON.stringify(actual)!==JSON.stringify([...journalCodes].sort()))return {issue:'Opera did not accept the requested journal transaction codes.'};}
 }
 return {ok:true,adf:true,format:kind==='changes'?'pdf':'txt',codes:kind==='journal'?journalCodes:undefined,guard:state.fields.map(f=>({id:f.id,value:f.value,checked:!!f.checked}))};
}
async function verifyAdf(page,kind,prep){const state=await page.evaluate(k=>__hoOperaReports.adf(k),kind);return !!state?.matched&&prep.guard.every(f=>{const now=state.fields.find(x=>x.id===f.id);return now&&now.value===f.value&&!!now.checked===f.checked;});}
// Oracle's PDF action opens an inline viewer, which is not a Playwright download.
// Capture only a fresh PDF response from this action's same-origin report-viewer popup.
async function pdfCollector(page){
 const context=page.context(),origin=new URL(page.url()).origin,sessions=[],popups=[];let data=null,stopped=false,tooLarge=false;
 const attach=async popup=>{
  if(stopped||await popup.opener()!==page)return;
  popups.push(popup);let session;
  try{session=await context.newCDPSession(popup);sessions.push(session);session.on('Fetch.requestPaused',async event=>{
   try{
    const url=new URL(event.request.url),type=event.responseHeaders?.find(h=>h.name.toLowerCase()==='content-type')?.value||'';
    if(!stopped&&url.origin===origin&&/\/operacloud\/reportviewer$/i.test(url.pathname)&&event.responseStatusCode===200&&/^application\/pdf(?:;|$)/i.test(type)){
     const length=Number(event.responseHeaders?.find(h=>h.name.toLowerCase()==='content-length')?.value||0);
     if(length>MAX_PDF_BYTES)tooLarge=length;
     else{const body=await session.send('Fetch.getResponseBody',{requestId:event.requestId}),bytes=Buffer.from(body.body,body.base64Encoded?'base64':'utf8');if(bytes.length>MAX_PDF_BYTES)tooLarge=bytes.length;else if(bytes.subarray(0,5).toString()==='%PDF-')data=bytes;}
    }
   }catch(_){}finally{await session.send('Fetch.continueRequest',{requestId:event.requestId}).catch(()=>{});}
  });await session.send('Fetch.enable',{patterns:[{urlPattern:origin+'/*/operacloud/reportviewer*',requestStage:'Response'}]});
  }catch(_){} // Unsupported popup transport remains an unavailable report, never a collected preview.
 };
 context.on('page',attach);
 return {read:()=>({data,tooLarge}),close:async()=>{stopped=true;context.off('page',attach);for(const s of sessions){await s.send('Fetch.disable').catch(()=>{});await s.detach().catch(()=>{});}for(const p of popups)await p.close().catch(()=>{});}};
}
async function collectReport(page,kind,target,period,{cancel=async()=>false,journalCodes=[],activity='',progress=async()=>{}}={}){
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
 const blocked=reason=>({kind,state:'unavailable',reason,inventory});
 if(!opened)return blocked('The required report was not found in the supported Reports navigation.');
 await page.waitForTimeout(500);
 // Read property again from the same reader; a report screen may have no guest rows.
 const prop=await page.evaluate(()=>__hoOperaScanDom.property());
 if(prop!==target.property)return blocked('The report property differs from the selected hotel.');
 if(kind==='changes'&&activity&&!adf)return blocked('This report layout does not verify the separate New Reservation and Update Reservation filters.');
 await progress('Checking '+(kind==='changes'?(activity==='new'?'New Reservation':'Update Reservation')+' activity log':kind==='journal'?'journal':kind==='reservations'?'Reservation Detail':'tax journal')+' filters · '+period.from+' → '+period.to+'.');
 const prep=adf?await prepareAdf(page,kind,target,period,journalCodes,activity):await page.evaluate(args=>__hoOperaReports.prepare(...args),[kind,period.from,period.to]);
 if(!prep.ok)return blocked(prep.issue);
 await page.waitForTimeout(250);
 if(!(adf?await verifyAdf(page,kind,prep):await page.evaluate(p=>__hoOperaReports.verify(p),prep)))return blocked('Opera changed the report parameters before downloading. The report was not requested.');
 if(await page.evaluate(()=>__hoOperaScanDom.property())!==target.property)return blocked('Opera changed hotel before downloading.');
 if(await cancel())throw Error('SCAN_CANCELLED');
 if(adf&&kind!=='changes'){
  const format=page.getByRole('button',{name:/^Download As(?:\.\.\.|…)?$/i});if(await format.count()!==1)return blocked('The report-format action is not unique.');await format.click();
  await page.getByText('Delimited Data',{exact:true}).waitFor({state:'visible',timeout:10000}).catch(()=>{});
  const option=page.getByText('Delimited Data',{exact:true});if(await option.count()!==1||!await option.isVisible())return blocked('The verified Delimited Data export option is unavailable.');
  if(!await verifyAdf(page,kind,prep)||await page.evaluate(()=>__hoOperaScanDom.property())!==target.property)return blocked('Opera changed the report parameters before download. No report was requested.');
  await option.click();await settle(page);
 }
 if(await cancel())throw Error('SCAN_CANCELLED');
 let data,download=null;const pdf=adf&&kind==='changes'?await pdfCollector(page):null;
 const onDownload=d=>{download=d;};page.on('download',onDownload);
 try{
  const fired=adf?await (async()=>{const button=page.getByRole('button',{name:kind==='changes'?'Preview / Download':'Download',exact:true});if(await button.count()!==1)return false;if(!await verifyAdf(page,kind,prep))return false;await button.click();return true;})():await page.evaluate(()=>__hoOperaReports.download());
  if(!fired)return blocked('The report download control is not supported in this layout.');
  await progress(pdf?'Opera is generating the '+(activity==='new'?'New Reservation':'Update Reservation')+' PDF. Waiting for the finished file.':'Opera is generating the report. Waiting for its completed download.');
  const deadline=Date.now()+(pdf?180000:60000);
  while(!download&&!pdf?.read().data&&!pdf?.read().tooLarge&&Date.now()<deadline){if(await cancel())throw Error('SCAN_CANCELLED');await sleep(500);}
  if(pdf?.read().tooLarge)return blocked('The activity log exceeds the 16 MB PDF collection limit. Choose a shorter report period.');
  data=pdf?.read().data;
  if(!data&&download){const file=await download.path();if(!file||await download.failure())return blocked('Opera did not finish downloading this report.');const stat=fs.statSync(file);if(!stat.size||stat.size>(kind==='changes'?MAX_PDF_BYTES:kind==='tax'?MAX_TAX_BYTES:MAX_BYTES))return blocked('The report is empty or exceeds its collection limit (4 MB journal/reservations, 16 MB tax/PDF). Choose a shorter report period.');data=fs.readFileSync(file);}
  if(!data)return blocked('Opera did not return a finished report file. A generating screen or preview alone is not counted as collected.');
 }finally{page.off('download',onDownload);await pdf?.close();}
 let rows=0;
 try{
  if(kind==='changes'){if(data.subarray(0,5).toString()!=='%PDF-')throw Error('Not PDF');}
  else{const text=data.toString('utf8');let parsed;if(kind==='tax'){const lines=text.replace(/\r/g,'').split('\n'),head=lines.findIndex(l=>['TAX_TRX_CODE','NAME_ID','ROOM','DISPLAY_NAME','CHAR_TRX_DATE'].every(k=>l.split('\t').includes(k)));if(head<0||!lines[head].includes('TAX_AMOUNT'))throw Error('Invalid tax report');const columns=lines[head].split('\t'),entries=lines.slice(head+1).map(l=>l.split('\t')).filter(c=>c.length>=columns.length),dateIndex=columns.indexOf('CHAR_TRX_DATE');rows=entries.length;if(!rows||entries.some(c=>{const day=Parsers.date(c[dateIndex]);return !Core.iso(day)||day<period.from||day>period.to;}))throw Error('Empty tax report or date coverage mismatch');}else{parsed=kind==='journal'?Parsers.parseJournal(text):Parsers.parseReservations(text);rows=parsed.rows.length;}
   if(kind==='journal'&&parsed.rows.some(r=>{const day=Parsers.date(r.BUSINESS_DATE);return !Core.iso(day)||day<period.from||day>period.to;}))throw Error('Report date coverage mismatch');
  }
 }catch(_){return blocked('The downloaded file did not pass the existing report parser or date checks. It was not loaded into the audit.');}
 const still=await page.evaluate(()=>__hoOperaScanDom.property());if(still!==target.property)return blocked('Opera changed hotel during the download.');
 return {kind,state:'collected',name:({journal:'finjrnlbytrans',reservations:'res_detail',changes:'User Activity Log'+(activity?' - '+(activity==='new'?'New Reservation':'Update Reservation'):''),tax:'finjrnlbytax'}[kind])+'-'+period.from+'-'+period.to+'.'+prep.format,type:prep.format==='pdf'?'application/pdf':'text/plain',base64:data.toString('base64'),bytes:data.length,rows,period,inventory,...(prep.codes?.length?{codes:prep.codes}:{}),...(adf&&kind==='journal'?{amountBasis:'NET'}:{}),...(kind==='changes'&&activity?{activity,searchText:'product'}:{} )};
}
module.exports={collectReport,MAX_BYTES,MAX_PDF_BYTES,MAX_TAX_BYTES};
