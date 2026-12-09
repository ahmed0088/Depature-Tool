'use strict';
// Outlook reader - milestone 2 for the Outlook assistant in HotelOps. READ-ONLY against the mailbox.
// Opens his Outlook web inbox with the saved Microsoft sign-in (the probe saved one; the Opera scan
// session is the fallback), reads ONLY the mail list metadata (sender, subject, time, preview, flags)
// and stores it in the private HotelOps path hotels/<hotel>/outlookMail/. Nothing is sent, moved or
// marked. The repo is public: the log shows steps and counts only, never mail content.
// Known structure (probe, Dec 8): rows are [role="listbox"] [role="option"][data-convid]; the row's
// aria-label starts with state words (Collapsed, Has attachments, Flagged, Pinned, Replied, Forwarded),
// then sender, subject, date/time, preview. The row's text lines carry sender, subject, time, preview.
const fs=require('node:fs'),crypto=require('node:crypto'),E=process.env;
const {fbOpen,NO_PASSKEY,msSignIn,freshTotp,codeFromHotelOps,phoneApprovalFromHotelOps}=require('./opera-cloud');
const {sessionForSave,sessionForLoad}=require('./opera-scan-cloud');
const say=m=>console.log(new Date().toISOString().slice(11,19)+'  '+String(m).replace(/\S+@\S+/g,'*@*').slice(0,200));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const LOGIN_HOST=/(^|\.)(login\.microsoftonline\.com|login\.live\.com)$/i,OWA_HOST=/(^|\.)outlook\.(office|office365)\.com$|(^|\.)outlook\.cloud\.microsoft$/i;
const OWA_URL='https://outlook.office.com/mail/';
const MAX_MAILS=200; // deep read: scroll the whole inbox list, newest first, up to this many mails
const MAX_SENT=60; // Sent Items: one shallow rendered window, no deep scroll - the list is newest-first
const SENT_KEEP=150, SENT_MAX_AGE=45*24*3600e3; // stored sent metadata stays bounded
function pageState(page){
 return page.evaluate(()=>{
  const host=location.hostname;
  const login=!!document.querySelector('input[name="loginfmt"], input[name="passwd"], #i0118, input[name="otc"]');
  const appShell=!!document.querySelector('#app, [data-app-section], div[role="main"]');
  const title=document.title||'';
  const rows=document.querySelectorAll('[role="listbox"] [role="option"][data-convid]').length;
  return {host,login,appShell,mailTitle:/mail|outlook|inbox/i.test(title),rows};
 }).catch(()=>({host:'',login:false,appShell:false,mailTitle:false,rows:0}));
}
const isInbox=s=>s&&OWA_HOST.test(s.host)&&s.appShell&&s.mailTitle&&!s.login;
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
// Wait until real mail rows render (the shell comes first), then extract them.
async function readRows(page,maxRows){
 const t0=Date.now();
 while(Date.now()-t0<90000){
  const n=await page.evaluate(()=>document.querySelectorAll('[role="listbox"] [role="option"][data-convid]').length).catch(()=>0);
  if(n>2)break;
  await delay(3000);
 }
 await delay(1500);
 return page.evaluate(max=>{
  const PUA=/^[\uE000-\uF8FF]$/;
  const TIME=/^(\d{1,2}:\d{2}\s?(AM|PM)|((Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\d{1,2}:\d{2}\s?(AM|PM)|\d{1,2}\/\d{1,2}\/\d{4}|(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+\d{1,2}:\d{2}\s?(AM|PM))$/i;
  const DATEISH=/^(\d{1,2}\/\d{1,2}\/\d{4}|(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b.*|\d{1,2}:\d{2}\s?(AM|PM))$/i;
  const FLAG_WORDS=['Collapsed','Expanded','Has attachments','Flagged','Pinned','Replied','Forwarded','Unread','Draft'];
  const rows=[...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')].slice(0,max);
  return rows.map(r=>{
   const aria=String(r.getAttribute('aria-label')||'');
   const flags={};
   let rest=aria;
   for(const w of FLAG_WORDS){if(rest.startsWith(w+' ')||rest===w){flags[w.toLowerCase().replace(/ /g,'_')]=true;rest=rest.slice(w.length).trimStart();}}
   const raw=String(r.innerText||'').split('\n').map(x=>x.trim()).filter(Boolean);
   const lines=raw.filter(x=>!PUA.test(x)&&!/^[A-Z]{1,2}$/.test(x)&&x!=='Promotions');
   let sender='',subject='',timeText='',preview='';
   if(lines.length){
    sender=lines[0]||'';
    const ti=lines.findIndex((x,i)=>i>0&&DATEISH.test(x));
    if(ti>0){subject=lines.slice(1,ti).join(' ');timeText=lines[ti];preview=lines.slice(ti+1).join(' ');}
    else{subject=lines[1]||'';preview=lines.slice(2).join(' ');}
   }
   // unread = bold sender (OWA renders unread senders semibold)
   let unread=false;
   try{
    const nodes=[...r.querySelectorAll('span,div')].filter(el=>el.childElementCount===0&&el.innerText&&el.innerText.trim()===sender);
    if(nodes.length){const w=parseInt(getComputedStyle(nodes[0]).fontWeight,10);unread=w>=600;}
   }catch(_){}
   return {convid:String(r.getAttribute('data-convid')||''),sender,subject,timeText,preview:preview.slice(0,300),flags,unread};
  }).filter(x=>x.convid&&x.sender);
 },maxRows).catch(()=>[]);
}
// Deep read: OWA virtualizes the list, so only a window of rows is rendered at once.
// Extract the rendered window, scroll the last row into view to load more, and merge by
// conversation id until the list stops growing (or we hit the cap).
async function readAllRows(page,cap){
 const seen=new Map();let stagnant=0;
 for(let round=0;round<80&&seen.size<cap;round++){
  const batch=await readRows(page,cap+50);
  let added=0;
  for(const m of batch){if(!seen.has(m.convid)){seen.set(m.convid,m);added++;}}
  stagnant=added?0:stagnant+1;
  if(stagnant>=3)break;
  const moved=await page.evaluate(()=>{
   const rows=[...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')];
   const last=rows[rows.length-1];
   if(!last)return false;
   last.scrollIntoView({block:'end'});
   const sc=last.closest('[data-scrollable], .scrollable')||last.parentElement;
   let el=last.parentElement,hops=0;
   while(el&&el.scrollHeight<=el.clientHeight&&hops++<6)el=el.parentElement;
   if(el)el.scrollTop=el.scrollHeight;
   return true;
  }).catch(()=>false);
  if(!moved)break;
  await delay(1800);
 }
 return [...seen.values()].slice(0,cap);
}
const keyOf=c=>crypto.createHash('sha1').update(c).digest('hex').slice(0,24);
async function main(){
 const tag=String(E.RUN_TAG||'').trim()||'osr'+Date.now().toString(36);
 const hotel=String(E.HOTELOPS_HOTEL||'').trim();
 if(!hotel)throw Error('HOTELOPS_HOTEL is missing.');
 for(const k of ['OPERA_USER','OPERA_PASS'])if(!E[k])throw Error('The Microsoft account secrets are missing.');
 const FB=await fbOpen(),PV=FB.priv;
 const key='outlookMail/last';
 const started=Date.now();
 let browser=null,stage='starting';
 const write=patch=>PV.patch(key,{tag,hotel,stage,updatedAt:Date.now(),...patch}).catch(()=>{});
 try{
  await write({at:started,state:'running',note:'Reading the Outlook inbox list.'});
  let saved=sessionForLoad(await PV.get('outlookProbeSession/'+hotel).catch(()=>null));
  if(!saved)saved=sessionForLoad(await FB.priv.get('operaScanSession/'+hotel).catch(()=>null)||await FB.get('operaScanSession/'+hotel).catch(()=>null));
  const {chromium}=require('playwright-core');
  browser=await chromium.launch({executablePath:[E.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),headless:true,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1400,height:900},...(saved?{storageState:saved}:{})});
  await ctx.addInitScript(NO_PASSKEY);
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  say('reader: opening Outlook web'+(saved?' with the saved sign-in session':' without a saved session'));
  await page.goto(OWA_URL,{waitUntil:'domcontentloaded'});
  stage='checking saved session';
  let r=await waitFor(page,60000,{stopOnLogin:true});
  let inbox=r.inbox,reused=!!inbox;
  if(!inbox){
   stage='signing in';
   say('reader: saved session did not open the inbox; one fresh Microsoft sign-in');
   await write({note:'The saved sign-in did not open Outlook; signing in once.'});
   const reportApproval=phoneApprovalFromHotelOps(FB,tag);
   let signInError=null,signInDone=false;
   const signIn=msSignIn(page,E.OPERA_USER,E.OPERA_PASS,previous=>E.OPERA_TOTP?freshTotp(E.OPERA_TOTP,previous):codeFromHotelOps(FB,previous,tag),{authMethod:'code',onApproval:async info=>reportApproval(info),progress:async(st)=>{say('reader signin: '+st);await write({note:'Signing in: '+st+'.'});}}).then(()=>{signInDone=true;}).catch(e=>{signInDone=true;signInError=e;});
   const t0=Date.now();
   while(Date.now()-t0<300000){
    r=await waitFor(page,4000);
    if(r.inbox){inbox=r.inbox;break;}
    if(signInDone){
     const grace=Date.now();let g=null;
     while(Date.now()-grace<90000){g=await waitFor(page,4000);if(g.inbox){inbox=g.inbox;break;}if(!g.last||!LOGIN_HOST.test(g.last.host))break;}
     break;
    }
   }
   if(!inbox){const err=Error(signInError?String(signInError.message||'').replace(/Last page:.*/i,'').replace(/; buttons:.*/i,'').slice(0,220):'The inbox did not open within the waiting window.');throw err;}
   await signIn.catch(()=>{});
  }
  stage='saving session';
  try{const keep=sessionForSave(await ctx.storageState());if(keep)await PV.put('outlookProbeSession/'+hotel,keep);}catch(_){}
  stage='reading mails';
  const rows=await readAllRows(page,MAX_MAILS);
  say('reader: '+rows.length+' mails on the inbox list (deep read)');
  stage='storing';
  // one fetch for every previous record, then parallel writes in small batches - much faster
  // than a get+put per mail, which used to be the slowest part of the run.
  const existing=await PV.get('outlookMail/msgs').catch(()=>null)||{};
  const live=new Set(rows.map(m=>keyOf(m.convid)));
  let fresh=0;
  const now=Date.now();
  const jobs=[];
  for(const m of rows){
   const k=keyOf(m.convid);
   const prev=existing[k];
   const rec={convid:m.convid,sender:m.sender,subject:m.subject,timeText:m.timeText,preview:m.preview,flags:m.flags,unread:m.unread,firstSeen:prev&&prev.firstSeen?prev.firstSeen:now,lastSeen:now};
   if(!prev)fresh++;
   jobs.push(['outlookMail/msgs/'+k,rec]);
  }
  // drop records for mails no longer on the list (kept out of the inbox view)
  for(const k of Object.keys(existing)){if(!live.has(k))jobs.push(['outlookMail/msgs/'+k,null]);}
  for(let i=0;i<jobs.length;i+=12)await Promise.all(jobs.slice(i,i+12).map(([p,v])=>v===null?PV.del(p).catch(()=>{}):PV.put(p,v).catch(()=>{})));
  // Sent Items, bounded and read-only: one shallow window (no deep scroll), merged into outlookMail/sent
  // with age and count pruning. Wrapped so a Sent hiccup never costs the inbox read.
  let sentCount=0;
  try{
   stage='reading sent';
   await page.goto(OWA_URL+'sentitems',{waitUntil:'domcontentloaded'});
   const srows=await readRows(page,MAX_SENT);
   const sExisting=await PV.get('outlookMail/sent').catch(()=>null)||{};
   const now2=Date.now();
   const merged={};
   for(const m of srows){const k=keyOf(m.convid);const prev=sExisting[k];
    merged[k]={convid:m.convid,sender:m.sender,subject:m.subject,timeText:m.timeText,preview:m.preview,flags:m.flags,unread:false,folder:'sent',firstSeen:prev&&prev.firstSeen?prev.firstSeen:now2,lastSeen:now2};}
   for(const [k,p] of Object.entries(sExisting)){if(p&&p.convid&&!merged[k]&&(now2-(p.firstSeen||0))<SENT_MAX_AGE)merged[k]=p;}
   const keep=Object.entries(merged).sort((a,b)=>((b[1].firstSeen||0)-(a[1].firstSeen||0))).slice(0,SENT_KEEP);
   const keepSet=new Set(keep.map(([k])=>k));
   const sjobs=keep.map(([k,v])=>['outlookMail/sent/'+k,v]);
   for(const k of Object.keys(sExisting)){if(!keepSet.has(k))sjobs.push(['outlookMail/sent/'+k,null]);}
   for(let i=0;i<sjobs.length;i+=12)await Promise.all(sjobs.slice(i,i+12).map(([p,v])=>v===null?PV.del(p).catch(()=>{}):PV.put(p,v).catch(()=>{})));
   sentCount=srows.length;
   say('reader: '+srows.length+' sent mails on the list (shallow read, '+keep.length+' kept)');
  }catch(e){say('reader: sent read skipped ('+String(e&&e.message||'').replace(/[^\x20-\x7E]/g,' ').slice(0,80)+')');}
  stage='finished';
  await write({state:'done',finishedAt:Date.now(),reusedSession:reused,count:rows.length,sentCount,fresh,durationMs:Date.now()-started,note:'Whole inbox list read ('+rows.length+' mails'+(sentCount?', '+sentCount+' sent':'')+'). Nothing in the mailbox was touched.'});
  say('reader: done. '+rows.length+' mails stored, '+fresh+' new.');
 }catch(e){
  const note=String(e&&e.message||'The reader stopped.').replace(/[^\x20-\x7E]/g,' ').slice(0,220);
  await write({state:'failed',failedStage:stage,stage:'finished',finishedAt:Date.now(),error:note});
  say('reader: failed at "'+stage+'". The reason is stored privately in HotelOps.');
  process.exitCode=1;
 }finally{
  if(browser)await browser.close().catch(()=>{});
  for(const p of ['operaCloudWant','operaCloudCode']){const v=await FB.get(p).catch(()=>null);if(v&&v.tag===tag)await FB.del(p).catch(()=>{});}
 }
}
if(require.main===module)main().catch(e=>{console.error('Outlook reader could not start: '+String(e&&e.message||'').slice(0,160));process.exitCode=1;});
