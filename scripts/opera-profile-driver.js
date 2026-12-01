'use strict';
// Trusted browser input for the reviewed profile fixer. The page validates every
// request against its current approved guest, field, native element and emptiness.
async function attachProfileDriver(page,{allowSave=false}={}){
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
  const note=async w=>{try{await page.evaluate(x=>{window.__hoSaveWhy=x;},w);}catch(_){}return false;};if(!allowSave)return note('save-not-allowed');if(frame!==page.mainFrame())return note('not-main-frame');if(!sameOrigin())return note('origin-changed');if(typeof request?.id!=='string')return note('bad-request');
  try{
   const approved=await page.evaluate(p=>{const t=window.__hoFixer?._test,item=t?.st.cur;if(!item)return 'no-current-guest';if(t.st.dry)return 'dry-run';if(!t.check(item).ok)return 'guest-check-failed';const actions=t.actionButtons('Save');if(actions.length!==1)return 'save-buttons:'+actions.length;if(actions[0].id!==p.id)return 'save-id-changed';return 'ok';},request);if(approved!=='ok')return note(String(approved));
   try{await page.locator('[id='+JSON.stringify(request.id)+']').click();}catch(e){return note('click-error: '+String(e&&e.message||e).split('\n')[0].slice(0,100));}return true;
  }catch(_){return false;}
 });
}
module.exports={attachProfileDriver};
