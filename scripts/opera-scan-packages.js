'use strict';
const fs=require('node:fs'),path=require('node:path'),{openBooking}=require('./opera-scan-bookings');
async function readPackages(page,record,target,list,{cancel=async()=>false}={}){
 const stop=reason=>({conf:record.conf,room:record.room||'',state:'unavailable',reason});
 const opened=await openBooking(page,record,target,list,{cancel});if(!opened.ok)return stop(opened.reason);
 for(const file of ['opera-package-evidence.js','tools/hotelops-opera-packages.console.js'])await page.addScriptTag({content:fs.readFileSync(path.join(__dirname,'..',file),'utf8')});
 if(await cancel())throw Error('SCAN_CANCELLED');
 if(!await page.evaluate(()=>window.__hoOperaPackages.open()))return stop('A unique Packages link could not be opened in this reservation layout.');
 await page.waitForFunction(()=>document.body.innerText.includes('Selected Packages')&&!window.__hoOperaScanDom.busy(),null,{timeout:10000}).catch(()=>{});
 const result=await page.evaluate(({conf,target})=>window.__hoOperaPackages.capture(conf,target),{conf:String(record.conf),target:{property:target.property,businessDate:list.businessDate}});
 const closed=await page.evaluate(()=>window.__hoOperaPackages.close());
 return {...result,room:record.room||'',...(!closed?{state:'partial',stopPackages:true,issues:[...(result.issues||[]),'The package window could not be closed safely; further package reads stopped.']}:{})};
}
module.exports={readPackages};
