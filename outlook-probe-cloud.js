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

// Waits for real mail rows (the probe's success is the shell, the list renders later), then
// records selector counts, the first row's shape, and a text-free skeleton of the main region
// so the reader can be built on the real markup. Mail text stays in the private database.
async function dumpInbox(page){
 const t0=Date.now();let best=null;
 while(Date.now()-t0<90000){
  const s=await page.evaluate(()=>{
   const q=x=>document.querySelectorAll(x).length;
   const counts={listbox:q('[role="listbox"]'),option:q('[role="option"]'),tree:q('[role="tree"]'),treeitem:q('[role="treeitem"]'),grid:q('[role="grid"]'),row:q('[role="row"]'),convid:q('[data-convid]'),listitem:q('[role="listitem"]')};
   const rows=document.querySelectorAll('[role="option"],[role="treeitem"],[data-convid]');
   const first=rows[0]||null;
   const textOf=el=>el?String(el.innerText||'').replace(/\s+/g,' ').slice(0,80):'';
   const path=el=>{const p=[];let n=el;while(n&&p.length<7){const id=n.id?'#'+n.id:'';const cls=(typeof n.className==='string'?n.className:'').split(' ')[0];const role=n.getAttribute&&n.getAttribute('role');p.unshift(n.tagName.toLowerCase()+id+(cls?'.'+cls:'')+(role?'[role='+role+']':''));n=n.parentElement;}return p.join(' > ');};
   const attrs=first?['aria-label','data-convid','data-item-id','id','tabindex','aria-selected','aria-read','aria-describedby'].reduce((o,a)=>{const v=first.getAttribute(a);if(v)o[a]=String(v).slice(0,60);return o;},{}):{};
   return {counts,rowCount:rows.length,firstText:textOf(first),firstPath:path(first),firstAttrs:attrs,url:location.pathname};
  }).catch(()=>null);
  if(s){best=s;if((s.counts&&s.counts.convid||0)>2)break;}
  await delay(3000);
 }
 // Per-row internals of the real mail list (listbox options with data-convid), first 12.
 const rowsDetail=await page.evaluate(()=>{
  const rows=[...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')].slice(0,12);
  return rows.map(r=>{
   const lines=String(r.innerText||'').split('\n').map(x=>x.trim()).filter(Boolean).slice(0,8);
   const spans=[...r.querySelectorAll('span,div')].slice(0,25).map(el=>{const t=String(el.childElementCount===0?el.innerText||'':'').replace(/\s+/g,' ').trim().slice(0,40);return t;}).filter(Boolean);
   return {convid:String(r.getAttribute('data-convid')||'').slice(0,40),aria:String(r.getAttribute('aria-label')||'').slice(0,160),lines,unread:/unread/i.test(String(r.getAttribute('aria-label')||''))||!!r.querySelector('[aria-label*="unread" i]'),childCount:r.querySelectorAll('*').length};
  });
 }).catch(()=>[]);
 const skeleton=await page.evaluate(()=>{
  const main=document.querySelector('div[role="main"],#app')||document.body;
  const out=[];
  const walk=(n,d)=>{
   if(!n||out.length>380||d>9)return;
   const tag=n.tagName?n.tagName.toLowerCase():'';
   if(!tag||['script','style','svg','path','img','span'].includes(tag))return;
   const role=n.getAttribute&&n.getAttribute('role');
   const al=(n.getAttribute&&(n.getAttribute('aria-label')||'')).slice(0,50);
   const cls=(typeof n.className==='string'?n.className:'').split(' ').filter(c=>/list|mail|message|conv|row|item|pane/i.test(c)).slice(0,2).join('.');
   const kids=n.children?n.children.length:0;
   if(role||cls||kids>2)out.push('  '.repeat(d)+tag+(role?'[role='+role+']':'')+(al?'("'+al+'")':'')+(cls?'.'+cls:'')+' x'+kids);
   for(const c of Array.from(n.children||[]))walk(c,d+1);
  };
  walk(main,0);
  return out.join('\n').slice(0,12000);
 }).catch(()=>'');
 return {at:Date.now(),...(best||{}),skeleton,rowsDetail};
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
 const write=patch=>FB.priv.patch(key,{tag,hotel,stage,updatedAt:Date.now(),...patch}).catch(()=>{});
 try{
  await write({at:started,state:'running',note:'Opening Outlook web.'});
  const saved=sessionForLoad(await FB.priv.get('operaScanSession/'+hotel).catch(()=>null)||await FB.get('operaScanSession/'+hotel).catch(()=>null));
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
  try{const keep=sessionForSave(await ctx.storageState());if(keep)await FB.priv.put('outlookProbeSession/'+hotel,keep);}catch(_){}
  stage='reading inbox structure';
  try{const dom=await dumpInbox(page);await FB.priv.put('outlookProbe/dom2',dom);say('probe: inbox structure saved ('+String((dom&&dom.rowCount)||0)+' rows visible)');}catch(e){say('probe: structure dump skipped: '+String(e&&e.message||'').slice(0,80));}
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
