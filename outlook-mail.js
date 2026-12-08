// Outlook mail assistant: the private inbox list read by the cloud reader, read-only against the mailbox.
// Important mails stand out first, each mail shows what it needs. AI summaries and draft replies land in later milestones.
(function(W,D){
'use strict';
const API='https://api.github.com/repos/ahmed0088/Depature-Tool/actions/',KEY='ho_gh_start_key_v1';
const S={hotel:'',msgs:null,last:null,starting:false,error:'',refs:[],filter:'all'};
const el=id=>D.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db=()=>{try{return W.firebase?.database?.();}catch(_){return null;}};
const hid=()=>typeof HOTEL_ID!=='undefined'?String(HOTEL_ID||''):'';
const ref=p=>db()?.ref('hotels/'+S.hotel+'/'+p);
const stamp=t=>t?new Date(t).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
function smallGet(key){for(const storage of ['sessionStorage','localStorage'])try{const v=W[storage].getItem(key);if(v!==null)return v;}catch(_){}return null;}
async function api(path,options={}){const key=W.HoCloudKey?W.HoCloudKey.get():smallGet(KEY)||'';if(!key)throw Error('Save your GitHub start key in Connection settings first (the same key as the other cloud tools).');const r=await fetch(API+path,{...options,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+key,'X-GitHub-Api-Version':'2022-11-28',...(options.headers||{})}});if(!r.ok&&W.HoCloudKey&&[401,403,404].includes(r.status))throw Error(W.HoCloudKey.problem(r.status,r.headers?.get?.('x-ratelimit-remaining'))+' Open Settings → Cloud automation.');if(!r.ok)throw Error('GitHub could not process this request ('+r.status+').');return r.status===204?null:r.json();}
// Important = needs his eyes first: unread or flagged. These lead the list.
const important=m=>!!(m&&(m.unread||m.flags&&m.flags.flagged));
// What each mail needs, first pass (plain rules; AI wording arrives with the brain milestone).
function needOf(m){
 if(!m)return {t:'',quiet:true};
 const sender=String(m.sender||'');
 if(/no-reply|noreply|donotreply/i.test(sender))return {t:'For information. No reply needed.',quiet:true};
 if(m.flags&&m.flags.flagged)return {t:'You flagged this. Worth another look.'};
 if(m.unread&&m.flags&&m.flags.has_attachments)return {t:'Unread, with a file to check.'};
 if(m.unread)return {t:'Unread. Open it in Outlook when you have a minute.'};
 if(m.flags&&m.flags.has_attachments)return {t:'Has a file attached.',quiet:true};
 return {t:'Read. Nothing waiting on you.',quiet:true};
}
const initials=s=>{const w=String(s||'').trim().split(/\s+/).filter(Boolean);return ((w[0]||'?')[0]+(w.length>1?w[w.length-1][0]:'')).toUpperCase();};
function detach(){for(const r of S.refs)r.off();S.refs=[];}
function listen(path,fn){const r=ref(path);if(!r)return;r.on('value',s=>fn(s.val()),()=>{S.error='Cannot read this hotel’s private mail state.';paint();});S.refs.push(r);}
function row(m){
 const imp=important(m),need=needOf(m),fl=m.flags||{};
 const chips=[];
 if(fl.has_attachments)chips.push('Attachment');
 if(fl.pinned)chips.push('Pinned');
 if(fl.replied)chips.push('Replied');
 if(fl.forwarded)chips.push('Forwarded');
 return `<div class="olm-row${m.unread?' unread':''}${imp?' imp':''}">
  <div class="olm-ava" aria-hidden="true">${esc(initials(m.sender))}</div>
  <div class="olm-body"><div class="olm-top"><span class="olm-sender">${esc(m.sender)}</span><span class="olm-time">${esc(m.timeText||'')}</span></div>
  <div class="olm-subject">${imp?'<span class="olm-star" title="Important">★</span> ':''}${esc(m.subject||'(no subject)')}</div>
  ${m.preview?`<div class="olm-preview">${esc(m.preview)}</div>`:''}
  ${chips.length?`<div class="olm-flags">${chips.map(c=>`<span class="olm-flag">${c}</span>`).join('')}</div>`:''}
  <div class="olm-need${need.quiet?' quiet':''}">${esc(need.t)}</div></div></div>`;
}
function paint(){
 const root=el('olmRoot');if(!root)return;
 const list=el('olmList'),state=el('olmState'),note=el('olmNote');
 const running=S.starting||(S.last&&S.last.state==='running');
 if(state){state.textContent=running?'Reading…':(S.last&&S.last.state==='done'?'Up to date':(S.last&&S.last.state==='failed'?'Stopped':'Ready'));state.dataset.state=running?'running':(S.last&&S.last.state)||'';}
 const msgs=S.msgs?Object.values(S.msgs):[];
 const imp=msgs.filter(important).sort((a,b)=>(b.lastSeen||0)-(a.lastSeen||0));
 const rest=msgs.filter(m=>!important(m)).sort((a,b)=>(b.lastSeen||0)-(a.lastSeen||0));
 const unread=msgs.filter(m=>m.unread).length;
 const badge=el('mailTabCount');if(badge){badge.hidden=!unread;badge.textContent=unread;}
 const stUnread=el('olmStatUnread'),stImp=el('olmStatImp'),stAll=el('olmStatAll');
 if(stUnread)stUnread.textContent=unread;
 if(stImp)stImp.textContent=imp.length;
 if(stAll)stAll.textContent=msgs.length;
 if(list){
  if(!msgs.length)list.innerHTML=`<div class="olm-empty"><div class="big">✉️</div><p>${running?'Reading your inbox now. This takes about a minute.':'No mails read yet.<br>Tap “Read my inbox” and the latest mails appear here.'}</p></div>`;
  else{
   const groups=[];
   if(imp.length&&(S.filter==='all'||S.filter==='important'))groups.push(`<div class="olm-group hot">Needs attention · ${imp.length}</div>`+imp.map(row).join(''));
   if(rest.length&&S.filter==='all')groups.push(`<div class="olm-group">Everything else · ${rest.length}</div>`+rest.map(row).join(''));
   if(S.filter==='important'&&!imp.length)groups.push('<div class="olm-empty"><div class="big">🌤️</div><p>Nothing needs attention right now.<br>Enjoy the quiet.</p></div>');
   list.innerHTML=groups.join('');
  }
 }
 if(note){
  const t=S.last&&(S.last.finishedAt||S.last.updatedAt);
  note.textContent=S.last&&S.last.state==='done'?`Last read ${stamp(t)} · read-only, your mailbox is never changed`:(S.last&&S.last.note)||'Your inbox appears here after the first read';
 }
 const err=el('olmError');if(err){err.hidden=!S.error;err.textContent=S.error||'';}
 const btn=el('olmRefresh');if(btn){btn.disabled=!!running;btn.textContent=running?'Reading your inbox…':'Read my inbox';}
}
async function refresh(){
 if(S.starting)return;S.starting=true;S.error='';paint();
 try{
  const tag='omp'+Date.now().toString(36);
  await api('workflows/outlook-reader.yml/dispatches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{hotel:S.hotel,tag}})});
 }catch(e){S.error=String(e.message||e);}
 S.starting=false;paint();
}
function shell(){
 const root=el('olmRoot');if(!root)return;
 root.innerHTML=`<header class="olm-hero"><div class="olm-mark" aria-hidden="true">✉️</div><div><p class="olm-eyebrow">OUTLOOK · WORK MAIL</p><h1>Mail assistant</h1><p>Your inbox, read for you. Important mails first, with what each one needs.</p></div><span class="olm-pill" id="olmState">Ready</span></header>
 <div class="olm-main"><section class="olm-card"><div class="olm-heading"><div><h2>Inbox</h2><p id="olmNote"></p></div></div>
 <div class="olm-stats"><div class="olm-stat"><b>Unread</b><strong id="olmStatUnread">0</strong></div><div class="olm-stat hot"><b>Needs attention</b><strong id="olmStatImp">0</strong></div><div class="olm-stat"><b>On the list</b><strong id="olmStatAll">0</strong></div></div>
 <div class="olm-ctl"><button class="btn" type="button" id="olmRefresh">Read my inbox</button><select id="olmFilter" aria-label="Which mails to show"><option value="all">All mails</option><option value="important">Needs attention only</option></select></div>
 <div id="olmError" class="olm-err" role="alert" hidden></div>
 <div id="olmList" class="olm-list"></div>
 <p class="olm-note">Read-only: mails are never moved, marked or answered by HotelOps. AI summaries and draft replies are next.</p></section></div>`;
 el('olmRefresh').onclick=()=>refresh();
 el('olmFilter').onchange=e=>{S.filter=e.target.value;paint();};
}
function open(){
 S.hotel=hid();
 if(typeof showPanel==='function')showPanel('mail');
 shell();detach();
 if(!S.hotel){S.error='Open your hotel first.';paint();return;}
 listen('outlookMail/last',v=>{S.last=v;paint();});
 listen('outlookMail/msgs',v=>{S.msgs=v||{};paint();});
 paint();
}
W.OutlookMail={open};
})(window,document);
