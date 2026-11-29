'use strict';
const fs=require('node:fs'),path=require('node:path'),Core=require('../opera-scan-core'),Parsers=require('../manual-upsells');
const ROOT=path.join(__dirname,'..'),MAX_BYTES=4*1024*1024;
async function collectReport(page,kind,target,period,{cancel=async()=>false}={}){
 const adapter=fs.readFileSync(path.join(ROOT,'tools/hotelops-opera-reports.console.js'),'utf8');
 await page.addScriptTag({content:adapter});let opened=false;
 for(let i=0;i<5;i++){
  if(await cancel())throw Error('SCAN_CANCELLED');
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
 const prep=await page.evaluate(args=>__hoOperaReports.prepare(...args),[kind,period.from,period.to]);
 if(!prep.ok)return blocked(prep.issue);
 await page.waitForTimeout(250);
 if(!await page.evaluate(p=>__hoOperaReports.verify(p),prep))return blocked('Opera changed the report parameters before downloading. The report was not requested.');
 if(await page.evaluate(()=>__hoOperaScanDom.property())!==target.property)return blocked('Opera changed hotel before downloading.');
 if(await cancel())throw Error('SCAN_CANCELLED');
 const waiting=page.waitForEvent('download',{timeout:60000});
 const fired=await page.evaluate(()=>__hoOperaReports.download());
 if(!fired){waiting.catch(()=>{});return blocked('The report download control is not supported in this layout.');}
 let dl;try{dl=await waiting;}catch(_){return blocked('Opera did not provide a downloadable file. A preview alone is not treated as a collected report.');}
 const file=await dl.path();if(!file||await dl.failure())return blocked('Opera did not finish downloading this report.');
 const stat=fs.statSync(file);if(!stat.size||stat.size>MAX_BYTES)return blocked('The report is empty or exceeds the 4 MB collection limit.');
 const data=fs.readFileSync(file);let rows=0;
 try{
  if(kind==='changes'){if(data.subarray(0,5).toString()!=='%PDF-')throw Error('Not PDF');}
  else{const text=data.toString('utf8');let parsed;if(kind==='tax'){const lines=text.replace(/\r/g,'').split('\n'),head=lines.findIndex(l=>['TAX_TRX_CODE','NAME_ID','ROOM','DISPLAY_NAME','CHAR_TRX_DATE'].every(k=>l.split('\t').includes(k)));if(head<0||!lines[head].includes('TAX_AMOUNT'))throw Error('Invalid tax report');rows=lines.slice(head+1).filter(l=>l.split('\t').length>=lines[head].split('\t').length).length;if(!rows)throw Error('Empty tax report');}else{parsed=kind==='journal'?Parsers.parseJournal(text):Parsers.parseReservations(text);rows=parsed.rows.length;}
   if(kind==='journal'&&parsed.rows.some(r=>{const day=Parsers.date(r.BUSINESS_DATE);return !Core.iso(day)||day<period.from||day>period.to;}))throw Error('Report date coverage mismatch');
  }
 }catch(_){return blocked('The downloaded file did not pass the existing report parser or date checks. It was not loaded into the audit.');}
 const still=await page.evaluate(()=>__hoOperaScanDom.property());if(still!==target.property)return blocked('Opera changed hotel during the download.');
 return {kind,state:'collected',name:({journal:'finjrnlbytrans',reservations:'res_detail',changes:'User Activity Log',tax:'finjrnlbytax'}[kind])+'-'+period.from+'-'+period.to+'.'+prep.format,type:prep.format==='pdf'?'application/pdf':'text/plain',base64:data.toString('base64'),bytes:data.length,rows,period,inventory};
}
module.exports={collectReport,MAX_BYTES};
