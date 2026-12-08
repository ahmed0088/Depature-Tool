'use strict';
// Outlook web (OWA) reachability probe - milestone 1 for the Outlook reader. READ-ONLY.
// Proves the Microsoft sign-in the Opera scan already uses also opens his Outlook inbox:
// first with the saved Opera-scan session (no approval), then with one fresh sign-in
// (same saved authenticator key, or the HotelOps code prompt as fallback).
// Never reads, stores or prints mail content. The repo is public: stages and counts only.
// Result and safe diagnostics go to the private HotelOps path outlookProbe/last.
// The Opera scan's saved session is only read; the probe keeps its own copy under outlookProbeSession/.
const fs=require('node:fs'),E=process.env;
const {fbOpen,NO_PASSKEY,msSignIn,freshTotp,codeFromHotelOps,phoneApprovalFromHotelOps}=require('./opera-cloud');
const {sessionForSave,sessionForLoad}=require('./opera-scan-cloud');
const say=m=>console.log(new Date().toISOString().slice(11,19)+'  '+String(m).replace(/\S+@\S+/g,'*@*').slice(0,200));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const LOGIN_HOST=/(^|\.)(login\.microsoftonline\.com|login\.live\.com)$/i,OWA_HOST=/(^|\.)outlook\.(office|office365)\.com$|(^|\.)outlook\.cloud\.microsoft$/i;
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
  const buttons=[...document.querySelectorAll('button,[role="button"],input[type=submit]')].slice(0,12).map(b=>(b.innerText||b.value||'').replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,6);
  return {host,login,appShell,mailTitle:/mail|outlook|inbox/i.test(title),rows,buttons};
 }).catch(()=>({host:'',login:false,appShell:false,mailTitle:false,rows:0,buttons:[]}));
}
const isInbox=s=>s&&OWA_HOST.test(s.host)&&s.appShell&&s.mailTitle&&!s.login;
// Poll until the inbox shows, a login form is ready (only when wantLogin matters), or timeout. Never bails on the login host.
async function waitFor(page,timeoutMs,{stopOnLogin=false}={}){
 const t0=Date.now();let last=null;
 while(Date.now()-t0<timeoutMs){
  const s=await pageState(page);last=s;
  if(isInbox(s))return {inbox:s,last:s};
  if(stopOnLogin&&s.login)return {inbox:null,last:s};
  await delay(1500);
 }
 return {inbox:null,last};
}
async function main(){
 const tag=String(E.RUN_TAG||'').trim()||'osp'+Date.now().toString(36);
 const hotel=String(E.HOTELOPS_HOTEL||'').trim();
 if(!hotel)throw Error('HOTELOPS_HOTEL is missing.');
 for(const k of ['OPERA_USER','OPERA_PASS'])if(!E[k])throw Error('The Microsoft account secrets are missing.');
 const FB=await fbOpen();
 const key='outlookProbe/last';
 const started=Date.now();
 let browser=null,reused=false,stage='starting';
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
  let r=await waitFor(page,60000,{stopOnLogin:true});
  let inbox=r.inbox;
  if(inbox){reused=true;say('probe: inbox opened with the saved session, no approval needed');}
  if(!inbox){
   stage='signing in';
   say('probe: saved session did not open the inbox; one fresh Microsoft sign-in');
   await write({note:'The saved sign-in did not open Outlook; signing in once.'});
   const reportApproval=phoneApprovalFromHotelOps(FB,tag);
   let signInError=null,signInDone=false;
   const signIn=msSignIn(page,E.OPERA_USER,E.OPERA_PASS,previous=>E.OPERA_TOTP?freshTotp(E.OPERA_TOTP,previous):codeFromHotelOps(FB,previous,tag),{authMethod:'code',onApproval:async info=>reportApproval(info),progress:async(st)=>{say('probe signin: '+st);await write({note:'Signing in: '+st+'.'});}}).then(()=>{signInDone=true;}).catch(e=>{signInDone=true;signInError=e;});
   // Watch for the inbox for up to 5 minutes while the sign-in runs; the inbox is the success signal, not the Opera-specific helper.
   const t0=Date.now();
   while(Date.now()-t0<300000){
    r=await waitFor(page,4000);
    if(r.inbox){inbox=r.inbox;break;}
    if(signInDone&&signInError){
     // give a freshly signed-in OWA up to 45 more seconds to render before accepting the failure
     const grace=Date.now();let g=null;
     while(Date.now()-grace<45000){g=await waitFor(page,4000);if(g.inbox){inbox=g.inbox;break;}if(!g.last||!LOGIN_HOST.test(g.last.host))break;}
     break;
    }
    if(signInDone&&!signInError){
     const grace=Date.now();let g=null;
     while(Date.now()-grace<90000){g=await waitFor(page,4000);if(g.inbox){inbox=g.inbox;break;}}
     break;
    }
   }
   if(!inbox){
    const last=(r&&r.last)||await pageState(page);
    const diag={lastHost:String(last.host||''),loginFields:!!last.login,appShell:!!last.appShell,mailTitle:!!last.mailTitle,buttons:(last.buttons||[]).map(b=>String(b).slice(0,40))};
    const safe=signInError?String(signInError.message||'').replace(/Last page:.*/i,'').replace(/; buttons:.*/i,'').slice(0,220):'The inbox did not open within the waiting window.';
    const err=Error(safe||'The inbox did not open.');err.diag=diag;throw err;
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
  const note=String(e&&e.message||'The probe stopped.').replace(/[^\x20-\x7E]/g,' ').slice(0,220);
  await write({state:'failed',failedStage:stage,stage:'finished',finishedAt:Date.now(),error:note,...(e&&e.diag?{diag:e.diag}:{})});
  say('probe: failed at "'+stage+'". The reason is stored privately in HotelOps.');
  process.exitCode=1;
 }finally{
  if(browser)await browser.close().catch(()=>{});
  for(const p of ['operaCloudWant','operaCloudCode']){const v=await FB.get(p).catch(()=>null);if(v&&v.tag===tag)await FB.del(p).catch(()=>{});}
 }
}
if(require.main===module)main().catch(e=>{console.error('Outlook probe could not start: '+String(e&&e.message||'').slice(0,160));process.exitCode=1;});
module.exports={pageState};
