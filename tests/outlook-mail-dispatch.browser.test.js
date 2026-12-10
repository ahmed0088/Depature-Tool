'use strict';
// Mail dispatch under GitHub throttling: a 429 stops the start with a clear saved-action message
// (no automatic retry), and rapid taps inside the 15s window merge into one trailing start.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
(async()=>{const b=await chromium.launch({headless:true,executablePath:['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p)),args:['--no-sandbox']});try{
 const p=await b.newPage();
 await p.route('https://outlook-dispatch.test/',r=>r.fulfill({contentType:'text/html',body:'<div id="olmRoot"></div>'}));
 await p.goto('https://outlook-dispatch.test/');
 await p.evaluate(()=>{
  window.HOTEL_ID='ibis_dubai';
  window.HoCloudKey={get:()=>'key',problem:()=> 'problem'};
  const stubRef=()=>({on:()=>{},off:()=>{},set:async()=>true,update:async()=>true,child:stubRef});
  window.firebase={database:()=>({ref:stubRef}),auth:()=>({currentUser:null})};
  window.dispatchPosts=0;window.throttled=true;
  window.fetch=async(url,options)=>{if(options&&options.method==='POST'){window.dispatchPosts++;if(window.throttled)return {ok:false,status:429,headers:{get:h=>h==='retry-after'?'120':null}};return {ok:true,status:204,headers:{get:()=>null}};}return {ok:true,status:200,headers:{get:()=>null},json:async()=>({})};};
 });
 await p.addScriptTag({content:fs.readFileSync('outlook-mail.js','utf8')});
 await p.evaluate(()=>window.OutlookMail.mount());
 await p.locator('#olmQ').fill('membership');await p.locator('#olmQ').dispatchEvent('input');
 await p.locator('[data-olm-searcholder]').click();
 await p.waitForFunction(()=>{const e=document.getElementById('olmError');return e&&!e.hidden&&/limiting how often jobs can start/.test(e.textContent)&&/action is saved/.test(e.textContent)&&/2 minutes/.test(e.textContent);});
 assert.equal(await p.evaluate(()=>window.dispatchPosts),1,'a 429 must stop the start: exactly one attempt, no automatic retry');
 // Two rapid taps inside the quiet window merge into ONE trailing start once the window ends.
 await p.evaluate(()=>{window.throttled=false;});
 await p.locator('[data-olm-searcholder]').click();await p.locator('[data-olm-searcholder]').click();
 await p.waitForFunction(()=>window.dispatchPosts===2,null,{timeout:30000});
 await p.waitForTimeout(1000);
 assert.equal(await p.evaluate(()=>window.dispatchPosts),2,'rapid taps inside the window must merge into a single trailing start, never a duplicate');
 console.log('Outlook dispatch throttling passed: 429 stops with a clear saved-action message naming the wait, no automatic retry, rapid taps merge into one trailing start.');
}finally{await b.close();}})().catch(e=>{console.error(e);process.exit(1);});
