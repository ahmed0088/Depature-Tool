'use strict';
const Core=require('../opera-scan-core');
const pause=ms=>new Promise(r=>setTimeout(r,ms));
// Find a verified confirmation even when the complete reader has left Oracle on its last page.
async function openBooking(page,record,target,list,{cancel=async()=>false,wait=pause}={}){
 const issue=Core.coverage(list,target);if(issue)return {ok:false,reason:issue};
 if(list.rows.filter(r=>String(r.conf)===String(record.conf)).length!==1)return {ok:false,reason:'This booking is not uniquely present in the verified daily list.'};
 let forward=false;const seen=new Set();
 for(let i=0;i<70;i++){
  if(await cancel())throw Error('SCAN_CANCELLED');
  const state=await page.evaluate(()=>({snapshot:window.__hoOperaScanDom.snapshot(),busy:window.__hoOperaScanDom.busy(),pageKey:window.__hoOperaScanDom.pageKey()}));
  if(state.busy){await wait(300);continue;}
  const s=state.snapshot;
  if(!s||s.kind!==list.kind||s.prop!==target.property||s.businessDate!==list.businessDate||s.date!==list.date||s.total!==list.total||s.filtered)return {ok:false,reason:'The booking list changed its hotel, date, filters or count. Run a fresh scan.'};
  if(await page.evaluate(conf=>window.__hoOperaScanDom.openReservation(conf),String(record.conf))){
   await page.waitForFunction(conf=>{window.__hoOp.scan();const s=window.__hoOp.state();return s.kind==='details'&&s.rows.length===1&&String(s.rows[0].conf)===conf;},String(record.conf),{timeout:15000}).catch(()=>{});
   const verified=await page.evaluate(({conf,property,day})=>{window.__hoOp.scan();const s=window.__hoOp.state();return s.kind==='details'&&s.rows.length===1&&String(s.rows[0].conf)===conf&&window.__hoOperaScanDom.property()===property&&window.__hoOp.header().businessDate===day;},{conf:String(record.conf),property:target.property,day:list.businessDate});
   return verified?{ok:true}:{ok:false,reason:'The opened reservation identity or property could not be verified.'};
  }
  const signature=JSON.stringify([forward,state.pageKey]);
  if(seen.has(signature))return {ok:false,reason:'Opera did not expose this booking on a unique page.'};seen.add(signature);
  if(!forward&&await page.evaluate(()=>window.__hoOperaScanDom.previous())){await wait(450);continue;}
  forward=true;
  if(!await page.evaluate(()=>window.__hoOperaScanDom.advance()))break;
  await wait(450);
 }
 return {ok:false,reason:'The confirmation was not uniquely available in the verified list pages.'};
}
module.exports={openBooking};
