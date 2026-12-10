'use strict';
// Outlook actions - the write companion of the Outlook reader. It performs ONLY the actions
// Ahmed queued himself by tapping in HotelOps (open a mail's full text, mark read, mark all
// read, archive). Each queued action is one explicit tap of his; nothing here runs on a timer
// and nothing decides on its own. Results and the mail body land in the private HotelOps path
// hotels/<hotel>/outlookMail/. The repo is public: the log shows action types and counts only,
// never mail content.
const fs=require('node:fs'),crypto=require('node:crypto'),E=process.env;
const {fbOpen,NO_PASSKEY,msSignIn,freshTotp,codeFromHotelOps,phoneApprovalFromHotelOps}=require('./opera-cloud');
const {sessionForSave,sessionForLoad}=require('./opera-scan-cloud');
const say=m=>console.log(new Date().toISOString().slice(11,19)+'  '+String(m).replace(/\S+@\S+/g,'*@*').slice(0,200));
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const LOGIN_HOST=/(^|\.)(login\.microsoftonline\.com|login\.live\.com)$/i,OWA_HOST=/(^|\.)outlook\.(office|office365)\.com$|(^|\.)outlook\.cloud\.microsoft$/i;
const OWA_URL='https://outlook.office.com/mail/';
// The only actions this worker will ever perform. Anything else in the queue is refused.
const ALLOWED=['openBody','markRead','markAllRead','archive','sendMail','searchMail'];
const keyOf=c=>crypto.createHash('sha1').update(c).digest('hex').slice(0,24);
function pageState(page){
 return page.evaluate(()=>{
  const host=location.hostname;
  const login=!!document.querySelector('input[name="loginfmt"], input[name="passwd"], #i0118, input[name="otc"]');
  const appShell=!!document.querySelector('#app, [data-app-section], div[role="main"]');
  const title=document.title||'';
  return {host,login,appShell,mailTitle:/mail|outlook|inbox/i.test(title)};
 }).catch(()=>({host:'',login:false,appShell:false,mailTitle:false}));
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
async function waitRows(page){
 const t0=Date.now();
 while(Date.now()-t0<90000){
  const n=await page.evaluate(()=>document.querySelectorAll('[role="listbox"] [role="option"][data-convid]').length).catch(()=>0);
  if(n>2)return true;
  await delay(3000);
 }
 return false;
}
// If the inbox list has a filter on (e.g. Unread only), rows that are really there are hidden.
// Clear it so every mail he tapped can be found.
async function clearListFilter(page){
 const cleared=await page.evaluate(()=>{
  const btns=[...document.querySelectorAll('button[aria-label], [role="button"][aria-label]')];
  const b=btns.find(x=>/remove filter|clear filter|clear all filters|turn off filter/i.test(x.getAttribute('aria-label')||''));
  if(b){b.click();return 'button';}
  const pill=[...document.querySelectorAll('[aria-pressed="true"], [aria-checked="true"], [role="switch"][aria-checked="true"]')]
   .find(x=>/\bunread\b/i.test(String(x.innerText||''))||/\bunread\b/i.test(x.getAttribute('aria-label')||''));
  if(pill){pill.click();return 'pill';}
  return '';
 }).catch(()=> '');
 if(cleared){say('actions: an inbox filter was on; switched it off.');await delay(2500);}
 return cleared;
}
// OWA virtualizes the list: scroll until the row with this conversation id is rendered.
// Watches for a stalled list (no new rows loading) and jumps to the end with the keyboard;
// if the list still will not grow, a filter may be hiding the mail - clear it once and retry.
async function findRow(page,convid){
 const sel='[role="listbox"] [role="option"][data-convid="'+convid.replace(/"/g,'')+'"]';
 let lastCount=-1,stall=0,filterCleared=false;
 for(let round=0;round<80;round++){
  const st=await page.evaluate(s=>{
   const el=document.querySelector(s);
   if(el){el.scrollIntoView({block:'center'});return {found:true,count:0};}
   const rows=[...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')];
   const last=rows[rows.length-1];
   if(last){
    last.scrollIntoView({block:'end'});
    let el2=last.parentElement,hops=0;
    while(el2&&el2.scrollHeight<=el2.clientHeight&&hops++<6)el2=el2.parentElement;
    if(el2)el2.scrollTop=el2.scrollHeight;
   }
   return {found:false,count:rows.length};
  },sel).catch(()=>({found:false,count:-1}));
  if(st.found){await delay(600);return true;}
  if(st.count===lastCount)stall++;else{stall=0;lastCount=st.count;}
  if(stall>=4){
   await page.keyboard.press('End').catch(()=>{});
   await delay(1500);
   if(stall>=8){
    if(!filterCleared){filterCleared=true;await clearListFilter(page);stall=0;lastCount=-1;continue;}
    say('actions: list will not load deeper.');
    return false;
   }
  }
  await delay(1800);
 }
 return false;
}
async function clickRow(page,convid){
 await page.evaluate(s=>{const el=document.querySelector(s);if(el){el.scrollIntoView({block:'center'});el.click();}}, '[role="listbox"] [role="option"][data-convid="'+convid.replace(/"/g,'')+'"]');
 await delay(2500);
}
// Press an Outlook keyboard shortcut and give the app a moment to apply it.
async function pressOrButton(page,keys){
 try{await page.keyboard.press(keys);}catch(_){}
 await delay(2000);
}
async function markOneRead(page,convid){
 await clickRow(page,convid);
 await pressOrButton(page,'Control+q');
 const sel='[role="listbox"] [role="option"][data-convid="'+convid.replace(/"/g,'')+'"]';
 const still=await page.evaluate(s=>{
  const el=document.querySelector(s);
  if(!el)return null;
  return /\bUnread\b/.test(String(el.getAttribute('aria-label')||''));
 },sel).catch(()=>null);
 if(still===false)return true;
 // fallback: the command-bar "Mark as read" button
 const clicked=await page.evaluate(()=>{
  const b=[...document.querySelectorAll('button[aria-label]')].find(x=>/mark as read/i.test(x.getAttribute('aria-label')||''));
  if(b){b.click();return true;}
  return false;
 }).catch(()=>false);
 if(!clicked)return still===false;
 await delay(2000);
 const after=await page.evaluate(s=>{const el=document.querySelector(s);return el?/\bUnread\b/.test(String(el.getAttribute('aria-label')||'')):false;},sel).catch(()=>false);
 return !after;
}
async function archiveOne(page,convid){
 await clickRow(page,convid);
 await pressOrButton(page,'e');
 const sel='[role="listbox"] [role="option"][data-convid="'+convid.replace(/"/g,'')+'"]';
 let gone=await page.evaluate(s=>!document.querySelector(s),sel).catch(()=>false);
 if(!gone){
  const clicked=await page.evaluate(()=>{
   const b=[...document.querySelectorAll('button[aria-label]')].find(x=>/^archive\b/i.test(x.getAttribute('aria-label')||''));
   if(b){b.click();return true;}
   return false;
  }).catch(()=>false);
  if(clicked)await delay(2500);
  gone=await page.evaluate(s=>!document.querySelector(s),sel).catch(()=>false);
 }
 return !!gone;
}
// The reading pane body as plain text (selectors first, biggest text block as fallback).
async function readBody(page){
 return page.evaluate(()=>{
  const pick=[...document.querySelectorAll('[aria-label="Message body"], #UniqueMessageBody, .ReadingPaneContent, [data-app-section="ReadingPaneContent"]')]
   .find(el=>el&&String(el.innerText||'').trim().length>40);
  let text=pick?String(pick.innerText||''):'';
  if(!text){
   const main=document.querySelector('div[role="main"]');
   if(main){
    let best=null,bestLen=0;
    for(const el of main.querySelectorAll('div')){
     if(el.children.length>14)continue;
     const t=String(el.innerText||'').trim();
     if(t.length>bestLen&&t.length>200){best=t;bestLen=t.length;}
    }
    text=best||'';
   }
  }
  return String(text||'').replace(/ /g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,6000);
 }).catch(()=>'');
}

// A mail that is not on the inbox list (archived, another folder, or older than what the list loads):
// find it by its conversation link first, then by searching all folders. Read-only unless his tap was markRead.
const subjectKey=v=>String(v||'').replace(/^(\s*(re|fw|fwd)\s*:\s*)+/i,'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').trim().toLowerCase().slice(0,40);
async function paneShows(page,subject){
 const key=subjectKey(subject);if(key.length<6)return true;
 return page.evaluate(k=>String(document.body.innerText||'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').toLowerCase().includes(k),key).catch(()=>false);
}
async function openByLink(page,convid,subject){
 for(const base of [OWA_URL+'inbox/id/',OWA_URL+'id/']){
  try{
   await page.goto(base+encodeURIComponent(convid),{waitUntil:'domcontentloaded',timeout:30000});
   for(let i=0;i<8;i++){
    await delay(2000);
    const text=await readBody(page);
    if(text&&text.length>=20&&await paneShows(page,subject))return {text};
   }
  }catch(_){}
 }
 return null;
}
async function openBySearch(page,convid,subject){
 try{
  await page.goto(OWA_URL,{waitUntil:'domcontentloaded',timeout:30000});
  if(!(await waitRows(page)))return null;
  const box=await page.evaluate(()=>{
   const i=[...document.querySelectorAll('input')].find(x=>/search/i.test((x.getAttribute('aria-label')||'')+' '+(x.getAttribute('placeholder')||'')+' '+(x.id||'')));
   if(!i)return false;i.focus();i.click();return true;
  }).catch(()=>false);
  if(!box)return null;
  const q=String(subject||'').replace(/^(\s*(re|fw|fwd)\s*:\s*)+/i,'').slice(0,80);
  if(!q.trim())return null;
  await page.keyboard.press('Control+a').catch(()=>{});
  await page.keyboard.type(q,{delay:20});
  await page.keyboard.press('Enter');
  await delay(4000);
  // widen the scope to every folder when Outlook offers the choice
  await page.evaluate(()=>{
   const b=[...document.querySelectorAll('button[aria-label], [role="button"][aria-label], [role="tab"], [role="menuitemradio"]')].find(x=>/all folders|search scope/i.test((x.getAttribute('aria-label')||'')+' '+String(x.innerText||'')));
   if(b)b.click();
  }).catch(()=>{});
  await delay(3000);
  const all=await page.evaluate(()=>{
   const o=[...document.querySelectorAll('[role="menuitem"],[role="option"],[role="menuitemradio"]')].find(x=>/^\s*all folders\s*$/i.test(String(x.innerText||'')));
   if(o){o.click();return true;}return false;
  }).catch(()=>false);
  if(all)await delay(3000);
  const key=subjectKey(subject);
  const rowSel=await page.evaluate(({cid,k})=>{
   const rows=[...document.querySelectorAll('[role="listbox"] [role="option"]')];
   const norm=t=>String(t||'').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/\s+/g,' ').toLowerCase();
   const byId=rows.find(r=>r.getAttribute('data-convid')===cid);
   const hit=byId||(k.length>=6?rows.find(r=>norm(r.innerText).includes(k)):null);
   if(!hit)return '';
   hit.setAttribute('data-ho-open','1');hit.scrollIntoView({block:'center'});hit.click();
   return 'row';
  },{cid:convid,k:key}).catch(()=> '');
  if(!rowSel)return null;
  await delay(3500);
  const text=await readBody(page);
  if(text&&text.length>=20)return {text,searched:true};
 }catch(_){}
 return null;
}
async function openAnywhere(page,convid,subject){
 return (await openByLink(page,convid,subject))||(await openBySearch(page,convid,subject));
}
// Targeted read-only search, for mails older than the mirrored window. Runs only from his
// queued tap; metadata (sender, subject, date, preview, folder) of the top hits is stored.
// scope 'sent' searches Sent Items only; anything else widens the Outlook search to every
// folder, including Deleted Items, so mails a rule moved away (or he deleted) are found too.
const FOLDER_LABELS='Sent Items|Inbox|Drafts|Deleted Items|Archive|Junk Email|Outbox|Conversation History';
const FOLDER_KEY={'sent items':'sent','inbox':'inbox','deleted items':'deleted','archive':'archive','drafts':'drafts','junk email':'junk','outbox':'outbox','conversation history':'conversation history'};
async function searchOutlook(page,q,scope){
 try{
  if(scope!=='all'){
   await page.goto(OWA_URL+'sentitems',{waitUntil:'domcontentloaded',timeout:30000});
   if(!(await waitRows(page)))return [];
  }
  const box=await page.evaluate(()=>{
   const i=[...document.querySelectorAll('input')].find(x=>/search/i.test((x.getAttribute('aria-label')||'')+' '+(x.getAttribute('placeholder')||'')+' '+(x.id||'')));
   if(!i)return false;i.focus();i.click();return true;
  }).catch(()=>false);
  if(!box)return [];
  await page.keyboard.press('Control+a').catch(()=>{});
  await page.keyboard.type(String(q).slice(0,80),{delay:20});
  await page.keyboard.press('Enter');
  await delay(5000);
  if(scope==='all'){
   // widen the scope to every folder when Outlook offers the choice
   await page.evaluate(()=>{
    const b=[...document.querySelectorAll('button[aria-label], [role="button"][aria-label], [role="tab"], [role="menuitemradio"]')].find(x=>/all folders|search scope/i.test((x.getAttribute('aria-label')||'')+' '+String(x.innerText||'')));
    if(b)b.click();
   }).catch(()=>{});
   await delay(3000);
   const all=await page.evaluate(()=>{
    const o=[...document.querySelectorAll('[role="menuitem"],[role="option"],[role="menuitemradio"]')].find(x=>/^\s*all folders\s*$/i.test(String(x.innerText||'')));
    if(o){o.click();return true;}return false;
   }).catch(()=>false);
   if(all)await delay(3000);
  }
  const seen=new Map();
  for(let round=0;round<3&&seen.size<15;round++){
   const batch=await page.evaluate((FOLDER_SRC)=>{
    const TIME=/^((Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\d{1,2}:\d{2}\s?(AM|PM)$|^((Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+)?\d{1,2}\/\d{1,2}\/\d{4}$/i;
    const FOLDER=new RegExp('^('+FOLDER_SRC+')$','i');
    return [...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')].map(r=>{
     const lines=String(r.innerText||'').split('\n').map(x=>x.trim()).filter(x=>x&&x.length>1);
     // search result rows can lead with sender initials (the avatar); drop that line
     if(lines.length>2&&/^[A-Z]{1,3}$/.test(lines[0]))lines.shift();
     let sender='',subject='',timeText='',preview='',folder='';
     // Outlook adds the folder as the last line on search results
     if(lines.length&&FOLDER.test(lines[lines.length-1]))folder=lines.pop();
     if(lines.length){
      sender=lines[0]||'';
      const ti=lines.findIndex((x,i)=>i>0&&TIME.test(x));
      if(ti>0){subject=lines.slice(1,ti).join(' ');timeText=lines[ti];preview=lines.slice(ti+1).join(' ');}
      else{subject=lines[1]||'';preview=lines.slice(2).join(' ');}
     }
     preview=preview.replace(new RegExp('\\s*('+FOLDER_SRC+')\\s*$'),'');
     return {convid:String(r.getAttribute('data-convid')||''),sender,subject,timeText,preview:preview.slice(0,300),folder};
    }).filter(x=>x.convid&&x.subject);
   },FOLDER_LABELS).catch(()=>[]);
   let added=0;
   for(const m of batch){if(!seen.has(m.convid)){seen.set(m.convid,m);added++;}}
   if(!added)break;
   await page.evaluate(()=>{
    const rows=[...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')];
    const last=rows[rows.length-1];if(!last)return;
    last.scrollIntoView({block:'end'});let el=last.parentElement,h=0;
    while(el&&el.scrollHeight<=el.clientHeight&&h++<6)el=el.parentElement;
    if(el)el.scrollTop=el.scrollHeight;
   }).catch(()=>{});
   await delay(2200);
  }
  return [...seen.values()].slice(0,15);
 }catch(_){}
 return [];
}
// Reply to the open mail with exactly the text he approved in HotelOps, then send.
// Runs only from his queued tap; the text is never logged or altered.
async function sendOne(page,convid,bodyText){
 await clickRow(page,convid);
 const replied=await page.evaluate(()=>{
  const b=[...document.querySelectorAll('button[aria-label]')].find(x=>/^reply$/i.test((x.getAttribute('aria-label')||'').trim()));
  if(b){b.click();return true;}
  return false;
 }).catch(()=>false);
 if(!replied)throw Error('The Reply button was not there.');
 await delay(2500);
 const filled=await page.evaluate(text=>{
  const ed=[...document.querySelectorAll('div[contenteditable="true"]')].find(e=>e.offsetParent&&/body|message|reply/i.test(e.getAttribute('aria-label')||''))||[...document.querySelectorAll('div[contenteditable="true"]')].find(e=>e.offsetParent);
  if(!ed)return false;
  ed.focus();
  ed.innerText=text;
  ed.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:text}));
  return true;
 },String(bodyText||'')).catch(()=>false);
 if(!filled)throw Error('The reply editor did not open.');
 await delay(1200);
 const sent=await page.evaluate(()=>{
  const b=[...document.querySelectorAll('button[aria-label]')].find(x=>/^send$/i.test((x.getAttribute('aria-label')||'').trim()));
  if(b){b.click();return true;}
  return false;
 }).catch(()=>false);
 if(!sent)throw Error('The Send button was not there.');
 await delay(3000);
 // verify: the editor is gone and no error bar is showing
 const clean=await page.evaluate(()=>{
  const ed=[...document.querySelectorAll('div[contenteditable="true"]')].find(e=>e.offsetParent);
  const err=[...document.querySelectorAll('[role="alert"], .errorMessage')].some(e=>e.offsetParent&&/not sent|couldn|failed/i.test(e.innerText||''));
  return !ed&&!err;
 }).catch(()=>false);
 return !!clean;
}
async function main(){
 const tag=String(E.RUN_TAG||'').trim()||'oma'+Date.now().toString(36);
 const hotel=String(E.HOTELOPS_HOTEL||'').trim();
 if(!hotel)throw Error('HOTELOPS_HOTEL is missing.');
 for(const k of ['OPERA_USER','OPERA_PASS'])if(!E[k])throw Error('The Microsoft account secrets are missing.');
 const FB=await fbOpen(),PV=FB.priv;
 const key='outlookMail/actionsRun';
 const started=Date.now();
 let browser=null,stage='starting';
 const write=patch=>PV.patch(key,{tag,hotel,stage,updatedAt:Date.now(),...patch}).catch(()=>{});
 const finish=(id,patch)=>PV.patch('outlookMail/actions/'+id,{...patch,finishedAt:Date.now()}).catch(()=>{});
 try{
  const queued=Object.entries(await PV.get('outlookMail/actions').catch(()=>null)||{})
   .filter(([,a])=>a&&a.status==='queued')
   .sort((a,b)=>(a[1].requestedAt||0)-(b[1].requestedAt||0));
  if(!queued.length){await write({at:started,state:'done',finishedAt:Date.now(),count:0,note:'No queued mail actions.'});say('actions: nothing queued.');return;}
  for(const [id,a] of queued){
   if(!ALLOWED.includes(a&&a.type))await finish(id,{status:'failed',error:'Unknown action type. Refused.'});
  }
  const todo=queued.filter(([,a])=>ALLOWED.includes(a&&a.type));
  await write({at:started,state:'running',count:todo.length,note:'Doing '+todo.length+' mail action(s) he tapped in HotelOps.'});
  let saved=sessionForLoad(await PV.get('outlookProbeSession/'+hotel).catch(()=>null));
  if(!saved)saved=sessionForLoad(await FB.priv.get('operaScanSession/'+hotel).catch(()=>null)||await FB.get('operaScanSession/'+hotel).catch(()=>null));
  const {chromium}=require('playwright-core');
  browser=await chromium.launch({executablePath:[E.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),headless:true,args:['--no-sandbox']});
  const ctx=await browser.newContext({viewport:{width:1400,height:900},...(saved?{storageState:saved}:{})});
  await ctx.addInitScript(NO_PASSKEY);
  const page=await ctx.newPage();page.setDefaultTimeout(15000);
  say('actions: opening Outlook web'+(saved?' with the saved sign-in session':' without a saved session'));
  await page.goto(OWA_URL,{waitUntil:'domcontentloaded'});
  stage='checking saved session';
  let r=await waitFor(page,60000,{stopOnLogin:true});
  let inbox=r.inbox;
  if(!inbox){
   stage='signing in';
   say('actions: saved session did not open the inbox; one fresh Microsoft sign-in');
   await write({note:'The saved sign-in did not open Outlook; signing in once.'});
   const reportApproval=phoneApprovalFromHotelOps(FB,tag);
   let signInError=null,signInDone=false;
   const signIn=msSignIn(page,E.OPERA_USER,E.OPERA_PASS,previous=>E.OPERA_TOTP?freshTotp(E.OPERA_TOTP,previous):codeFromHotelOps(FB,previous,tag),{authMethod:'code',onApproval:async info=>reportApproval(info),progress:async(st)=>{say('actions signin: '+st);await write({note:'Signing in: '+st+'.'});}}).then(()=>{signInDone=true;}).catch(e=>{signInDone=true;signInError=e;});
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
  stage='waiting for the mail list';
  let rowsReady=await waitRows(page);
  if(!rowsReady){
   // The inbox shell opened but the list itself never rendered. One reload fixes most of these;
   // without it every queued tap would fail one by one with a misleading "not on the list".
   say('actions: the mail list did not load; reloading Outlook once.');
   await write({note:'The mail list did not load; reloading Outlook once.'});
   await page.reload({waitUntil:'domcontentloaded'}).catch(()=>{});
   const r2=await waitFor(page,60000);
   if(r2.inbox)rowsReady=await waitRows(page);
  }
  if(!rowsReady){
   // Still no list. Stop the whole run here, leave his taps queued for the next run,
   // and store sanitized diagnostics privately (never mail content) so we can see what OWA showed.
   const diag=await page.evaluate(()=>{
    const txt=el=>String((el&&el.innerText)||'').replace(/\s+/g,' ').trim().slice(0,60);
    const folder=[...document.querySelectorAll('[role=treeitem][aria-selected=true], [role=tab][aria-selected=true], [aria-selected=true][data-folder-name]')].map(txt).filter(Boolean)[0]||'';
    return {host:location.hostname,title:String(document.title||'').slice(0,80),
     rows:document.querySelectorAll('[role="listbox"] [role="option"][data-convid]').length,
     listboxes:document.querySelectorAll('[role="listbox"]').length,
     login:!!document.querySelector('input[name=loginfmt], input[name=passwd]'),
     folder};
   }).catch(()=>null);
   if(diag)await write({diag}).catch(()=>{});
   throw Error('Outlook opened but the mail list did not load, even after a reload.');
  }
  await clearListFilter(page);
  stage='doing actions';
  let done=0,failed=0;
  // Resolve a conversation to its stored record: inbox first, then Sent Items (searched there too now).
  const msgRefByConvid=async convid=>{
   const msgs=await PV.get('outlookMail/msgs').catch(()=>null)||{};
   const hit=Object.entries(msgs).find(([,m])=>m&&m.convid===convid);
   if(hit)return {base:'outlookMail/msgs',key:hit[0]};
   const sent=await PV.get('outlookMail/sent').catch(()=>null)||{};
   const hit2=Object.entries(sent).find(([,m])=>m&&m.convid===convid);
   return {base:'outlookMail/sent',key:hit2?hit2[0]:keyOf(convid)};
  };
  for(const [id,a] of todo){
   const t=a.type;
   say('actions: '+t+' ('+(done+failed+1)+'/'+todo.length+')');
   try{
    if(t==='markAllRead'){
     const first=await page.evaluate(()=>{const el=document.querySelector('[role="listbox"] [role="option"][data-convid]');if(el){el.scrollIntoView({block:'center'});el.click();return true;}return false;}).catch(()=>false);
     if(!first)throw Error('The inbox list is empty.');
     await delay(1200);
     await page.keyboard.press('Control+a').catch(()=>{});
     await delay(800);
     await page.keyboard.press('Control+q').catch(()=>{});
     await delay(2500);
     const left=await page.evaluate(()=>[...document.querySelectorAll('[role="listbox"] [role="option"][data-convid]')].filter(el=>/\bUnread\b/.test(String(el.getAttribute('aria-label')||''))).length).catch(()=>-1);
     if(left>0)throw Error(left+' mail(s) still show unread after the mark-all command.');
     const msgs=await PV.get('outlookMail/msgs').catch(()=>null)||{};
     for(const [k,m] of Object.entries(msgs)){if(m&&m.unread)await PV.patch('outlookMail/msgs/'+k,{unread:false}).catch(()=>{});}
     await finish(id,{status:'done'});
     done++;
     continue;
    }
    if(t==='searchMail'){
     const q=String(a.query||'').trim();
     if(q.length<2)throw Error('The search text is too short.');
     const hits=await searchOutlook(page,q,String(a.scope||'all'));
     const now3=Date.now();
     for(const m of hits){
      const folder=FOLDER_KEY[String(m.folder||'').toLowerCase()]||(m.folder?String(m.folder).toLowerCase().slice(0,30):'other');
      await PV.put('outlookMail/sent/'+keyOf(m.convid),{convid:m.convid,sender:m.sender,subject:m.subject,timeText:m.timeText,preview:m.preview,flags:{},unread:false,folder,via:'search',firstSeen:now3,lastSeen:now3}).catch(()=>{});
     }
     await finish(id,{status:'done',found:hits.length});
     done++;
     continue;
    }
    const convid=String(a.convid||'');
    if(!convid)throw Error('The queued action has no mail reference.');
    const found=await findRow(page,convid);
    const mr=await msgRefByConvid(convid),msgKey=mr.key,msgBase=mr.base;
    if(!found){
     const stored=await PV.get(msgBase+'/'+msgKey).catch(()=>null)||{};
     if(t==='openBody'){
      const hit=await openAnywhere(page,convid,stored.subject);
      if(!hit)throw Error('Could not find this mail in any Outlook folder. Open it in Outlook.');
      await PV.patch(msgBase+'/'+msgKey,{body:{text:hit.text,at:Date.now()}}).catch(()=>{});
      await finish(id,{status:'done'});
      done++;
      continue;
     }
     if(t==='markRead'){
      // It is not on the inbox list (moved or archived). Nothing to mark there; do not report a false failure.
      await finish(id,{status:'done',skipped:'not-in-inbox'});
      done++;
      continue;
     }
     throw Error('The mail is not on the inbox list (it may have moved to another folder).');
    }
    if(t==='markRead'){
     const ok=await markOneRead(page,convid);
     if(!ok)throw Error('Outlook did not confirm the mail as read.');
     await PV.patch(msgBase+'/'+msgKey,{unread:false}).catch(()=>{});
     await finish(id,{status:'done'});
     done++;
    }else if(t==='archive'){
     const ok=await archiveOne(page,convid);
     if(!ok)throw Error('Outlook did not confirm the archive.');
     await PV.del(msgBase+'/'+msgKey).catch(()=>{});
     await finish(id,{status:'done'});
     done++;
    }else if(t==='sendMail'){
     const text=String(a.body||'');
     if(!text.trim())throw Error('The queued reply is empty.');
     if(text.length>4000)throw Error('The queued reply is too long.');
     const ok=await sendOne(page,convid,text);
     if(!ok)throw Error('Outlook did not confirm the send.');
     await PV.patch(msgBase+'/'+msgKey,{sentReply:{at:Date.now()}}).catch(()=>{});
     await finish(id,{status:'done'});
     done++;
    }else if(t==='openBody'){
     await clickRow(page,convid);
     const text=await readBody(page);
     if(!text||text.length<20)throw Error('The full mail text did not load in Outlook.');
     await PV.patch(msgBase+'/'+msgKey,{body:{text,at:Date.now()}}).catch(()=>{});
     await finish(id,{status:'done'});
     done++;
    }
   }catch(e){
    failed++;
    await finish(id,{status:'failed',error:String(e&&e.message||'The action did not complete.').replace(/[^\x20-\x7E]/g,' ').slice(0,200)});
    say('actions: one '+t+' failed (reason stored privately)');
   }
  }
  stage='finished';
  await write({state:'done',finishedAt:Date.now(),done,failed,durationMs:Date.now()-started,note:failed?done+' done, '+failed+' could not be completed.':done+' mail action(s) done in Outlook.'});
  say('actions: done. '+done+' completed, '+failed+' failed.');
 }catch(e){
  const note=String(e&&e.message||'The actions run stopped.').replace(/[^\x20-\x7E]/g,' ').slice(0,220);
  await write({state:'failed',failedStage:stage,stage:'finished',finishedAt:Date.now(),error:note});
  // Leave queued actions queued so the next run can pick them up; only mark the run failed.
  say('actions: run failed at "'+stage+'". The reason is stored privately in HotelOps.');
  process.exitCode=1;
 }finally{
  if(browser)await browser.close().catch(()=>{});
  for(const p of ['operaCloudWant','operaCloudCode']){const v=await FB.get(p).catch(()=>null);if(v&&v.tag===tag)await FB.del(p).catch(()=>{});}
 }
}
if(require.main===module)main().catch(e=>{console.error('Outlook actions could not start: '+String(e&&e.message||'').slice(0,160));process.exitCode=1;});
