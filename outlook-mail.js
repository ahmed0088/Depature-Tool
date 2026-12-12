// Outlook mail assistant: the private inbox list read by the cloud reader, read-only against the mailbox.
// Important mails stand out first, each mail shows what it needs. AI summaries and draft replies land in later milestones.
(function(W,D){
'use strict';
const API='https://api.github.com/repos/ahmed0088/Depature-Tool/actions/',KEY='ho_gh_start_key_v1';
const S={hotel:'',msgs:null,sent:null,last:null,starting:false,error:'',refs:[],filter:'all',summary:null,summarizing:false,openKey:'',drafts:{},busyKey:'',q:'',actions:{},markAllArmed:0,pins:{},sendArmed:{},gymLoaded:false,gymLoading:false,gymMembers:{},gymReceipts:{},gymError:'',sort:'new',autoT:0,autoDispatched:0};
const el=id=>D.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const db=()=>{try{return W.firebase?.database?.();}catch(_){return null;}};
const hid=()=>typeof HOTEL_ID!=='undefined'?String(HOTEL_ID||''):'';
const ref=p=>db()?.ref('hotels/'+S.hotel+'/'+p);
// Mail lives in an owner-only space (database rules: only his accounts), not in the shared hotel data other staff can read.
const OWNER_UID='5Edye5HDQtOwFRIAgChfv7pessJ3';
const oref=p=>db()?.ref('ownerPrivate/'+OWNER_UID+'/'+p);
const stamp=t=>t?new Date(t).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
function smallGet(key){for(const storage of ['sessionStorage','localStorage'])try{const v=W[storage].getItem(key);if(v!==null)return v;}catch(_){}return null;}
async function api(path,options={}){const key=W.HoCloudKey?W.HoCloudKey.get():smallGet(KEY)||'';if(!key)throw Error('Save your GitHub start key in Connection settings first (the same key as the other cloud tools).');const r=await fetch(API+path,{...options,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+key,'X-GitHub-Api-Version':'2022-11-28',...(options.headers||{})}});if(r.status===429){const ra=+r.headers.get('retry-after')||0,wait=ra>=90?Math.ceil(ra/60)+' minutes':ra>=30?'about a minute':'a few minutes';throw Error('GitHub is limiting how often jobs can start right now. Your action is saved - wait '+wait+', then tap the button once more.');}if(!r.ok&&W.HoCloudKey&&[401,403,404].includes(r.status))throw Error(W.HoCloudKey.problem(r.status,r.headers?.get?.('x-ratelimit-remaining'))+' Open Settings → Cloud automation.');if(!r.ok)throw Error('GitHub could not process this request ('+r.status+').');return r.status===204?null:r.json();}
// The Ops Brain (free Gemini) summarizes HIS OWN work mail only - his explicit OK (Dec 8). Guest and hotel data never go there.
const BRAIN='https://video-grabber-api.onrender.com/brain/ask';
async function brain(q,system){
 const u=W.firebase&&firebase.auth&&firebase.auth().currentUser;if(!u)throw Error('Sign in first.');
 const t=await u.getIdToken();
 const r=await fetch(BRAIN,{method:'POST',headers:{'Content-Type':'application/json','X-HO-Token':t},body:JSON.stringify({q,system,ctx:''})});
 const j=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(j&&j.error?String(j.error):'The assistant is unreachable right now.');
 return String(j.text||'').trim();
}
const MAIL_SYS='You are the mail assistant of Ahmed, the duty manager of ibis Styles Dubai Deira. Answer in simple, short English. Be concrete. Never invent mail content that is not given to you.';
// Important = needs his eyes first: unread or flagged. These lead the list.
const important=m=>!!(m&&(m.unread||m.flags&&m.flags.flagged));
// Mail-client tabs: rule-based, reads only. Urgent = unread or flagged (leads); Managers = Accor
// colleagues; Guests = the booking channels; Newsletters = bulk senders. Everything else lives in All.
// The list only carries display names (sometimes addresses), so classify on sender + subject + preview.
const OTA=/booking\.com|expedia|trip\.com|agoda|hrs\.com|hotelbeds|airbnb|\bguest\b|reservation|voucher|check-?in/i;
const BULK=/no-reply|noreply|donotreply|newsletter|notification|promo|marketing|updates@|reports@|message recall|delivery (status|failure)/i;
function tabOf(m){
 const hay=[m&&m.sender,m&&m.subject,m&&m.preview].map(x=>String(x||'')).join(' ');
 if(important(m))return 'urgent';
 if(/accor\.com/i.test(hay))return 'managers';
 if(OTA.test(hay))return 'guests';
 if(BULK.test(hay))return 'newsletters';
 return 'other';
}
const TABS=[['all','All'],['urgent','Urgent'],['managers','Managers'],['guests','Guests'],['newsletters','Newsletters'],['gym','Gym']];
// What each mail needs, first pass (plain rules; AI wording arrives with the brain milestone).
function needOf(m){
 if(!m)return {t:'',quiet:true};
 const sender=String(m.sender||'');
 if(/no-reply|noreply|donotreply/i.test(sender))return {t:'For information. No reply needed.',quiet:true};
 if(m.flags&&m.flags.flagged)return {t:'You flagged this. Worth another look.'};
 if(m.unread&&m.flags&&m.flags.has_attachments)return {t:'Unread, with a file to check.'};
 if(m.unread)return {t:'Unread. Tap to read it here.'};
 if(m.flags&&m.flags.has_attachments)return {t:'Has a file attached.',quiet:true};
 return {t:'Read. Nothing waiting on you.',quiet:true};
}
// Strip markdown marks the brain may emit so nothing raw ever shows.
const cleanMd=t=>String(t||'').replace(/\*\*/g,'').replace(/^\s*[\*\u2022\-]\s+/gm,'').replace(/^\s*#+\s*/gm,'').trim();
// Turn the brain's grouped text (**URGENT**, * item, final **most important** line) into sections.
function parseSummary(text){
 const secs=[],order={URGENT:0,MANAGERS:1,GUESTS:2,REPORTS:3,NEWSLETTERS:4};
 let cur=null,hero='';
 for(const raw of String(text||'').split('\n')){
  const line=raw.trim();if(!line)continue;
  const h=line.match(/^\*\*\s*([A-Za-z][A-Za-z &]{1,30}?)\s*\*\*:?\s*$/)||line.match(/^#+\s*([A-Za-z][A-Za-z &]{1,30}?)\s*:?\s*$/);
  const hm=line.match(/most important/i);
  if(h&&!hm){cur={name:h[1].toUpperCase(),items:[]};secs.push(cur);continue;}
  if(hm){hero=cleanMd(line).replace(/^The single most important thing to do first:?\s*/i,'');continue;}
  const item=cleanMd(line);
  if(!item||/^none\.?$/i.test(item))continue;
  if(!cur){cur={name:'INBOX',items:[]};secs.push(cur);}
  cur.items.push(item);
 }
 return {secs:secs.filter(x=>x.items.length).sort((a,b)=>(order[a.name]??9)-(order[b.name]??9)),hero};
}
function summaryHtml(){
 const {secs,hero}=parseSummary(S.summary&&S.summary.text);
 if(!secs.length&&!hero)return `<div class="olm-sumtext">${esc(cleanMd(S.summary.text)).replace(/\n/g,'<br>')}</div>`;
 const cls={URGENT:'urg',MANAGERS:'mgr',GUESTS:'gst',REPORTS:'rep',NEWSLETTERS:'nws'};
 const lbl={URGENT:'Urgent - act today',MANAGERS:'From managers',GUESTS:'About guests',REPORTS:'Daily reports',NEWSLETTERS:'Newsletters'};
 return `${hero?`<div class="olm-first"><p class="olm-first-k">DO THIS FIRST</p><p class="olm-first-t">${esc(hero)}</p></div>`:''}
 ${secs.map(sc=>`<div class="olm-sec ${cls[sc.name]||'rep'}"><div class="olm-sechead"><span class="olm-secdot"></span>${esc(lbl[sc.name]||sc.name)}<em>${sc.items.length}</em></div>${sc.items.map(i=>`<div class="olm-secitem">${esc(i)}</div>`).join('')}</div>`).join('')}`;
}
const initials=s=>{const w=String(s||'').trim().split(/\s+/).filter(Boolean);return ((w[0]||'?')[0]+(w.length>1?w[w.length-1][0]:'')).toUpperCase();};
function detach(){for(const r of S.refs)r.off();S.refs=[];clearInterval(S.autoT);}
function listen(path,fn){const r=/^outlookMail\//.test(path)?oref(path):ref(path);if(!r)return;r.on('value',s=>fn(s.val()),()=>{S.error='Cannot read this hotel’s private mail state.';paint();});S.refs.push(r);}
const keyOf=m=>String(m&&m._k||'')||String(m.convid||'').slice(-24)||String(m.sender+'|'+m.subject);
const findMsg=k=>[...(S.msgs?Object.values(S.msgs):[]),...(S.sent?Object.values(S.sent):[])].find(x=>x&&keyOf(x)===k);
// Latest queued/done/failed action state for one mail, shown under it.
function actStatus(m){
 if(!m||!m._k)return {text:'',queued:false};
 const a=Object.values(S.actions||{}).filter(x=>x&&x.msgKey===m._k).sort((x,y)=>(y.requestedAt||0)-(x.requestedAt||0))[0];
 if(!a)return {text:'',queued:false};
 if(a.status==='queued')return {text:'On its way to Outlook, about a minute…',queued:true};
 if(a.status==='done'&&a.skipped)return {text:'',queued:false};
 if(a.status==='done')return {text:a.type==='archive'?'Archived in Outlook.':(a.type==='markRead'?'Marked read in Outlook.':'Done.'),queued:false};
 if(a.status==='failed')return {text:'Could not do it in Outlook: '+String(a.error||'please try again'),queued:false,failed:true,type:a.type};
 return {text:'',queued:false};
}
// Queue one action he explicitly tapped, then start the cloud actions worker (15s dispatch debounce;
// the worker picks up everything queued, so rapid taps land in one run).
let lastActDispatch=0,actDispatchTimer=0,actDispatchInFlight=false;
// One start per burst: taps inside the 15s window schedule a single trailing start, never a
// duplicate. On GitHub throttling (429) the start stops with a clear message - no automatic retry.
async function dispatchActions(){
 if(actDispatchInFlight)return;
 const n=Date.now(),wait=15000-(n-lastActDispatch);
 if(wait>0){if(!actDispatchTimer)actDispatchTimer=setTimeout(()=>{actDispatchTimer=0;dispatchActions().catch(e=>{S.error=String(e.message||e);paint();});},wait);return;}
 actDispatchInFlight=true;lastActDispatch=Date.now();
 try{await api('workflows/outlook-actions.yml/dispatches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{hotel:S.hotel,tag:'oma'+Date.now().toString(36)}})});}
 finally{actDispatchInFlight=false;}
}
async function queueAction(type,m){
 if(!m||!m.convid)return;
 const id='oma'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
 S.actHold=Date.now()+8*60e3; // his taps go first: no auto-scan while they are on their way
 await oref('outlookMail/actions/'+id).set({type,convid:String(m.convid),msgKey:m._k||'',status:'queued',requestedAt:Date.now()});
 await dispatchActions();
}
// Gym & pool: a mail that talks about a membership shows it, and if the member is not on the
// Gym page yet, "Add to Gym" opens that page's own form, filled. Reads are automatic; the add
// itself happens only on his tap, reviewed and saved by him in the Gym form. Parsing reuses the
// Gym page's own reader (hoGymPure.parseEmail), so both places understand the same mails.
const GYM_STRONG=/\b(gym|pool|fitness|health\s*club|swimming)\b/i;
const GYM_SOFT=/\bmembership\b/i,GYM_SOFT2=/\b(renew|extend|payment|receipt|subscription|aed|month|valid|expire)/i;
const isGymMail=m=>{const hay=[m&&m.sender,m&&m.subject,m&&m.preview].map(x=>String(x||'')).join(' ');return GYM_STRONG.test(hay)||(GYM_SOFT.test(hay)&&GYM_SOFT2.test(hay));};
const gymToday=()=>typeof hoLocalISO==='function'?hoLocalISO():new Date().toISOString().slice(0,10);
const gymList=()=>Object.entries(S.gymMembers||{}).map(([id,m])=>({...m,id})).filter(x=>x.name);
// The same Outlook row may be mirrored in both inbox and search; both keys use the same underlying hash.
const gymSource=m=>m?.convid&&m?._k?String(m._k).replace(/^s_/,''):'';
const gymApplied=src=>src&&(Object.hasOwn(S.gymReceipts,src)||W.hoGymPure.sourceApplied(gymList(),src));
function watchGymMembers(){
 if(S.gymLoading||S.gymLoaded||!S.hotel)return;
 S.gymLoading=true;S.gymError='';
 const r=ref('gym');
 if(!r){S.gymLoading=false;S.gymError='Could not load the Gym roster.';return;}
 S.refs.push(r);
 r.on('value',snap=>{const v=snap.val()||{};S.gymMembers=v.members||{};S.gymReceipts=v.mailReceipts||{};S.gymLoading=false;S.gymLoaded=true;S.gymError='';paint();},()=>{S.gymLoaded=false;S.gymLoading=false;S.gymError='Could not load the Gym roster.';paint();});
}
function gymParsed(m){
 if(!W.hoGymPure)return null;
 const P=W.hoGymPure, body=(m.body&&m.body.text)||'',subject=m.subject||'',text=body||m.preview||'';
 // Do not read “today” in a stored mail as the day the app is opened. If the mail does
 // not say an absolute start date, a new membership's date is for the reviewer to set.
 const clean=x=>String(x).replace(/\b(?:today|tomorrow|from now)\b/gi,'');
 const a=P.parseEmail(clean(subject),''), b=P.parseEmail(clean(text),''), p=P.parseEmail(clean([subject,text].filter(Boolean).join('\n---\n')),'');
 if(!a.name&&/\b(?:gym|pool|fitness)\b.*\bmembership\b/i.test(subject)){
  const hit=subject.match(/\bfor\s+([\p{L}][\p{L}'’-]*(?:\s+[\p{L}][\p{L}'’-]*){1,6})\s*$/u);
  if(hit&&!/\b(?:days?|weeks?|months?|years?|pool|gym|access|extension|membership|renewal|the|and|new|days?|today|tomorrow|a|an|one|two|three)\b/i.test(hit[1])) a.name=hit[1];
 }
 if(a.name&&b.name&&!P.sameName(a.name,b.name)) return {...p,name:'',conflict:true};
 if(a.name&&!p.name) p.name=a.name;
 return p;
}
function gymCardHtml(m,k){
 if(!isGymMail(m))return '';
 if(!W.hoGymPure||!W.hoGym)return `<div class="olm-gym"><div class="olm-gym-head">🏋️ Gym membership mail</div><p class="olm-note">Open the Gym page to add this membership.</p></div>`;
 const p=gymParsed(m),hasBody=!!(m.body&&m.body.text),P=W.hoGymPure;
 if(p?.conflict)return `<div class="olm-gym"><div class="olm-gym-head">Gym membership</div><p class="olm-note">The subject and message name different people. Review the full mail and use the Gym page if needed.</p></div>`;
 if(!p||!p.name)return `<div class="olm-gym"><div class="olm-gym-head">🏋️ Gym membership mail</div>${hasBody?'<p class="olm-note">No member name was found in this mail. Add it by hand on the Gym page.</p>':'<p class="olm-note">Open this mail to load the full text and check for a member name.</p>'}</div>`;
 if(!hasBody)return `<div class="olm-gym"><div class="olm-gym-head">Gym membership</div><p class="olm-note">Possible match: ${esc(p.name)}. Open this mail to load its full text before reviewing membership changes.</p></div>`;
 let inner='';
 if(S.gymError)inner=`<p class="olm-note">${esc(S.gymError)}</p>`;
 else if(!S.gymLoaded)inner='<p class="olm-note">Checking the Gym page…</p>';
 else{
  const list=gymList(),cand=P.matchCandidates(list,p.name),applied=gymApplied(gymSource(m));
  const line=`${esc((p.title?p.title+'. ':'')+p.name)} · ${esc(P.TYPES[p.type]||'Gym')} · ${p.action==='extend'?'extension':'new'}${p.len?' · '+esc(P.lenLabel(p.len)):''}${p.start?' · from '+esc(P.fmtD(p.start)):p.action==='extend'?'':' · start date to confirm'}${p.end?' to '+esc(P.fmtD(p.end)):''}${p.price?' · AED '+esc(p.price):''}`;
  const cur=m2=>`${esc(m2.name)}${m2.room?' · room '+esc(m2.room):''}${m2.start?' · '+esc(P.fmtD(m2.start)):''}${m2.end?' → '+esc(P.fmtD(m2.end)):''}`;
  const pageBtn='<button class="olm-mini" type="button" data-olm-gympage>Open the Gym page</button>';
  if(applied){
   inner=`<p class="olm-gym-line">${line}</p><p class="olm-gym-ok">✓ Already applied from this mail. Nothing more to do. A new renewal needs its own mail, or use the Gym page.</p><div class="olm-gym-btns">${pageBtn}</div>`;
  }else if(!gymSource(m)){
   inner='<p class="olm-note">No stable mail reference. Review this membership from the Gym page.</p>';
  }else if(cand.exact.length===1&&!cand.partial.length){
   const match=cand.exact[0];
   inner=`<p class="olm-gym-line">${line}</p><p class="olm-gym-ok">✓ On the Gym page: <b>${cur(match)}</b></p><p class="olm-note">${p.action==='extend'?'Extending changes only the period, amount and payment, and adds one history entry. Name, room and ID stay as they are. You review and tap Save in the form.':'Already on the roster, so it is not added again.'}</p><div class="olm-gym-btns">${p.action==='extend'?`<button class="olm-mini gold" type="button" data-olm-gymext="${esc(k)}" data-gym-id="${esc(match.id)}">Review extension for ${esc(match.name)}</button>`:''}${pageBtn}</div>`;
  }else if(cand.exact.length>1||cand.partial.length){
   const all=[...cand.exact,...cand.partial];
   inner=`<p class="olm-gym-line">${line}</p><p class="olm-gym-miss">Not sure which member this is. Nothing is picked for you:</p><ul class="olm-gym-cands">${all.map(c=>`<li><span>${cur(c)}</span>${p.action==='extend'?`<button class="olm-mini" type="button" data-olm-gymext="${esc(k)}" data-gym-id="${esc(c.id)}" aria-label="Review extension for ${esc(c.name)}">Review extension</button>`:''}</li>`).join('')}</ul><div class="olm-gym-btns"><button class="olm-mini gold" type="button" data-olm-gymadd="${esc(k)}">None of them: add as new</button>${pageBtn}</div>`;
  }else{
   inner=`<p class="olm-gym-line">${line}</p><p class="olm-gym-miss">Not on the Gym page yet.</p><div class="olm-gym-btns"><button class="olm-mini gold" type="button" data-olm-gymadd="${esc(k)}">Add to the Gym page</button></div>`;
  }
 }
 return `<div class="olm-gym"><div class="olm-gym-head">🏋️ Gym membership mail</div>${inner}</div>`;
}
function gymAdd(k){
 const m=findMsg(k);if(!m||!W.hoGym)return;
 const p=gymParsed(m),src=gymSource(m);if(!p?.name||!m.body?.text||!src||!S.gymLoaded)return;
 if(gymApplied(src)){S.error='This mail was already applied to a member.';paint();return;}
 W.hoGym.add({src,title:p.title,name:p.name,kind:p.kind||'guest',room:p.room,type:p.type,start:p.start||'',len:p.len||'custom',end:p.end,price:p.price,idType:p.idType,idNo:p.idType==='eid'?W.hoGymPure.fmtEid(p.idNo):p.idNo,nat:p.nat,phone:p.phone,email:p.email,plate:p.plate});
}
function gymExtend(k,id){
 const m=findMsg(k);if(!m||!W.hoGym||!id)return;
 const p=gymParsed(m),src=gymSource(m);if(!p?.name||!m.body?.text||p.action!=='extend'||!src||!S.gymLoaded)return;
 const mm=(S.gymMembers||{})[id];
 if(!mm||mm.del){S.error='Open the Gym page once, then extend from here.';paint();return;}
 const t=gymToday();
 const on=mm&&W.hoGymPure.isIso(mm.end)&&mm.end>=t;
 const mode=p.start||(!p.start&&/\b(today|tomorrow|from now)\b/i.test((m.subject||'')+' '+(m.body?.text||'')))?'date':on?'after':'today';
 if(gymApplied(src)){S.error='This mail was already applied to a member.';paint();return;}
 W.hoGym.extend(id,{src,member:mm,len:p.len||'custom',mode,date:p.start,end:p.end,price:p.price});
}
// Pinned mails float to the top. In-app organizing only: the pin lives in HotelOps, never in Outlook.
function togglePin(k){
 const m=findMsg(k);if(!m||!m._k)return;
 const on=!(S.pins&&S.pins[m._k]);
 oref('outlookMail/pins/'+m._k).set(on?{at:Date.now()}:null).catch(()=>{});
 if(S.pins){if(on)S.pins[m._k]=true;else delete S.pins[m._k];}
 paint();
}
const pinned=m=>!!(m&&m._k&&S.pins&&S.pins[m._k]);
const byPinThenTime=(a,b)=>((pinned(b)?1:0)-(pinned(a)?1:0))||((b.lastSeen||0)-(a.lastSeen||0));
// List order he picks in the toolbar. Pins always stay on top; the sort orders what is under them.
const sortRows=arr=>{
 const mode=S.sort||'new';
 const base=(a,b)=>mode==='old'?(a.lastSeen||0)-(b.lastSeen||0)
  :mode==='sender'?String(a.sender||'').localeCompare(String(b.sender||''))||((b.lastSeen||0)-(a.lastSeen||0))
  :mode==='unread'?((b.unread?1:0)-(a.unread?1:0))||((b.lastSeen||0)-(a.lastSeen||0))
  :((b.lastSeen||0)-(a.lastSeen||0));
 return arr.sort((a,b)=>((pinned(b)?1:0)-(pinned(a)?1:0))||base(a,b));
};
// His tap on a mail opens it: fetch the full text, and mark that one mail read (both approved per-open by him).
async function openTapped(k){
 const m=findMsg(k);if(!m)return;
 try{
  if(isGymMail(m))watchGymMembers();
  if(!(m.body&&m.body.text))await queueAction('openBody',m);
  if(m.unread)await queueAction('markRead',m);
 }catch(e){S.error=String(e.message||e);}
 paint();
}
// Send the AI draft he reviewed, only on his explicit second tap. The worker sends exactly this text.
async function sendDraft(k){
 const m=findMsg(k);if(!m)return;
 const text=String(S.drafts[k]||'').trim();
 if(!text){S.error='Draft the reply first, read it, then send.';paint();return;}
 const now=Date.now();
 if(!S.sendArmed[k]||now-S.sendArmed[k]>8000){S.sendArmed[k]=now;paint();return;}
 delete S.sendArmed[k];
 try{
  const id='oma'+now.toString(36)+Math.random().toString(36).slice(2,6);
  await oref('outlookMail/actions/'+id).set({type:'sendMail',convid:String(m.convid),msgKey:m._k||'',body:text,status:'queued',requestedAt:now});
  await dispatchActions();
 }catch(e){S.error=String(e.message||e);}
 paint();
}
// His tap searches all of Outlook (every folder, incl. Deleted Items) for mails the mirror has not seen. Read-only.
async function searchSentOutlook(){
 const q=S.q.trim();if(q.length<2)return;
 const now=Date.now();
 try{
  const id='oma'+now.toString(36)+Math.random().toString(36).slice(2,6);
  S.actHold=now+8*60e3;
  await oref('outlookMail/actions/'+id).set({type:'searchMail',query:q.slice(0,80),status:'queued',requestedAt:now});
  await dispatchActions();
 }catch(e){S.error=String(e.message||e);}
 paint();
}
async function archiveMail(k){
 const m=findMsg(k);if(!m)return;
 try{await queueAction('archive',m);}catch(e){S.error=String(e.message||e);}
 paint();
}
// Bulk mark-read: one deliberate tap arms it, the confirming second tap within 6s queues it.
async function markAllRead(){
 const unread=(S.msgs?Object.values(S.msgs):[]).filter(m=>m&&m.unread).length;
 if(!unread){S.error='Everything is already read.';paint();return;}
 const now=Date.now();
 if(!S.markAllArmed||now-S.markAllArmed>6000){S.markAllArmed=now;paint();return;}
 S.markAllArmed=0;
 try{
  const id='oma'+now.toString(36)+Math.random().toString(36).slice(2,6);
  await oref('outlookMail/actions/'+id).set({type:'markAllRead',status:'queued',requestedAt:now});
  await dispatchActions();
 }catch(e){S.error=String(e.message||e);}
 paint();
}
function row(m){
 const imp=important(m),need=needOf(m),fl=m.flags||{},k=keyOf(m),open=S.openKey===k,busy=S.busyKey===k;
 const act=open?actStatus(m):{text:'',queued:false};
 const chips=[];
 const FOLDER_NAME={sent:'Sent Items',inbox:'Inbox',deleted:'Deleted Items',archive:'Archive',drafts:'Drafts',junk:'Junk Email',outbox:'Outbox','conversation history':'Conversation History'};
 if(m._sent)chips.push(!m.folder||m.folder==='sent'?'Sent by you':(FOLDER_NAME[m.folder]?'In '+FOLDER_NAME[m.folder]:'Found in Outlook'));
 if(fl.has_attachments)chips.push('Attachment');
 if(isGymMail(m))chips.push('Gym');
 if(fl.pinned)chips.push('Pinned');
 if(fl.replied)chips.push('Replied');
 if(fl.forwarded)chips.push('Forwarded');
 const draft=S.drafts[k];
 return `<div class="olm-row${m.unread?' unread':''}${imp?' imp':''}${open?' open':''}" data-olm-key="${esc(k)}" role="button" tabindex="0">
  <span class="olm-udot" aria-hidden="true"></span>
  <div class="olm-ava" aria-hidden="true">${esc(initials(m.sender))}</div>
  <div class="olm-body"><div class="olm-top"><span class="olm-sender">${esc(m.sender)}</span><button class="olm-pin${pinned(m)?' on':''}" type="button" data-olm-pin="${esc(k)}" title="${pinned(m)?'Unpin':'Pin to top'}" aria-label="${pinned(m)?'Unpin this mail':'Pin this mail to the top'}">${pinned(m)?'★':'☆'}</button><span class="olm-time">${esc(m.timeText||'')}</span></div>
  <div class="olm-subject">${imp?'<span class="olm-star" title="Important">★</span> ':''}${esc(m.subject||'(no subject)')}</div>
  ${m.preview?`<div class="olm-preview"${open?' style="-webkit-line-clamp:6"':''}>${esc(m.preview)}</div>`:''}
  ${chips.length?`<div class="olm-flags">${chips.map(c=>`<span class="olm-flag">${c}</span>`).join('')}</div>`:''}
  <div class="olm-need${need.quiet?' quiet':''}">${esc(need.t)}</div>
  ${open||S.filter==='gym'?gymCardHtml(m,k):''}
  ${open?`<div class="olm-full">${m.body&&m.body.text?esc(m.body.text).replace(/\n/g,'<br>'):(act.failed&&act.type==='openBody'?'<p class="olm-note">The full text could not be loaded this time. The preview above is what Outlook showed. Close it and tap the mail again to retry.</p>':'<p class="olm-note">Opening the full mail… it appears here after the cloud run (about a minute).</p>')}</div>`:''}
  ${open&&S['sum_'+k]?`<div class="olm-aisum">${esc(cleanMd(S['sum_'+k]))}</div>`:''}
  ${open&&act.text?`<p class="olm-act-status">${esc(act.text)}</p>`:''}
  ${open?`<div class="olm-actions">
   <button class="olm-mini" type="button" data-olm-sum="${esc(k)}" ${busy?'disabled':''}>${busy?'Thinking…':'Summarize this mail'}</button>
   ${m._sent?'':`<button class="olm-mini gold" type="button" data-olm-draft="${esc(k)}" ${busy?'disabled':''}>${busy?'Writing…':'Draft a reply'}</button>
   <button class="olm-mini" type="button" data-olm-arch="${esc(k)}" ${act.queued?'disabled':''}>${act.queued?'Working…':'Archive'}</button>`}
   <a class="olm-mini" href="https://outlook.office.com/mail/${m._sent&&(!m.folder||m.folder==='sent')?'sentitems':''}" target="_blank" rel="noopener">Open in Outlook ↗</a></div>
  ${draft?`<div class="olm-draft"><div class="olm-draft-head"><b>Draft reply · read it first</b><span class="olm-draft-tools"><button class="olm-mini" type="button" data-olm-copy="${esc(k)}">Copy</button><button class="olm-mini gold" type="button" data-olm-send="${esc(k)}">${S.sendArmed[k]?'Tap again to send':'Send this reply'}</button></span></div><div class="olm-draft-text">${esc(cleanMd(draft))}</div><p class="olm-note">${m.sentReply?'Sent in Outlook '+stamp(m.sentReply.at)+'.':'Sends from your real Outlook, only when you tap twice. Nothing is sent automatically.'}</p></div>`:''}`:''}
 </div></div>`;
}
function paint(){
 try{paintInner();}catch(e){const root=el('olmList');if(root)root.innerHTML='<div class="olm-empty"><p>Something glitched while drawing the list. Close and reopen Mail assistant.</p></div>';}}
function paintInner(){
 const root=el('olmRoot');if(!root)return;
 const list=el('olmList'),state=el('olmState'),note=el('olmNote');
 const running=S.starting||(S.last&&S.last.state==='running');
 if(state){state.textContent=running?'Reading…':(S.last&&S.last.state==='done'?'Up to date':(S.last&&S.last.state==='failed'?'Stopped':'Ready'));state.dataset.state=running?'running':(S.last&&S.last.state)||'';}
 let msgs=S.msgs?Object.values(S.msgs):[];
 const q=S.q.trim().toLowerCase();
 if(q)msgs=msgs.filter(m=>(String(m.sender)+' '+String(m.subject)+' '+String(m.preview)).toLowerCase().includes(q));
 const sentHits=q?sortRows(Object.values(S.sent||{}).filter(m=>m&&(String(m.sender)+' '+String(m.subject)+' '+String(m.preview)).toLowerCase().includes(q))):[];
 const lastSearch=Object.values(S.actions||{}).filter(x=>x&&x.type==='searchMail').sort((a,b)=>(b.requestedAt||0)-(a.requestedAt||0))[0];
 const searchBusy=lastSearch&&lastSearch.status==='queued';
 const searchBtn=q.length>=3?`<div class="olm-searcholder"><button class="olm-mini" type="button" data-olm-searcholder="1" ${searchBusy?'disabled':''}>${searchBusy?'Searching Outlook…':'Search all of Outlook (incl. Deleted)'}</button>${lastSearch&&lastSearch.status==='done'&&lastSearch.found!==undefined?`<span class="olm-note-inline">Last Outlook search found ${lastSearch.found}.</span>`:''}</div>`:'';
 const foundMoved=sentHits.some(m=>m&&m.folder&&m.folder!=='sent');
 const sentSection=(sentHits.length?`<div class="olm-group sent">${foundMoved?'Found in Outlook':'Sent by you'} · ${sentHits.length}</div><div class="olm-list">${sentHits.map(row).join('')}</div>`:'')+searchBtn;
 const unread=msgs.filter(m=>m.unread).length;
 const imp=msgs.filter(important);
 const sentGymHits=q?sentHits:Object.values(S.sent||{});
 const gymAll=(()=>{const seen=new Set();return [...msgs,...sentGymHits].sort((a,b)=>Number(!!b?.body?.text)-Number(!!a?.body?.text)).filter(x=>{if(!x||!isGymMail(x))return false;const kk=gymSource(x)||keyOf(x);if(seen.has(kk))return false;seen.add(kk);return true;});})();
 const counts={all:msgs.length,urgent:0,managers:0,guests:0,newsletters:0,gym:gymAll.length};
 for(const m of msgs){const tb=tabOf(m);if(counts[tb]!==undefined)counts[tb]++;}
 counts.urgent=msgs.filter(important).length;
 const tabs=el('olmTabs');
 if(tabs)tabs.innerHTML=TABS.map(([v,l])=>`<button class="olm-tab${S.filter===v?' on':''}" type="button" role="tab" aria-selected="${S.filter===v}" data-olm-tab="${v}">${l}${counts[v]?` <em>${counts[v]}</em>`:''}</button>`).join('');
 const badge=el('mailTabCount');if(badge){badge.hidden=!unread;badge.textContent=unread;}
 const stUnread=el('olmStatUnread'),stImp=el('olmStatImp'),stAll=el('olmStatAll');
 if(stUnread)stUnread.textContent=unread;
 if(stImp)stImp.textContent=imp.length;
 if(stAll)stAll.textContent=msgs.length;
 if(list){
  if(!msgs.length&&S.filter!=='gym')list.innerHTML=q?(sentSection||`<div class="olm-empty"><div class="big">⌕</div><p>No mail matches “${esc(S.q.trim())}”.<br>Try another word.</p></div>`):`<div class="olm-empty"><div class="big">✉️</div><p>${running?'Reading your inbox now. This takes about a minute.':'No mails read yet.<br>Tap “Read my inbox” and the latest mails appear here.'}</p></div>`;
  else{
   const groups=[];
   if(S.filter==='gym'){
    if(gymAll.length)groups.push(`<div class="olm-group">Gym &amp; pool membership mails · ${gymAll.length}</div><p class="olm-note">Each mail shows what it would do. Nothing is saved until you open the form and tap Save.</p><div class="olm-list">${sortRows(gymAll).map(row).join('')}</div>`);
    else groups.push('<div class="olm-empty"><div class="big">🏋️</div><p>No membership mails found yet.</p></div>');
   }else if(S.filter==='all'){
    const imp=sortRows(msgs.filter(important));
    const rest=sortRows(msgs.filter(m=>!important(m)));
    if(imp.length)groups.push(`<div class="olm-group hot">Needs attention · ${imp.length}</div><div class="olm-list">${imp.map(row).join('')}</div>`);
    if(rest.length)groups.push(`<div class="olm-group">Everything else · ${rest.length}</div><div class="olm-list">${rest.map(row).join('')}</div>`);
   }else{
    const sel=sortRows(msgs.filter(m=>S.filter==='urgent'?important(m):tabOf(m)===S.filter));
    const name=(TABS.find(t=>t[0]===S.filter)||[])[1]||'';
    if(sel.length)groups.push(`<div class="olm-group">${name} · ${sel.length}</div><div class="olm-list">${sel.map(row).join('')}</div>`);
    else groups.push(`<div class="olm-empty"><div class="big">🌤️</div><p>Nothing in ${esc(name)} right now.</p></div>`);
   }
   list.innerHTML=groups.join('')+(S.filter==='gym'?searchBtn:sentSection);
  }
 }
 if(note){
  const t=S.last&&(S.last.finishedAt||S.last.updatedAt);
  note.textContent=S.last&&S.last.state==='done'?`Last read ${stamp(t)} · ${autoEnabled ? 'auto-read every 30 min' : 'manual read on this page'} · marked or archived only when you tap`:(S.last&&S.last.note)||'Your inbox appears here after the first read';
 }
 const sumBox=el('olmSummary');
 if(sumBox){
  if(S.summarizing)sumBox.innerHTML=`<div class="olm-sumcard"><div class="olm-sumhead">Summarizing your mails${S.sumProgress?' · '+esc(S.sumProgress):'…'}</div><p class="olm-note">Reading every mail, not just the first screen. The first run can take up to a minute.</p></div>`;
  else if(S.summary&&S.summary.text)sumBox.innerHTML=`<div class="olm-sumcard"><div class="olm-sumhead"><span class="olm-sumico" aria-hidden="true">✨</span>Inbox summary · ${stamp(S.summary.at)}</div>${summaryHtml()}</div>`;
  else sumBox.innerHTML='';
 }
 const err=el('olmError');if(err){err.hidden=!S.error;err.textContent=S.error||'';}
 const btn=el('olmRefresh');if(btn){btn.disabled=!!running;btn.textContent=running?'Reading your inbox…':'Read my inbox';}
 const sb=el('olmSummarize');if(sb){sb.disabled=!!running||S.summarizing||!(S.msgs&&Object.keys(S.msgs).length);sb.textContent=S.summarizing?(S.sumProgress?('Summarizing '+S.sumProgress):'Summarizing…'):'Summarize my mails';}
 const ma=el('olmMarkAll');if(ma){const armed=S.markAllArmed&&Date.now()-S.markAllArmed<6000;ma.disabled=!unread;ma.textContent=armed?('Tap again to mark '+unread+' read'):'Mark all read';ma.classList.toggle('gold',!!armed);}
}
async function summarize(){
 if(S.summarizing)return;
 const msgs=S.msgs?Object.values(S.msgs):[];
 if(!msgs.length){S.error='Read the inbox first.';paint();return;}
 S.summarizing=true;S.error='';S.sumProgress='';paint();
 const lineOf=(m,i)=>`${i+1}. From: ${m.sender} | Subject: ${m.subject||'(none)'} | ${String(m.preview||'').slice(0,120)}${m.unread?' | UNREAD':''}${m.flags&&m.flags.flagged?' | FLAGGED':''}`;
 const GROUP_RULE='Group these mails under exactly these headings, each on its own line: **URGENT** (act today), **MANAGERS** (from managers or colleagues), **GUESTS** (about guests), **REPORTS** (automatic daily reports), **NEWSLETTERS** (marketing or news). Under each heading one short bullet per mail, starting with * : what it is + what to do. Skip a heading that has no mails.';
 try{
  // pack all mails into chunks that fit the brain's question limit
  const chunks=[];let cur=[],len=0;
  msgs.forEach((m,i)=>{const l=lineOf(m,i);if(len+l.length>3800&&cur.length){chunks.push(cur);cur=[];len=0;}cur.push(l);len+=l.length+1;});
  if(cur.length)chunks.push(cur);
  const parts=[];
  for(let c=0;c<chunks.length;c++){
   S.sumProgress=chunks.length>1?`Part ${c+1} of ${chunks.length}…`:'';paint();
   const q='Here is '+(chunks.length>1?`part ${c+1} of ${chunks.length} of `:'')+'my work inbox ('+msgs.length+' mails total):\n'+chunks[c].join('\n')+'\n\n'+GROUP_RULE;
   parts.push(await brain(q,MAIL_SYS));
  }
  let text;
  if(parts.length===1){
   S.sumProgress='Finishing…';paint();
   text=await brain('Here is a grouped summary of my inbox:\n'+parts[0].slice(0,4500)+'\n\nEnd with one final line starting exactly with: The single most important thing to do first: (pick the one action that matters most). Keep the rest unchanged.',MAIL_SYS).catch(()=>parts[0]);
   if(!/most important/i.test(text))text=parts[0]+'\n**The single most important thing to do first:** open the urgent group above.';
  }else{
   S.sumProgress='Pulling it together…';paint();
   const merged=parts.map((p,i)=>`Part ${i+1}:\n${p.slice(0,2600)}`).join('\n\n').slice(0,5200);
   text=await brain('Merge these grouped summaries of one inbox into one clean summary. Dedupe repeated mails. '+GROUP_RULE+' End with one final line starting exactly with: The single most important thing to do first:\n\n'+merged,MAIL_SYS);
  }
  await oref('outlookMail/summary').set({at:Date.now(),text,count:msgs.length});
 }catch(e){S.error=String(e.message||e);}
 S.summarizing=false;S.sumProgress='';paint();
}
async function mailAction(k,kind){
 const m=findMsg(k);if(!m||S.busyKey)return;
 S.busyKey=k;S.error='';paint();
 try{
  const base=`Mail from: ${m.sender}\nSubject: ${m.subject||'(none)'}\nPreview: ${String(m.preview||'(no preview)').slice(0,400)}`;
  if(kind==='draft'){
   const text=await brain(base+'\n\nWrite a short, professional reply Ahmed can send. Warm but efficient hotel tone. Sign as Ahmed. Only the reply text, nothing else.',MAIL_SYS);
   S.drafts[k]=text;
  }else{
   const text=await brain(base+'\n\nIn two short lines: what is this mail about, and what should Ahmed do with it?',MAIL_SYS);
   S.drafts[k]='';
   const sumEl=true;
   S['sum_'+k]=text;
  }
 }catch(e){S.error=String(e.message||e);}
 S.busyKey='';paint();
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
 <div class="olm-main"><section class="olm-card"><div class="olm-heading"><div><h2>Inbox</h2></div></div>
 <div class="olm-run-columns"><section class="olm-run-primary" aria-label="Inbox actions"><div class="olm-stats"><div class="olm-stat"><b>Unread</b><strong id="olmStatUnread">0</strong></div><div class="olm-stat hot"><b>Needs attention</b><strong id="olmStatImp">0</strong></div><div class="olm-stat"><b>On the list</b><strong id="olmStatAll">0</strong></div></div>
 <div class="olm-ctl"><button class="btn" type="button" id="olmRefresh">Read my inbox</button><button class="btn alt" type="button" id="olmSummarize">Summarize my mails</button><button class="btn alt" type="button" id="olmMarkAll">Mark all read</button></div></section>
 <section class="olm-run-detail" aria-labelledby="olmReadStatus"><h3 id="olmReadStatus">Inbox read status</h3><p id="olmNote" role="status"></p><div id="olmError" class="olm-err" role="alert" hidden></div></section></div>
 <div class="olm-tabs" id="olmTabs" role="tablist"></div>
 <div class="olm-search"><span aria-hidden="true">⌕</span><input id="olmQ" type="search" placeholder="Search sender, subject or words…" autocomplete="off"><select id="olmSort" class="olm-sortsel" aria-label="Sort mails"><option value="new">Newest first</option><option value="unread">Unread first</option><option value="sender">Sender A–Z</option><option value="old">Oldest first</option></select></div>
 <div id="olmList"></div>
 <div id="olmSummary" class="olm-sum-end"></div>
 <p class="olm-note">Nothing happens by itself: a mail is marked read or archived only when you tap its button. Replies are still yours to send in Outlook.</p></section></div>`;
 el('olmRefresh').onclick=()=>refresh();
 el('olmSummarize').onclick=()=>summarize();
 el('olmMarkAll').onclick=()=>markAllRead();
 el('olmTabs').addEventListener('click',e=>{const b=e.target.closest('[data-olm-tab]');if(b){S.filter=b.getAttribute('data-olm-tab');if(S.filter==='gym')watchGymMembers();paint();}});
 el('olmQ').oninput=e=>{S.q=e.target.value;paint();};
 try{S.sort=localStorage.getItem('ho_olm_sort')||'new';}catch(_){ }
 const so=el('olmSort');if(so){so.value=S.sort;so.onchange=e=>{S.sort=e.target.value;try{localStorage.setItem('ho_olm_sort',S.sort);}catch(_){ }paint();};}
 el('olmList').addEventListener('click',e=>{
  const t=e.target;
  const sum=t.closest('[data-olm-sum]'),dr=t.closest('[data-olm-draft]'),cp=t.closest('[data-olm-copy]'),arch=t.closest('[data-olm-arch]'),rw=t.closest('.olm-row');
  const so=t.closest('[data-olm-searcholder]');if(so){searchSentOutlook();return;}
  if(sum){mailAction(sum.getAttribute('data-olm-sum'),'sum');return;}
  if(arch){archiveMail(arch.getAttribute('data-olm-arch'));return;}
  const ga=t.closest('[data-olm-gymadd]');if(ga){gymAdd(ga.getAttribute('data-olm-gymadd'));return;}
  const ge=t.closest('[data-olm-gymext]');if(ge){gymExtend(ge.getAttribute('data-olm-gymext'),ge.getAttribute('data-gym-id'));return;}
  const gp=t.closest('[data-olm-gympage]');if(gp){if(typeof showPanel==='function')showPanel('gym');return;}
  const pn=t.closest('[data-olm-pin]');if(pn){togglePin(pn.getAttribute('data-olm-pin'));return;}
  const sd=t.closest('[data-olm-send]');if(sd){sendDraft(sd.getAttribute('data-olm-send'));return;}
  if(dr){mailAction(dr.getAttribute('data-olm-draft'),'draft');return;}
  if(cp){const k=cp.getAttribute('data-olm-copy');if(typeof copyToClipboard==='function')copyToClipboard(S.drafts[k]||'',cp,'Copy');return;}
  if(rw&&!t.closest('a')){const k=rw.getAttribute('data-olm-key');const opening=S.openKey!==k;S.openKey=opening?k:'';paint();if(opening)openTapped(k);}
 });
}
let lastMount=0, autoEnabled=true, autoStart=0;
// mount is idempotent and safe to call from the app's panel restore (showPanel) as well as the nav.
function mount(options){
 const enableAuto=options?.autoScan!==false;const n=Date.now();if(n-lastMount<400&&autoEnabled===enableAuto)return;lastMount=n;autoEnabled=enableAuto;clearTimeout(autoStart);clearInterval(S.autoT);
 S.hotel=hid();
 // Land at the top of the panel: the app keeps the previous panel's scroll, and a shorter panel would open as a blank void.
 try{const root0=el('olmRoot');let x=root0;while(x&&x.scrollHeight<=x.clientHeight&&x!==D.body)x=x.parentElement;if(x&&x!==D.body)x.scrollTop=0;W.scrollTo(0,0);}catch(_){}
 shell();detach();S.gymLoading=false;S.gymLoaded=false;S.gymMembers={};S.gymReceipts={};
 if(!S.hotel){S.error='Open your hotel first.';paint();return;}
 listen('outlookMail/last',v=>{S.last=v;paint();});
 listen('outlookMail/msgs',v=>{S.msgs=v||{};for(const [mk,m] of Object.entries(S.msgs)){if(m)m._k=mk;}paint();});
 listen('outlookMail/sent',v=>{S.sent=v||{};for(const [mk,m] of Object.entries(S.sent)){if(m){m._k='s_'+mk;m._sent=true;}}paint();});
 listen('outlookMail/actions',v=>{S.actions=v||{};paint();});
 listen('outlookMail/pins',v=>{S.pins=v||{};paint();});
 listen('outlookMail/summary',v=>{S.summary=v;paint();});
 if(S.filter==='gym')watchGymMembers();
 clearInterval(S.autoT);
 if(autoEnabled){autoStart=setTimeout(autoScan,12000);S.autoT=setInterval(autoScan,30*60e3);}
 paint();
}
// Auto scan: the inbox reads itself. On open, when the last read is older than 15 min, and then
// every 30 min while this page is open. A tap on "Read my inbox" still works any time.
function autoScan(){
 if(!autoEnabled)return;
 const qd=Object.values(S.actions||{}).some(x=>x&&x.status==='queued'&&Date.now()-(x.requestedAt||0)<15*60e3);
 if(qd||Date.now()<(S.actHold||0))return; // actions share the Outlook session; a scan would make them wait ~5 min
 const at=S.last&&(S.last.finishedAt||S.last.updatedAt)||0;
 const running=S.starting||(S.last&&S.last.state==='running');
 if(!running&&Date.now()-at>15*60e3)refresh();
}
function open(){
 if(typeof showPanel==='function')showPanel('mail');
 mount();
}
// Phone: a proper "Mail assistant" tile in the More sheet (icon, label, unread badge).
function addMoreTile(){
 try{
  const grid=document.querySelector('#mobMoreDrawer .mob-more-grid, .mob-more-grid');
  if(!grid)return false;
  let b=grid.querySelector('.mob-more-item[data-panel="mail"]');
  if(!b){
   b=document.createElement('button');b.className='mob-more-item';b.dataset.panel='mail';b.type='button';
   b.setAttribute('onclick',"OutlookMail.open();(typeof closeMobMore==='function'?closeMobMore:function(){})()");
   b.innerHTML='<span class="mob-item-icon">\u2709\uFE0F</span><span class="mob-more-badge" id="mob-badge-mail"></span>Mail assistant';
   grid.insertBefore(b,grid.firstChild);
   if(typeof hoApplyIcons==='function')try{hoApplyIcons();}catch(e){}
  }
  const src=el('mailTabCount'),bd=b.querySelector('.mob-more-badge');
  if(src&&bd){const sync=()=>{bd.textContent=src.hidden?'':src.textContent;};sync();if(!src._olmObs){src._olmObs=1;new MutationObserver(sync).observe(src,{attributes:true,childList:true,characterData:true,subtree:true});}}
  return true;
 }catch(e){return false;}
}
let _tries=0;(function wait(){if(!addMoreTile()&&_tries++<40)setTimeout(wait,500);else setTimeout(addMoreTile,3000);})();
W.OutlookMail={open,mount};
})(window,document);
