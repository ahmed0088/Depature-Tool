'use strict';
// Trusted browser input for the reviewed profile fixer. The page validates every
// request against its current approved guest, field, native element and emptiness.
async function attachProfileDriver(page,{allowSave=false}={}){
 // The helper's fixed panel otherwise covers Oracle's bottom-right Save button.
 await page.evaluate(()=>{window.__hoFixerCloud=true;document.querySelectorAll('[data-hotelops=fixer]').forEach(e=>e.style.display='none');});
 const origin=new URL(page.url()).origin;
 const sameOrigin=()=>{try{return new URL(page.url()).origin===origin;}catch(_){return false;}};
 await page.exposeBinding('__hoProfileInput',async({frame},request)=>{
  if(!allowSave||frame!==page.mainFrame()||!sameOrigin()||!request||!['gender','nationality','idType','idNumber'].includes(request.field)||typeof request.id!=='string'||typeof request.value!=='string'||request.value.length>100)return false;
  try{
   const approved=await page.evaluate(p=>{const t=window.__hoFixer?._test,item=t?.st.cur;if(!item||t.st.dry||!t.check(item).ok||!item.fields.some(f=>f.field===p.field&&f.value===p.value))return false;const current=t.readField(p.field),row=t.check(item).rows.find(r=>r.f.field===p.field);return !!current?.el&&current.el.id===p.id&&current.editable&&!!row?.empty;},request);
   if(!approved)return false;const field=page.locator('[id='+JSON.stringify(request.id)+']');
   const tag=await field.evaluate(e=>e.tagName);
   if(tag==='SELECT'){
    const value=await page.evaluate(p=>{const t=__hoFixer._test,e=t.readField(p.field)?.el,matches=[...e.options].filter(o=>t.sameValue(p.field,o.value,p.value)||t.sameValue(p.field,o.textContent,p.value));return matches.length===1?matches[0].value:null;},request);if(value===null)return false;await field.selectOption(value);
   }else{await field.fill('');await field.pressSequentially(request.value,{delay:15});}
   // A real Tab commits Oracle's LOV/code inputs, rather than a synthetic blur.
   await field.press('Tab');
   await page.waitForFunction(()=>{try{const p=window.AdfPage?.PAGE;if(typeof p?.isSynchronizedWithServer==='function'&&!p.isSynchronizedWithServer())return false;return !window.__hoFixer?._test.busy();}catch(_){return false;}},null,{timeout:12000});
   return await page.evaluate(p=>{const t=__hoFixer._test,item=t.st.cur,r=t.readField(p.field);return t.check(item).ok&&!!r&&(t.sameValue(p.field,r.value,p.value)||r.el?.tagName==='SELECT'&&t.sameValue(p.field,r.el.selectedOptions[0]?.textContent,p.value));},request);
  }catch(_){return false;}
 });
 await page.exposeBinding('__hoProfileSave',async({frame},request)=>{
  const stopped=(why,sent=false)=>({ok:false,sent,why});
  if(!allowSave)return stopped('Save is not enabled for this run.');if(frame!==page.mainFrame())return stopped('The profile is in a different browser frame.');if(!sameOrigin())return stopped('The Opera origin changed.');if(typeof request?.id!=='string')return stopped('The reviewed Save control has no ID.');
  try{
   const approved=await page.evaluate(p=>{const t=window.__hoFixer?._test,item=t?.st.cur;if(!item)return 'No reviewed guest is open.';if(t.st.dry)return 'The run is read-only.';if(!t.check(item).ok)return 'The guest identity check failed.';const actions=t.actionButtons('Save');if(actions.length!==1)return 'The Identification Save action is missing or ambiguous.';if(actions[0].id!==p.id)return 'The Save control changed.';return '';},request);if(approved)return stopped(approved);
   const control=page.locator('[id='+JSON.stringify(request.id)+']');
   // Trial checks visibility and hit testing without sending a click. Never force Save through another dialog.
   try{await control.click({trial:true,timeout:8000});}catch(_){return stopped('Opera Save is blocked or not ready. Close any open dialog and retry the reviewed profile.');}
   const ready=await page.evaluate(p=>{const t=window.__hoFixer?._test,item=t?.st.cur,actions=t?.actionButtons('Save')||[];return !!item&&!t.st.dry&&t.check(item).ok&&actions.length===1&&actions[0].id===p.id;},request);if(!sameOrigin()||!ready)return stopped('The reviewed profile changed before Save.');
   // Record dispatch before the click, so a page navigation cannot erase its evidence.
   await page.evaluate(()=>window.__hoFixer._test.noteSave());
   try{await control.click({timeout:8000});return {ok:true,sent:true,logged:true};}catch(_){return {...stopped('The browser could not confirm the Save click. Verify this profile in Opera.',true),logged:true};}
  }catch(_){return stopped('The reviewed Save control could not be checked.');}
 });
}
module.exports={attachProfileDriver};
