'use strict';
// Bill navigation only. A cashier PIN is used only at a clearly labelled cashier sign-in gate.
async function readBill(page,record,target,{pin='',cashier={attempted:false},cancel=async()=>false,list=null}={}){
 const blocked=reason=>({conf:record.conf,state:'unavailable',reason});
 if(await cancel())throw Error('SCAN_CANCELLED');
 const located=list?await require('./opera-scan-bookings').openBooking(page,record,target,list,{cancel}):null;
 const opened=located?located.ok:await page.evaluate(conf=>__hoOperaScanDom.openReservation(conf),record.conf);
 if(!opened)return blocked('This confirmation link was not uniquely available in the daily list.');
 await page.waitForFunction(()=>{__hoOp.scan();return __hoOp.state().kind==='details';},null,{timeout:15000}).catch(()=>{});
 let state=await page.evaluate(()=>{__hoOp.scan();return {...__hoOp.state(),prop:__hoOperaScanDom.property()};});
 if(state.prop!==target.property||state.rows.length!==1||String(state.rows[0].conf)!==String(record.conf))return blocked('The reservation identity could not be verified before opening Billing.');
 if(!await page.evaluate(()=>__hoOperaScanDom.openBilling()))return blocked('The Billing navigation is unavailable in this layout.');
 await page.waitForTimeout(400);
 const gate=page.getByLabel(/^(Cashier PIN|Cashier Password)$/i);
 if(await gate.count()===1&&await gate.isVisible()){
  if(!pin)return blocked('Cashier access is required. Add OPERA_CASHIER_PIN in GitHub Secrets to enable this read-only check.');
  if(cashier.attempted)return {...blocked('Cashier access has already been attempted once in this run. Check the account before retrying.'),stopBilling:true};
  const label=page.getByRole('button',{name:/^(Cashier Login|Sign In|Login)$/i});
  if(await label.count()!==1)return blocked('The cashier sign-in control could not be verified.');
  if(await cancel())throw Error('SCAN_CANCELLED');
  cashier.attempted=true;try{await gate.fill(pin);await label.click();}catch(_){return {...blocked('Cashier sign-in could not be completed. No retry was made.'),stopBilling:true};}
 }
 await page.waitForFunction(()=>{__hoOp.scan();return __hoOp.state().kind==='billing';},null,{timeout:20000}).catch(()=>{});
 state=await page.evaluate(()=>{__hoOp.scan();return {...__hoOp.state(),prop:__hoOperaScanDom.property()};});
 if(cashier.attempted&&await gate.count()===1&&await gate.isVisible())return {...blocked('Opera did not accept cashier access. The scan stopped bill checks without retrying.'),stopBilling:true};
 if(state.kind!=='billing'||state.prop!==target.property||state.rows.length!==1||String(state.rows[0].conf)!==String(record.conf)||!state.folio)return blocked('The bill identity or folio evidence could not be verified.');
 return {conf:record.conf,state:'read',snapshot:{kind:'billing',date:state.businessDate,businessDate:state.businessDate,prop:state.prop,title:'Read-only bill check',rows:state.rows,folio:state.folio}};
}
module.exports={readBill};
