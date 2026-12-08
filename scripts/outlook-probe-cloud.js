'use strict';
// Outlook web (OWA) reachability probe - milestone 1 for the Outlook reader. READ-ONLY.
// Proves the Microsoft sign-in the Opera scan already uses also opens his Outlook inbox:
// first with the saved Opera-scan session (no approval), then with one fresh sign-in
// (same saved authenticator key, or the HotelOps code prompt as fallback).
// Never reads, stores or prints mail content. The repo is public: stages and counts only.
// Result goes to the private HotelOps path outlookProbe/last. The Opera scan's saved
// session is only read; the probe keeps its own session copy under outlookProbeSession/.
const fs=require('node:fs'),E=process.env;
const {fbOpen,NO_PASSKEY,msSignIn,freshTotp,codeFromHotelOps,phoneApprovalFromHotelOps}=require('./opera-cloud');
const {sessionForSave,sessionForLoad}=require('./opera-scan-cloud');
const say=m=>console.log(new Date().toISOString().slice(11,19)+'  '+String(m).replace(/\S+@\S+/g,'*@*').slice(0,200));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const LOGIN_HOST=/(^|\.)(login\.microsoftonline\.com|login\.live\.com)$/i,OWA_HOST=/(^|\.)outlook\.(office|office365)\.com$/i;
const OWA_URL='https://outlook.office.com/mail/';
function pageState(page){
 return page.evaluate(()=>{
  const host=location.hostname;
  const login=!!document.querySelector('input[name="loginfmt"], input[name="passwd"], #i0118, input[name="otc"]');
  const appShell=!!document.querySelector('#app, [data-app-section], div[role="main"]');
  const title=document.title||'';
  const rows=Math.max(
   document.querySelectorAll('[role="listbox"] [role="option"]').length,
   document.querySelectorAll('[data-convid]').length,
   document.querySelectorAll('.ms-DetailsRow').length);
  return {host,login,appShell,mailTitle:/mail|outlook|inbox/i.test(title),rows};
 }).catch(()=>({host:'',login:false,appShell:false,mailTitle:false,rows:0}));
}
async function waitFor(page,want,timeoutMs){
 const t0=Date.now();
 while(Date.now()-t0<timeoutMs){
  const s=await pageState(page);
  if(want==='inbox'&&OWA_HOST.test(s.host)&&s.appShell&&s.mailTitle&&!s.login)return s;
  if(want==='login'&&s.login)return s;
  if(LOGIN_HOST.test(s.host)&&want==='inbox')return null; // landed on a sign-in page instead
  await delay(1500);
 }
 return null;
}
async function main(){
 const tag=String(E.RUN_TAG||'').trim()||'osp'+Date.now().toString(36);
 const hotel=String(E.HOTELOPS_HOTEL||'').trim();
 if(!hotel)throw Error('HOTELOPS_HOTEL is missing.');
 for(const k of ['OPERA_USER','OPERA_PASS'])if(!E[k])throw Error('The Microsoft account secrets are missing.');
 const FB=await fbOpen();
 const base='outlookProbe',key=base+'/last';
 const started=Date.now();
 let browser=null,reused=false,signedIn=false,note='',stage='starting';
 const write=patch=>FB.patch(key,{tag,hotel,stage,updatedAt:Date.now(),...patch}).catch(()=>{});
 try{
  await write({at:started,state:'running',note:'Opening Outlook web.'});
  const saved=sessionForLoad(await FB.get('operaScanSession/'+hotel).catch(()=>null));
  const {chromium}=require('playwright-core');
  browser=await chromium.launch({executablePath:[E.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),headless:true,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1400,height:900},...(saved?{storageState:saved}:{})});
  await ctx.addInitScript(NO_PASSKEY);
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  say('probe: opening Outlook web'+(saved?' with the saved sign-in session':' without a saved session'));
  await page.goto(OWA_URL,{waitUntil:'domcontentloaded'});
  stage='checking saved session';
  let inbox=await waitFor(page,'inbox',60000);
  if(inbox){reused=true;signedIn=true;say('probe: inbox opened with the saved session, no approval needed');}
  if(!signedIn){
   stage='signing in';
   say('probe: saved session did not open the inbox; one fresh Microsoft sign-in');
   await write({note:'The saved sign-in did not open Outlook; signing in once.'});
   const reportApproval=phoneApprovalFromHotelOps(FB,tag);
   let signInError=null;
   const signIn=msSignIn(page,E.OPERA_USER,E.OPERA_PASS,previous=>E.OPERA_TOTP?freshTotp(E.OPERA_TOTP,previous):codeFromHotelOps(FB,previous,tag),{authMethod:'code',onApproval:async info=>reportApproval(info),progress:async(st,note2)=>{say('probe signin: '+st);await write({note:'Signing in: '+st+'.'});}}).catch(e=>{signInError=e;return false;});
   inbox=await waitFor(page,'inbox',180000);
   if(inbox){signedIn=true;say('probe: inbox opened after a fresh sign-in');}
   else{
    await Promise.race([signIn,delay(15000)]);
    if(!signedIn){
     const safe=signInError?String(signInError.message||'').replace(/Last page:.*/i,'').slice(0,220):'The inbox did not open within the waiting window.';
     throw Error(safe||'The inbox did not open.');
    }
   }
   await signIn.catch(()=>{});
  }
  stage='saving session';
  try{const keep=sessionForSave(await ctx.storageState());if(keep)await FB.put('outlookProbeSession/'+hotel,keep);}catch(_){}
  stage='finished';
  const rows=inbox&&Number.isInteger(inbox.rows)?inbox.rows:0;
  await write({state:'done',finishedAt:Date.now(),reusedSession:reused,rows,durationMs:Date.now()-started,note:reused?'Outlook opened with the saved Opera-scan sign-in. No approval was needed.':'Outlook opened after one fresh Microsoft sign-in. Later runs should reuse it.'});
  say('probe: done. inbox rows visible: '+rows+'; reused saved session: '+reused);
 }catch(e){
  note=String(e&&e.message||'The probe stopped.').replace(/[^\x20-\x7E]/g,' ').slice(0,220);
  await write({state:'failed',failedStage:stage,stage:'finished',finishedAt:Date.now(),error:note});
  say('probe: failed at "'+stage+'". The reason is stored privately in HotelOps.');
  process.exitCode=1;
 }finally{
  if(browser)await browser.close().catch(()=>{});
  for(const p of ['operaCloudWant','operaCloudCode']){const v=await FB.get(p).catch(()=>null);if(v&&v.tag===tag)await FB.del(p).catch(()=>{});}
 }
}
if(require.main===module)main().catch(e=>{console.error('Outlook probe could not start: '+String(e&&e.message||'').slice(0,160));process.exitCode=1;});
module.exports={pageState};
