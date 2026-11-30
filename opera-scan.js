// Run Opera scan: private cloud reads, existing reader and audit integrations.
(function(W,D){
'use strict';const C=W.OperaScanCore,A=W.hoOperaAuto;if(!C||!A)return;
const API='https://api.github.com/repos/ahmed0088/Depature-Tool/actions/',KEY='ho_gh_start_key_v1';
let updateTimer=null;
const receiptVolatile=new Map(),receiptMemory=new Map(),useLocks=new Map(),smallMemory=new Map();
function smallGet(key){if(smallMemory.has(key))return smallMemory.get(key);for(const storage of ['sessionStorage','localStorage'])try{const v=W[storage].getItem(key);if(v!==null)return v;}catch(_){}return null;}
function smallSet(key,value){smallMemory.set(key,value);try{W.localStorage.setItem(key,value);try{W.sessionStorage.removeItem(key);}catch(_){}return true;}catch(_){}try{W.sessionStorage.setItem(key,value);return true;}catch(_){}return false;}
function receiptScope(r){const uid=typeof currentUser!=='undefined'&&currentUser?.uid||currentProfile?.uid||'signed-in';return [uid,r.hotel,r.target.property].join('|');}
async function receiptDisk(scope,value){
 if(!W.indexedDB)return value===undefined?null:false;
 return new Promise(resolve=>{let done=false,db=null,timer;const finish=v=>{if(done)return;done=true;clearTimeout(timer);try{db?.close();}catch(_){}resolve(v);};timer=setTimeout(()=>finish(value===undefined?null:false),2000);
  try{const open=W.indexedDB.open('hotelops-opera-scan',1);open.onupgradeneeded=()=>open.result.createObjectStore('receipts');open.onerror=open.onblocked=()=>finish(value===undefined?null:false);open.onsuccess=()=>{db=open.result;if(done){db.close();return;}try{const tx=db.transaction('receipts',value===undefined?'readonly':'readwrite'),store=tx.objectStore('receipts');let found=null;if(value===undefined){const q=store.get(scope);q.onsuccess=()=>found=q.result||null;}else store.put(value,scope);tx.oncomplete=()=>finish(value===undefined?found:true);tx.onerror=tx.onabort=()=>finish(value===undefined?null:false);}catch(_){finish(value===undefined?null:false);}};}catch(_){finish(value===undefined?null:false);}
 });
}
async function loadReceipts(r){
 const scope=receiptScope(r),key='ho_opera_scan_receipts_v1_'+scope,box={schema:1,tags:{}};
 const merge=v=>{if(v?.schema!==1||!v.tags)return;for(const [tag,item]of Object.entries(v.tags))if(/^osc[a-z0-9]{8,60}$/.test(tag)&&Number(item?.at)>Date.now()-7*86400000)box.tags[tag]={at:Number(item.at),sent:{...box.tags[tag]?.sent,...item.sent}};};
 try{merge(JSON.parse(smallGet(key)||'null'));}catch(_){}merge(await receiptDisk(scope));merge(receiptMemory.get(scope));
 const old=smallGet('ho_opera_scan_applied_'+r.hotel);if(old===r.tag){const sent=Object.fromEntries((r.screens||[]).filter(s=>s.state==='complete').map(s=>[s.kind,'sent']));for(const b of r.bills||[])if(b.state==='read')sent['bill:'+b.conf]='sent';box.tags[r.tag]={at:r.finishedAt||Date.now(),sent:{...sent,...box.tags[r.tag]?.sent}};}
 box.tags=Object.fromEntries(Object.entries(box.tags).sort((a,b)=>b[1].at-a[1].at).slice(0,10));receiptMemory.set(scope,box);return {scope,key,box};
}
async function markSent(store,r,item,status='sent'){const record=store.box.tags[r.tag]||={at:r.finishedAt||Date.now(),sent:{}};record.sent[item]=status;store.box.tags=Object.fromEntries(Object.entries(store.box.tags).sort((a,b)=>b[1].at-a[1].at).slice(0,10));receiptMemory.set(store.scope,store.box);const disk=await receiptDisk(store.scope,store.box),small=smallSet(store.key,JSON.stringify(store.box));receiptVolatile.set(store.scope,!disk&&!small);return disk||small;}
const S={hotel:'',settings:null,active:null,result:null,want:null,starting:false,error:'',run:null,imported:'',query:'',filter:'operations',balanceMin:'',balanceScope:'guests',balanceQuery:'',balanceKey:'',useKinds:[],updating:false,receiptStates:{},view:'overview',viewRev:0,nextResultView:null,listView:'inhouse',token:0,refs:[],sentCode:'',codeSending:'',focusedCode:'',approvalChoice:'',history:[],resultSig:null,evidenceKey:'',evidenceLevel:'',evidencePending:null,pollId:0};
const el=id=>D.getElementById(id),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hid=()=>typeof HOTEL_ID!=='undefined'?String(HOTEL_ID||''):'';
const db=()=>{try{return W.firebase?.database?.();}catch(_){return null;}};
const profileReady=()=>typeof currentProfile!=='undefined'&&!!currentProfile;
const permitted=()=>profileReady()&&['owner','manager','supervisor'].includes(currentProfile.role);
const name=()=>el('hotelName')?.textContent?.trim()||S.hotel;
const stamp=t=>t?new Date(t).toLocaleString('en-GB',{timeZone:'Asia/Dubai',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}):'—';
const resultKey=r=>[r?.tag||'',r?.state||'',r?.updatedAt||r?.finishedAt||0].join('|');
const terminal=r=>!!r&&['done','partial','failed','cancelled'].includes(r.state);
const busy=()=>S.starting||!!S.active&&!terminal(S.result)&&Date.now()-Number(S.active.at||0)<2*3600000;
const ref=p=>db()?.ref('hotels/'+S.hotel+'/'+p);
const context=()=>({hotel:S.hotel,url:S.settings?.url||'',property:S.settings?.property||''});
const error=m=>{S.error=String(m||'');paint();};
function detach(){S.pollId++;clearTimeout(updateTimer);for(const r of S.refs)r.off();S.refs=[];}
function listen(path,fn){const r=ref(path);if(!r)return;r.on('value',s=>{fn(s.val());},()=>error('Cannot read this hotel’s private scan state. Check the database connection.'));S.refs.push(r);}
function shell(){
 const root=el('operaScanRoot');if(!root)return;
 root.innerHTML=`<header class="osc-hero"><div class="osc-mark" aria-hidden="true">◉</div><div><p class="osc-eyebrow">OPERA CLOUD · READ & CHECK</p><h1>Opera workspace</h1><p>Read Opera, review balances and use the lists you choose.</p></div><span class="osc-pill" id="oscState">Ready</span></header>
 <div class="osc-main"><section class="osc-card"><div class="osc-heading"><div><h2 id="oscHotel">${esc(name())}</h2><p>Runs in the cloud. You can close this screen and return.</p></div></div>
 <details id="oscSettings"><summary>Hotel connection & scan settings</summary><div class="osc-form"><label>Opera Cloud link<input id="oscUrl" type="url" placeholder="https://…oraclecloud.com/…/OperaCloud" autocomplete="off"></label><label>Opera property code<input id="oscProperty" maxlength="8" placeholder="Code shown in Opera’s top bar" autocomplete="off"></label>

 <fieldset><legend>Collect audit reports</legend>${[['journal','Journal by Transaction Code'],['reservations','Reservation Detail'],['changes','Activity logs · New + Update Reservation'],['tax','Tourism Dirham tax journal']].map(([k,n])=>`<label class="osc-check"><input type="checkbox" data-osc-report="${k}" checked>${n}</label>`).join('')}</fieldset>
 <div class="osc-row"><label>Report dates from<input type="date" id="oscFrom"></label><label>Through<input type="date" id="oscTo"></label></div><p class="osc-note">Leave both dates empty to use Opera’s business month to date. Dates never advance using the phone clock.</p>
 <label>Journal transaction codes<input id="oscJournalCodes" autocomplete="off" placeholder="1010, 1061, 1062, 2090, 7510"></label><p class="osc-note">Package and TD codes to collect. Change these for this hotel, including its breakfast code. Leave blank only for a full journal; large full journals may exceed the download limit.</p>
 <label class="osc-check"><input type="checkbox" id="oscBills">Read bills for current departures (optional; takes longer)</label><label>Bills per scan<input id="oscBillLimit" type="number" min="1" max="100" value="20"></label><p class="osc-note">If Opera requests a cashier PIN, the runner uses OPERA_CASHIER_PIN from GitHub Secrets. Do not paste your PIN in HotelOps or chat.</p><label class="osc-check"><input type="checkbox" id="oscSync" checked>Automatically use my chosen lists after complete scans</label><p class="osc-note">Leave this off to review the results and choose which lists to use. Uses your existing reader settings and Undo. Checkout and extension in Opera are never performed by a scan. Partial lists never replace the board.</p>
 <div class="osc-row"><button class="btn" type="button" data-osc-action="save">Save connection</button><button class="btn" type="button" data-osc-go="opera">Reader settings</button></div><p id="oscSettingsFeedback" class="osc-note" role="status"></p>
 <details><summary>GitHub start key</summary><label>Start key on this device<input id="oscKey" type="password" autocomplete="off" placeholder="Use the same key as your other cloud tools"></label><button class="btn" type="button" data-osc-action="key">Save key</button><p class="osc-note">Opera passwords stay in GitHub Secrets. Never paste one here.</p></details></div></details>
 <fieldset id="oscCollectLists"><legend>Choose what to read from Opera</legend>${C.KINDS.map(k=>`<label class="osc-check"><input type="checkbox" data-osc-scope="${k}" checked>${C.LABELS[k]}</label>`).join('')}</fieldset>
 <div class="osc-row"><label>What to scan<select id="oscScanPart"><option value="full">Full scan · selected lists and reports</option><option value="lists">Selected guest lists only</option><option value="balances">High balances · In house + Departures</option><option value="audit">Package Audit reports only</option><option value="journal">Journal only · finjrnlbytrans</option><option value="reservations">Reservation Detail only · res_detail</option><option value="changes">Activity logs only · New + Update</option><option value="tax">TD tax journal only · finjrnlbytax</option></select></label><label>Sign-in method<select id="oscAuthMethod"><option value="code">Six-digit authenticator code</option><option value="push">Approve on my phone</option></select></label></div><div class="osc-start"><button class="btn gold osc-big" type="button" id="oscStart" data-osc-action="start">Run Opera scan</button><button class="btn" type="button" id="oscBalanceStart" data-osc-action="balance-scan">Quick balance scan</button><button class="btn" type="button" id="oscStop" data-osc-action="stop" hidden>Stop scan</button><a id="oscRunLink" class="btn" target="_blank" rel="noopener" hidden>Open cloud run ↗</a></div><p id="oscPlanNote" class="osc-note" role="status"></p><p class="osc-note">Reads Opera and downloads supported reports. Financial changes still go through Review & apply.</p></section>
 <section class="osc-card osc-progress"><ol class="osc-steps" aria-label="Scan progress">${[['starting','Connect'],['signin','Sign in'],['departures','Daily lists'],['reports','Reports'],['finished','Results']].map(([k,n])=>`<li data-osc-step="${k}"><span></span>${n}</li>`).join('')}</ol><p id="oscProgress" role="status" aria-live="polite">Choose the hotel connection once, then start a scan.</p><p id="oscError" role="alert" hidden></p>
 <div id="oscCodeBox" class="osc-code" hidden><h3>Authentication code needed</h3><p id="oscCodeNote">Enter the current code from your authenticator.</p><div class="osc-row"><input id="oscCode" inputmode="numeric" maxlength="12" autocomplete="one-time-code" aria-label="Six-digit authentication code" placeholder="6-digit code"><button class="btn gold" type="button" id="oscCodeSend" data-osc-action="code">Send code</button></div></div>
 <div id="oscApprovalBox" class="osc-code" hidden><h3>Approve sign-in on your phone</h3><p>Open Microsoft Authenticator. If it asks for a matching number, use the number shown here.</p><strong id="oscApprovalNumber" style="display:block;font-size:40px;margin:12px 0"></strong><p id="oscApprovalNote"></p><button type="button" class="btn" id="oscUseCode" data-osc-action="use-code">Use a six-digit code instead</button></div><div id="oscImportNote" class="osc-note"></div></section>
 <section class="osc-card" id="oscResults" hidden><div class="osc-heading"><div><h2>Scan results</h2><p id="oscResultDate"></p></div></div><div id="oscCoverage" class="osc-coverage"></div><section class="osc-use" aria-labelledby="oscUseTitle"><h3 id="oscUseTitle">Choose what to use in HotelOps</h3><p class="osc-note">Scanning keeps the results here. Select the lists you want to send to the linked tools. High balances can use the scan without changing any lists.</p><div id="oscUseChoices" class="osc-use-choices"></div><div class="osc-row"><button class="btn gold" type="button" id="oscUpdate" data-osc-action="update">Use selected lists</button><button class="btn" type="button" data-osc-go="opera">Reader review & settings</button></div><p id="oscUseFeedback" class="osc-note" role="status"></p><p id="oscUseNote" class="osc-note" role="status"></p></section>
 <section class="osc-balances" aria-labelledby="oscBalanceTitle"><div class="osc-heading"><div><h3 id="oscBalanceTitle">High balances</h3><p>In-house guests and departures · largest balance first</p></div><button class="btn gold" type="button" id="oscExportBalances" data-osc-action="balance-export" disabled>Export Excel</button></div><p id="oscBalanceExportNote" class="osc-note" role="status"></p><div class="osc-row"><label for="oscBalanceMin">Minimum balance · AED<input id="oscBalanceMin" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Enter your minimum"></label><label for="oscBalanceScope">Show<select id="oscBalanceScope"><option value="guests">Guest balances</option><option value="departures">Departures today</option><option value="inhouse">In-house guests</option><option value="pm">PM / holding accounts</option></select></label><button class="btn gold" type="button" data-osc-action="balances">Show balances</button></div><div class="osc-row"><label for="oscBalanceSearch">Find a booking<input id="oscBalanceSearch" type="search" placeholder="Room, confirmation or guest"></label></div><p id="oscBalanceError" role="alert" hidden></p><div id="oscBalanceContent"></div></section>
 <div id="oscReports"></div><div class="osc-heading"><h3>What needs attention</h3><span id="oscFindCount" class="osc-pill"></span></div><div class="osc-row"><label class="osc-search">Search<input id="oscSearch" type="search" placeholder="Confirmation, room or guest"></label><label>Show<select id="oscFilter"><option value="operations">Operational checks</option><option value="all">All findings</option><option value="balance">Open balances</option><option value="extension">Changed departures</option><option value="check">Bookings to check</option><option value="email">Email not visible</option><option value="nationality">Nationality not visible</option></select></label></div><div id="oscFindings" class="osc-findings"></div><details class="osc-records"><summary>View scanned reservations</summary><div id="oscRecords"></div></details></section>
 <section class="osc-card"><details><summary><b>Connected tools & coverage</b></summary><div class="osc-links">${[['departures','Departures','Current departures, balances and verified stay changes.'],['arrivals','Arrivals','Today’s arrival list.'],['purpose','Purpose of Stay','Confirmed business date and visible guest details.'],['package-audit','Package Audit','Collected journal, reservations and changes logs use the existing audit rules.'],['dtcm','Tourism Dirham','Collect Opera TD evidence and compare it with the DTCM source.'],['td-audit','TD 30-day audit','Use the tax journal with DTCM dates to check the night cap.'],['immig','Immigration Check','Visible details help triage; external document evidence is still required.']].map(([k,n,t])=>`<button type="button" data-osc-go="${k}"><b>${n} ↗</b><small>${t}</small></button>`).join('')}</div><p class="osc-note">Uses your saved Opera reader column and screen mappings. Newly encountered report labels are saved per property for review. A missing email on a list does not prove the profile is empty. Enrollment still needs guest agreement. Monthly totals are verified from financial reports, not room balances.</p></details></section>
 <section class="osc-card"><div class="osc-heading"><h2>Recent scans</h2><button class="btn" type="button" data-osc-action="history">Refresh history</button></div><div id="oscHistory"></div><p class="osc-note">Each completed scan prunes evidence older than 7 days and keeps at most 10 scans. Download reports you need to retain.</p></section></div>`;
 buildWorkspace(root);
 el('oscCode').oninput=e=>{e.target.value=e.target.value.replace(/\D/g,'').slice(0,6);if(e.target.value.length===6&&S.want?.state==='waiting'&&S.want?.tag===S.active?.tag)sendCode().catch(e=>error(e.message));};el('oscCode').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();sendCode().catch(e=>error(e.message));}};
 el('oscBalanceScope').onchange=()=>{S.balanceScope=el('oscBalanceScope').value;saveBalancePreferences();paintBalances();};el('oscBalanceSearch').oninput=e=>{S.balanceQuery=e.target.value;paintBalances();};el('oscBalanceMin').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();applyBalances();}};
 el('oscScanPart').onchange=()=>paintScanPlan();
 el('oscSearch').oninput=e=>{S.query=e.target.value;paintFindings();};el('oscFilter').onchange=e=>{S.filter=e.target.value;paintFindings();};
}
const VIEWS=[['overview','Overview','M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],['balances','Balances','M3 20h18M6 16v-4M12 16V8M18 16V4'],['lists','Guest lists','M8 6h13M8 12h13M8 18h13M3 6h1M3 12h1M3 18h1'],['reports','Reports','M5 3h10l4 4v14H5zM14 3v5h5M9 12h6M9 16h6'],['history','Run history','M3 12a9 9 0 1 0 3-7M3 3v6h6M12 7v5l3 2'],['settings','Settings','M4 6h16M4 12h16M4 18h16M8 3v6M16 9v6M10 15v6']];
function icon(path){return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';}
function buildWorkspace(root){
 const stopButton=el('oscStop'),runLink=el('oscRunLink'),main=root.querySelector('.osc-main'),cards=[...main.children],setup=cards[0],progress=cards[1],result=el('oscResults'),connected=cards[3],historyCard=cards[4],settings=el('oscSettings'),use=result.querySelector('.osc-use'),balances=result.querySelector('.osc-balances'),reports=el('oscReports'),records=result.querySelector('.osc-records'),findHeading=el('oscFindCount').closest('.osc-heading'),findControls=findHeading.nextElementSibling,findings=el('oscFindings');
 const nav=D.createElement('nav');nav.className='osc-tabs';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Opera workspace');nav.innerHTML=VIEWS.map(([key,label,path])=>'<button type="button" role="tab" id="oscTab-'+key+'" aria-controls="oscView-'+key+'" data-osc-tab="'+key+'">'+icon(path)+'<span>'+label+'</span><small id="oscTabCount-'+key+'" hidden></small></button>').join('');
 const panels={};for(const [key]of VIEWS){const p=D.createElement('section');p.id='oscView-'+key;p.dataset.oscView=key;p.className='osc-tab-panel';p.setAttribute('role','tabpanel');p.setAttribute('aria-labelledby','oscTab-'+key);panels[key]=p;}
 const wrap=(title,children,needs=true)=>{const box=D.createElement('section');box.className='osc-card';if(needs)box.dataset.oscNeedsResult='';if(title){const h=D.createElement('h2');h.textContent=title;box.append(h);}box.append(...children);return box;};
 const empty=key=>{const n=D.createElement('section');n.className='osc-card osc-empty';n.dataset.oscEmpty=key;n.innerHTML='<div>'+icon(VIEWS.find(v=>v[0]===key)[2])+'</div><h2>Start with an Opera scan</h2><p>Your '+({balances:'balances and Excel export',lists:'guest lists',reports:'downloaded reports'}[key])+' will appear here.</p><button type="button" class="btn gold" data-osc-tab="overview">Go to scan</button>';return n;};
 el('oscHotel').textContent='Start a scan';settings.open=true;panels.settings.append(wrap('Connection & scan settings',[settings],false),connected);
 balances.dataset.oscNeedsResult='';balances.classList.add('osc-card');panels.balances.append(empty('balances'),balances);
 const listNavigation=D.createElement('div');listNavigation.className='osc-list-tabs';listNavigation.setAttribute('aria-label','Scanned guest list');listNavigation.innerHTML=C.KINDS.map(k=>'<button class="btn" type="button" data-osc-list="'+k+'">'+C.LABELS[k]+'</button>').join('');records.insertBefore(listNavigation,records.querySelector('#oscRecords'));panels.lists.append(empty('lists'),wrap('',[use,records]));
 panels.reports.append(empty('reports'),wrap('Reports & bill evidence',[reports]));panels.history.append(historyCard);
 const checks=wrap('What needs attention',[findHeading,findControls,findings]);findHeading.querySelector('h3').remove();panels.overview.append(setup,result,checks);
 const links=D.createElement('div');links.className='osc-result-links';links.innerHTML=[['balances','Review high balances','Choose a minimum and export Excel'],['lists','Use guest lists','Select the lists to send to HotelOps'],['reports','Open reports','Download files or send them to your audit']].map(([key,label,note])=>'<button type="button" data-osc-tab="'+key+'">'+icon(VIEWS.find(v=>v[0]===key)[2])+'<span><b>'+label+'</b><small>'+note+'</small></span><span aria-hidden="true">→</span></button>').join('');result.append(links);
 progress.id='oscLiveProgress';const actions=D.createElement('div');actions.className='osc-row osc-progress-actions';actions.append(stopButton,runLink);progress.append(actions);
 const bar=D.createElement('div');bar.className='osc-context';bar.innerHTML='<span id="oscContext"></span><button class="btn" type="button" data-osc-tab="settings">Settings</button>';
 main.replaceChildren(...VIEWS.map(([key])=>panels[key]));root.insertBefore(bar,main);root.insertBefore(progress,main);root.insertBefore(nav,main);
}
function setView(view,{user=false,scroll=false,focus=false}={}){
 if(!VIEWS.some(v=>v[0]===view))return;S.view=view;if(user){S.viewRev++;smallSet('ho_opera_scan_view_v1_'+S.hotel,view);}
 for(const button of D.querySelectorAll('#operaScanRoot .osc-tabs [role=tab]')){const selected=button.dataset.oscTab===view;button.setAttribute('aria-selected',String(selected));button.tabIndex=selected?0:-1;if(selected&&focus)button.focus({preventScroll:true});}
 D.querySelectorAll('[data-osc-view]').forEach(panel=>panel.hidden=panel.dataset.oscView!==view);
 if(view==='settings')el('oscSettings').open=true;if(view==='lists'){D.querySelector('.osc-records').open=true;paintListView();}
 if(scroll)D.querySelector('#operaScanRoot .osc-tabs')?.scrollIntoView({block:'start'});
}
function paintListView(){const blocks=[...D.querySelectorAll('#oscRecords [data-osc-record-list]')];if(!blocks.some(n=>n.dataset.oscRecordList===S.listView)&&blocks.length)S.listView=blocks[0].dataset.oscRecordList;blocks.forEach(n=>n.hidden=n.dataset.oscRecordList!==S.listView);D.querySelectorAll('[data-osc-list]').forEach(b=>{b.disabled=!blocks.some(n=>n.dataset.oscRecordList===b.dataset.oscList);b.setAttribute('aria-pressed',String(b.dataset.oscList===S.listView));});}
function paintWorkspace(){
 if(!el('oscView-overview'))return;const r=S.result,ready=terminal(r)&&S.evidenceLevel==='full';
 D.querySelectorAll('[data-osc-needs-result]').forEach(n=>n.hidden=!ready);D.querySelectorAll('[data-osc-empty]').forEach(n=>n.hidden=ready);
 const matches=r?.hotel===S.hotel&&r.target?.property===S.settings?.property,day=matches?r.businessDate||r.screens?.find(s=>s.state==='complete')?.snapshot.businessDate:'';
 el('oscContext').textContent=[name(),S.settings?.property?'Opera '+S.settings.property:'Set the hotel connection',day?'Business date '+day:'',matches&&r.finishedAt?'Read '+stamp(r.finishedAt)+' Dubai':''].filter(Boolean).join(' · ');
 for(const [key,value]of [['lists',r?.screens?.filter(s=>s.state==='complete').length],['reports',r?.reports?.filter(s=>s.state==='collected').length],['history',S.history.length]]){const n=el('oscTabCount-'+key);n.hidden=!value;n.textContent=value||'';}
 if(ready&&S.nextResultView?.tag===r.tag){const next=S.nextResultView;S.nextResultView=null;if(next.revision===S.viewRev)setView(next.view);}
 D.querySelectorAll('[data-osc-scan]').forEach(b=>b.disabled=busy()||!permitted());setView(S.view);
}
function canExportBalances(){if(!profileReady())return false;try{return W.hoRoleRules?.can?W.hoRoleRules.can('canExport')===true:permitted();}catch(_){return false;}}
function exportBalances(){
 if(!canExportBalances())throw Error('Your role does not allow file exports.');if(S.evidenceLevel!=='full')throw Error('Load a completed scan before exporting.');
 if(!applyBalances())return;const workbook=C.balanceWorkbook(S.result,context(),{minimum:S.balanceMin,scope:S.balanceScope,query:S.balanceQuery});
 if(typeof W.downloadStyledWorkbook!=='function')throw Error('Refresh HotelOps to load the Excel exporter.');W.downloadStyledWorkbook(workbook.filename,workbook.sheets,workbook.styles);el('oscBalanceExportNote').textContent='Excel downloaded · '+workbook.review.rows.length+' booking(s) · your current minimum, view and search.';
}
function paintScanPlan(){const mode=el('oscScanPart').value,plan=C.scanPlan(mode,S.settings||{}),labels={full:'Run Opera scan',lists:'Scan selected guest lists',balances:'Scan high balances',audit:'Scan Package Audit reports',journal:'Scan Journal',reservations:'Scan Reservation Detail',changes:'Scan activity logs',tax:'Scan TD tax report'};el('oscCollectLists').hidden=!['full','lists'].includes(mode);el('oscBalanceStart').hidden=!['full','lists'].includes(mode);el('oscStart').textContent=busy()?'Scan running…':labels[mode];el('oscPlanNote').textContent=plan.scopes.length?mode==='balances'?'Reads In house and Departures only. Skips reports and bill navigation.':mode==='lists'?'Reads only the guest lists selected above. No reports.':'Reads the lists above and the reports selected in Settings.':'Reports only · verifies the hotel and Opera business date without scanning guest lists. Uses the report dates and Journal codes saved in Settings.';}
function fillSettings(){const c=S.settings||{};el('oscUrl').value=c.url||'';el('oscProperty').value=c.property||'';el('oscAuthMethod').value=c.authMethod==='push'?'push':'code';el('oscFrom').value=c.period?.from||'';el('oscTo').value=c.period?.to||'';el('oscSync').checked=c.useSelectionV===1&&c.sync===true;el('oscBills').checked=!!c.bills;el('oscBillLimit').value=c.billLimit||20;el('oscJournalCodes').value=(c.journalCodes||['1010','1061','1062','2090','7510']).join(', ');
 D.querySelectorAll('[data-osc-scope]').forEach(e=>e.checked=(c.scopes||C.KINDS).includes(e.dataset.oscScope));D.querySelectorAll('[data-osc-report]').forEach(e=>e.checked=(c.reports||['journal','reservations','changes','tax']).includes(e.dataset.oscReport));
 S.useKinds=(c.useKinds||[]).filter(k=>C.KINDS.includes(k));loadBalancePreferences();
 if(!c.url||!c.property){el('oscSettings').open=true;setView('settings');}
}
function readSettings(mode='full'){const link=A.validateOperaUrl(el('oscUrl').value);if(!link.ok){setView('settings');throw Error(link.reason);}const property=el('oscProperty').value.trim().toUpperCase();if(!C.property(property)){setView('settings');throw Error('Enter the property code shown in Opera (3–8 letters or numbers).');}
 const c={url:link.url,property,name:name(),authMethod:el('oscAuthMethod').value==='push'?'push':'code',scopes:[...D.querySelectorAll('[data-osc-scope]:checked')].map(e=>e.dataset.oscScope),reports:[...D.querySelectorAll('[data-osc-report]:checked')].map(e=>e.dataset.oscReport),sync:el('oscSync').checked,useSelectionV:1,useKinds:[...S.useKinds],bills:el('oscBills').checked,billLimit:Number(el('oscBillLimit').value),period:{from:el('oscFrom').value,to:el('oscTo').value},journalCodes:el('oscJournalCodes').value.trim()?el('oscJournalCodes').value.split(/[,;\s]+/).filter(Boolean):[]};
 if(c.sync&&!c.useKinds.length)c.useKinds=[...c.scopes];
 const plan=C.scanPlan(mode,c),issue=C.jobIssue({v:1,tag:'oscsynthetic000',hotel:S.hotel,target:c,...plan,authMethod:c.authMethod,period:c.period,billLimit:c.billLimit,journalCodes:c.journalCodes,at:Date.now()});if(issue){if(!/daily list|Departures/i.test(issue))setView('settings');throw Error(issue);}return c;}
async function save(){if(busy()||!permitted())throw Error('Finish the current scan before changing its connection.');const c=readSettings(),hotel=S.hotel;if(S.updating)throw Error('Wait for the selected lists to finish sending.');await ref('operaScanSettings').set(c);if(hotel!==S.hotel)return;S.settings=c;el('oscSettingsFeedback').textContent='Connection saved.';error('');}
async function api(path,options={}){const key=smallGet(KEY)||'';if(!key){el('oscSettings').open=true;setView('settings');throw Error('Save your GitHub start key in Connection settings first.');}const r=await fetch(API+path,{...options,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+key,'X-GitHub-Api-Version':'2022-11-28',...(options.headers||{})}});if(!r.ok)throw Error(r.status===401||r.status===403?'The GitHub start key needs access to Depature-Tool with Actions read and write.':'GitHub could not process this request ('+r.status+').');return r.status===204?null:r.json();}
async function bind(){
 const hotel=hid();if(!profileReady()||!hotel||!db()||hotel===S.hotel)return;
 detach();S.token++;S.hotel=hotel;S.settings=null;S.active=null;S.result=null;S.want=null;S.run=null;S.starting=false;S.error='';S.imported='';S.codeSending='';S.focusedCode='';S.sentCode='';S.evidencePending=null;S.resultSig=null;S.evidenceKey='';S.evidenceLevel='';S.history=[];S.balanceMin='';S.balanceScope='guests';S.balanceQuery='';S.balanceKey='';S.useKinds=[];S.updating=false;S.receiptStates={};S.view=smallGet('ho_opera_scan_view_v1_'+hotel)||'overview';if(!VIEWS.some(v=>v[0]===S.view))S.view='overview';S.viewRev=0;S.nextResultView=null;S.listView='inhouse';shell();setView(S.view);const tok=S.token;
 try{
  const prefs=(await ref('operaScanSettings').once('value')).val();if(tok!==S.token)return;
  const url=W.hoOpera?.operaUrl?.()||'',property=W.hoOpera?.prop?.()||'';
  S.settings=prefs||{url,property,scopes:C.KINDS,reports:['journal','reservations','changes','tax'],sync:false,useSelectionV:1,useKinds:[],period:{from:'',to:''}};if(S.settings.useSelectionV!==1)S.settings={...S.settings,sync:false,useSelectionV:1,useKinds:[]};fillSettings();
  listen('operaScanActive',v=>{if(tok!==S.token)return;if(v?.tag&&v.tag!==S.active?.tag){S.active=v;follow(v.tag);}else S.active=v;paint();});
  listen('operaCloudWant',v=>{if(tok!==S.token)return;const old=S.want?.tag+'|'+S.want?.at,next=v?.tag+'|'+v?.at;if(old!==next)el('oscCode').value='';S.want=v;paint();});
  await history();paint();
 }catch(e){error(e.message);}
}
let resultRefs=[];
const scanVisible=()=>!!D.getElementById('panel-opera-scan')?.getClientRects().length;
function shouldSync(tag){return S.settings?.sync===true&&S.settings?.useSelectionV===1&&S.useKinds.some(kind=>!S.receiptStates[tag]?.[kind]);}

function follow(tag){
 for(const r of resultRefs){r.off();S.refs=S.refs.filter(x=>x!==r);}resultRefs=[];
 S.result=null;S.resultSig=null;S.evidenceKey='';S.evidenceLevel='';S.run=null;
 const tok=S.token,hotel=S.hotel,values={},base={v:1,tag,hotel,target:S.active.target,at:S.active.at};let scheduled=false,historyKey='';
 // Subscribe only to compact fields. Report blobs and reservation arrays are loaded on demand.
 const changed=()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;if(tok!==S.token||S.active?.tag!==tag)return;
  const meta={...base,...values},key=resultKey(meta);
  if(!terminal(meta)||S.evidenceKey!==key)S.result=meta;
  paint();
  if(terminal(meta)){
   if(historyKey!==key){historyKey=key;history().catch(e=>error(e.message));}
   if(scanVisible()||shouldSync(tag))loadEvidence(scanVisible()?'full':'daily').catch(e=>error(e.message));
  }
 });};
 for(const field of ['state','stage','note','error','finishedAt','updatedAt','requestedReports','businessDate']){
  const r=ref('operaScanRuns/'+tag+'/result/'+field);r.on('value',snap=>{if(tok!==S.token||S.active?.tag!==tag)return;const v=snap.val();if(v!==null&&v!==undefined)values[field]=v;else delete values[field];changed();},()=>error('Cannot read the current scan status. Check the database connection.'));resultRefs.push(r);S.refs.push(r);
 }
 pollRun(tag,tok).catch(e=>{if(tok===S.token)error(e.message);});
}
async function loadEvidence(level='full'){
 const current=S.result;if(!terminal(current)||current.tag!==S.active?.tag)return;
 const key=resultKey(current),tok=S.token,hotel=S.hotel;
 if(S.evidenceKey===key&&(S.evidenceLevel==='full'||S.evidenceLevel===level))return;
 if(S.evidencePending){await S.evidencePending.promise;if(tok!==S.token)return;return loadEvidence(level);}
 const promise=(async()=>{
  const path='operaScanRuns/'+current.tag+'/result';let result;
  if(level==='full')result=(await ref(path).once('value')).val();
  else{
   const fields=['tag','hotel','target','at','state','finishedAt','updatedAt','scopes','screens','bills'];
   const values=await Promise.all(fields.map(field=>ref(path+'/'+field).once('value').then(s=>s.val())));result=Object.fromEntries(fields.map((field,i)=>[field,values[i]]));
  }
  if(tok!==S.token||hotel!==S.hotel||S.active?.tag!==current.tag)return;
  if(!result||result.tag!==current.tag||result.hotel!==hotel||!terminal(result))throw Error('The saved scan evidence is not ready. Refresh its status before using it.');
  S.result=result;S.evidenceKey=resultKey(result);S.evidenceLevel=level;S.resultSig=null;paint();
  await refreshReceipts(result);if(S.settings?.sync&&result.target?.property===S.settings.property)await update(true);
 })();
 S.evidencePending={key,promise};
 try{return await promise;}finally{if(S.evidencePending?.promise===promise)S.evidencePending=null;}
}
async function start(mode){
 if(S.starting||busy())return;if(S.updating)throw Error('Wait for the selected lists to finish sending.');if(!permitted())throw Error('Sign in with a role that can import Opera data.');if(!db())throw Error('Connect to the database before starting.');
 mode=mode||el('oscScanPart').value;el('oscScanPart').value=mode;const c=readSettings(mode),plan=C.scanPlan(mode,c),hotel=S.hotel,tok=S.token,previousTag=S.active?.tag,previousFinished=terminal(S.result);S.starting=true;S.error='';S.imported='';S.result=null;paint();let reserved=false,dispatched=false,tag='';
 try{
  const runs=await Promise.all(['opera-cloud.yml','opera-scan.yml'].map(w=>api('workflows/'+w+'/runs?per_page=10')));if(tok!==S.token)return;
  if(runs.some(x=>x.workflow_runs?.some(r=>['queued','in_progress','waiting','requested','pending'].includes(r.status))))throw Error('An Opera cloud run is already active. Let it finish or stop it before starting a scan.');
  tag='osc'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);const at=Date.now(),active={tag,at,target:{url:c.url,property:c.property,name:c.name}};
  const activeRef=ref('operaScanActive'),held=await activeRef.transaction(old=>old&&C.active(old)&&!(old.tag===previousTag&&previousFinished)?undefined:active);if(tok!==S.token)return;
  if(!held.committed)throw Error('Another scan has just started. Refresh its progress before starting another.');reserved=true;
  S.settings=c;S.useKinds=[...c.useKinds];S.active=active;S.nextResultView={tag,view:plan.view,revision:S.viewRev};await ref('operaScanSettings').set(c);if(tok!==S.token)return;
  const job={v:1,tag,hotel,at,target:active.target,scopes:plan.scopes,reportOnly:!plan.scopes.length,reports:plan.reports,authMethod:c.authMethod,period:c.period,bills:plan.bills,billLimit:c.billLimit,journalCodes:c.journalCodes};
  await ref('operaScanRuns/'+tag+'/request').set(job);if(tok!==S.token)return;
  await api('workflows/opera-scan.yml/dispatches',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ref:'main',inputs:{hotel,tag}})});dispatched=true;
  if(tok!==S.token)return;S.error='';el('oscSettings').open=false;
 }catch(e){if(tok===S.token)error(e.message);}
 finally{if(tok===S.token){S.starting=false;if(reserved&&!dispatched){S.result={tag,hotel,state:'failed',at:Date.now(),finishedAt:Date.now(),target:S.active.target,error:S.error||'The scan did not start.'};await ref('operaScanRuns/'+tag+'/result').set(S.result).catch(()=>{});await ref('operaScanRuns/'+tag+'/request').remove().catch(()=>{});}paint();}}
}
async function pollRun(tag,tok){const pollId=++S.pollId;for(let i=0;i<180&&tok===S.token&&pollId===S.pollId&&S.active?.tag===tag;i++){
 if(terminal(S.result))return;
 try{const j=await api('workflows/opera-scan.yml/runs?event=workflow_dispatch&per_page=20');if(tok!==S.token||pollId!==S.pollId)return;
  const run=j.workflow_runs?.find(r=>String(r.display_title||'').includes(tag));if(run){S.run=run;paint();if(run.status==='completed'&&!terminal(S.result)){await new Promise(r=>setTimeout(r,1500));if(tok!==S.token||pollId!==S.pollId||terminal(S.result))return;S.result={...(S.result||{}),tag,hotel:S.hotel,target:S.active.target,state:run.conclusion==='cancelled'?'cancelled':'failed',finishedAt:Date.now(),error:'The cloud run '+(run.conclusion||'finished')+' without a complete private result. Open the run for its startup error. No update is inferred.'};paint();return;}}
 }catch(e){if(tok===S.token){error(e.message);return;}}
 await new Promise(r=>setTimeout(r,10000));
 }if(tok===S.token&&pollId===S.pollId&&!terminal(S.result))error('Live status has paused. Open the cloud run before starting another.');}
async function stop(){if(!busy()||!permitted())return;const tok=S.token,runId=S.run?.id;await ref('operaScanCancel/'+S.active.tag).set({at:Date.now()});if(tok!==S.token)return;if(runId&&/^\d+$/.test(String(runId)))await api('runs/'+runId+'/cancel',{method:'POST'});if(tok===S.token)error('Stop requested. Wait for the cloud run to finish.');}
async function useCode(){const w=S.want;if(!w||w.state!=='approval'||w.tag!==S.active?.tag||terminal(S.result)||Date.now()>Number(w.expiresAt||0))return;const id=w.tag+'|'+w.at;if(S.approvalChoice===id)return;S.approvalChoice=id;paint();try{await ref('operaCloudAuthChoice').set({tag:w.tag,at:Date.now(),method:'code'});}catch(e){S.approvalChoice='';paint();throw e;}}
async function sendCode(){
 const w=S.want;if(!w||w.state!=='waiting'||w.tag!==S.active?.tag||terminal(S.result)||Date.now()>Number(w.expiresAt||Number(w.at)+300000))throw Error('Wait for this scan to request a current code.');
 const code=el('oscCode').value.replace(/\D/g,''),challenge=w.tag+'|'+w.at,tok=S.token;
 if(S.sentCode===challenge||S.codeSending===challenge)return;if(!/^\d{6}$/.test(code))throw Error('Enter the current six-digit code.');
 S.codeSending=challenge;paint();
 try{await ref('operaCloudCode').set({tag:w.tag,code,at:Date.now()});if(tok!==S.token)return;S.sentCode=challenge;if(!S.want||S.want.state!=='waiting'||S.want.tag+'|'+S.want.at===challenge)el('oscCode').value='';}
 finally{if(tok===S.token){if(S.codeSending===challenge)S.codeSending='';paint();}}
}

function usableScreens(r,kinds){return (r.screens||[]).filter(s=>kinds.includes(s.kind)&&s.state==='complete'&&!C.coverage(s.snapshot,r.target));}
async function refreshReceipts(r){if(!r?.tag||!r.target?.property)return;const token=S.token,store=await loadReceipts(r);if(token!==S.token||S.result?.tag!==r.tag)return;S.receiptStates[r.tag]={...store.box.tags[r.tag]?.sent};paintUseChoices();}
function paintUseChoices(){
 const node=el('oscUseChoices'),r=S.result;if(!node||!terminal(r))return;
 const destinations={departures:'Departure board and balance evidence',inhouse:'In-house guests and verified stay changes',arrivals:'Arrivals and Purpose of Stay'},sent=S.receiptStates[r.tag]||{};
 const html=['inhouse','departures','arrivals'].map(kind=>{const list=r.screens?.find(s=>s.kind===kind),valid=list?.state==='complete'&&!C.coverage(list.snapshot,r.target),done=!!sent[kind];return '<label class="osc-use-choice '+(valid?'':'is-unavailable')+'"><input type="checkbox" data-osc-use="'+kind+'" '+(!valid||S.updating?'disabled':'')+'><span><b>'+esc(C.LABELS[kind])+(valid?' · '+list.snapshot.total:'')+'</b><small>'+esc(destinations[kind])+'</small><small>'+esc(done?(sent[kind]==='newer-kept'?'Newer reader data kept':'Already sent · reader review settings apply'):valid?(W.hoOpera?.pending?.()?.includes(kind)?'Waiting for reader review':'Ready to use'):list?.reason||(list?.state==='complete'?C.coverage(list.snapshot,r.target):'')||'Not read in this scan')+'</small></span></label>';}).join('');
 if(node._html!==html){node._html=html;node.innerHTML=html;}
 node.querySelectorAll('[data-osc-use]').forEach(input=>input.checked=S.useKinds.includes(input.dataset.oscUse));
 const count=usableScreens(r,S.useKinds).length,issue=count?C.importIssue({...r,screens:usableScreens(r,S.useKinds)},context()):'';
 el('oscUseFeedback').textContent=[S.error,S.imported].filter(Boolean).join(' · ');
 el('oscUseNote').textContent=S.updating?'Sending selected lists…':issue?issue:count?count+' list(s) selected. Other scan data stays available here.':'Choose In house, Departures, Arrivals or a combination.';
 el('oscUpdate').disabled=busy()||S.updating||!permitted()||!count||!!issue;el('oscStart').disabled=busy()||S.updating||!permitted();el('oscBalanceStart').disabled=busy()||S.updating||!permitted();el('oscUpdate').textContent=S.updating?'Sending…':'Use selected lists';
}
async function update(automatic=false){
 const r=S.result;if(!r||!permitted())return;
 if(!automatic)S.error='';const wanted=[...S.useKinds];if(!wanted.length){if(!automatic)throw Error('Choose which lists to use in HotelOps first.');return;}
 const chosen={...r,screens:usableScreens(r,wanted)},ctx=context(),issue=C.importIssue(chosen,ctx);if(issue){if(!automatic)throw Error(issue);return;}
 const token=S.token,hotel=S.hotel,scope=receiptScope(r),lock=scope+'|'+r.tag;
 if(useLocks.has(lock))return useLocks.get(lock);
 const apply=async()=>{
  const store=await loadReceipts(r),valid=()=>token===S.token&&hotel===hid()&&S.result?.tag===r.tag&&context().property===ctx.property&&context().url===ctx.url&&receiptScope(r)===scope&&Date.now()-r.finishedAt<=C.MAX_AGE&&r.finishedAt<=Date.now()+60000&&permitted();
  if(!valid())return;
  if(!W.hoOpera?.receive)throw Error('The Opera reader integration is not ready. Refresh the app.');
  if(W.hoOpera.prop()&&W.hoOpera.prop()!==r.target.property)throw Error('The reader is bound to a different Opera property. Choose the matching HotelOps hotel before updating.');
  if(typeof W.hoOpera.ready==='function'&&!W.hoOpera.ready()){S.imported='Waiting for HotelOps lists to finish loading. Your chosen lists will be checked again.';paint();clearTimeout(updateTimer);updateTimer=setTimeout(()=>{if(valid())update(true).catch(e=>error(e.message));},2000);return;}
  let memoryOnly=receiptVolatile.get(scope)===true;const messages=[],sent=store.box.tags[r.tag]?.sent||{},canRecord=reply=>typeof reply==='string'&&reply.trim()&&!/^(?:waiting for HotelOps|waiting for your OK|not changed|nothing readable|could not apply|read ·)/i.test(reply);
  const record=async(key,status='sent')=>{sent[key]=status;if(!await markSent(store,r,key,status))memoryOnly=true;if(valid())S.receiptStates[r.tag]={...sent};};
  try{
   for(const screen of chosen.screens){
    if(!valid())return;if(sent[screen.kind]){messages.push(C.LABELS[screen.kind]+': already sent');continue;}
    const base=r.tag+'-'+screen.kind,last=W.hoOpera.last(screen.kind),sameRun=last?.h===base||String(last?.h||'').startsWith(base+'-retry');
    if(sameRun&&last.prop===r.target.property&&canRecord(last.res)){await record(screen.kind);messages.push(C.LABELS[screen.kind]+': already read by the linked tools');continue;}
    if(last&&!sameRun&&(!last.prop||last.prop===r.target.property)&&last.at>r.finishedAt){await record(screen.kind,'newer-kept');messages.push(C.LABELS[screen.kind]+': a newer reader result was kept');continue;}
    const hash=sameRun?base+'-retry'+Date.now().toString(36):base,reply=await W.hoOpera.receive({...screen.snapshot,url:r.target.url},hash);messages.push(C.LABELS[screen.kind]+': '+String(reply||'No acknowledgement; check the linked tool before retrying.'));if(canRecord(reply))await record(screen.kind);
   }
   if(wanted.includes('departures'))for(const b of r.bills||[]){if(!valid())return;const key='bill:'+b.conf;if(sent[key]||b.state!=='read'||b.snapshot?.prop!==r.target.property||b.snapshot.rows?.length!==1||String(b.snapshot.rows[0].conf)!==String(b.conf)||!chosen.screens.some(s=>s.kind==='departures'&&s.snapshot.businessDate===b.snapshot.businessDate&&s.snapshot.rows.some(row=>String(row.conf)===String(b.conf))))continue;const base=r.tag+'-bill-'+b.conf,last=W.hoOpera.last('billing'),retry=last?.h===base||String(last?.h||'').startsWith(base+'-retry');if(!retry&&last?.prop===r.target.property&&last.at>r.finishedAt&&last.rows?.some(row=>String(row.conf)===String(b.conf))){await record(key,'newer-kept');continue;}const reply=await W.hoOpera.receive({...b.snapshot,url:r.target.url},retry?base+'-retry'+Date.now().toString(36):base);if(canRecord(reply))await record(key);else if(/^waiting for your OK/i.test(String(reply))){messages.push('Bill evidence is waiting for reader review. Remaining bills stay in this scan.');break;}}
  }finally{if(valid()){S.receiptStates[r.tag]={...sent};S.imported=messages.join(' · ')+(memoryOnly?' · Device storage is unavailable. Sent lists are remembered in this open tab; verify the linked tools after reopening.':'');paint();}}
 };
 S.updating=true;paintUseChoices();
 const promise=(async()=>{if(W.navigator?.locks?.request)return W.navigator.locks.request('hotelops-opera-use|'+lock,apply);return apply();})();useLocks.set(lock,promise);
 try{return await promise;}finally{useLocks.delete(lock);if(token===S.token){S.updating=false;paintUseChoices();}}
}

async function history(){const tok=S.token;const data=(await ref('operaScanHistory').once('value')).val()||{};if(tok!==S.token)return;S.history=Object.entries(data).sort((a,b)=>Number(b[1].at)-Number(a[1].at)).slice(0,10);paintHistory();}
function paintHistory(){if(!el('oscHistory'))return;const html=S.history.length?S.history.map(([tag,r])=>`<div class="osc-history-row"><span><b>${esc(r.target?.name||r.target?.property||'Opera scan')}</b><small>${stamp(r.at)} · ${esc(r.state)} · ${r.lists||0} lists · ${r.reports||0} reports</small></span><button class="btn" type="button" data-osc-history="${esc(tag)}"${busy()?' disabled':''}>View results</button></div>`).join(''):'<p class="osc-note">Finished scans will appear here with their date and outcome.</p>';const node=el('oscHistory');if(node._html!==html){node._html=html;node.innerHTML=html;}}
function paintFindings(){
 const all=C.findings(S.result?.screens,typeof depRooms!=='undefined'?depRooms:[]),q=S.query.toLowerCase(),filtered=all.filter(r=>(S.filter==='all'||S.filter==='operations'&&['balance','extension','check'].includes(r.type)||S.filter===r.type)&&(!q||[r.conf,r.room,r.name,r.why].join(' ').toLowerCase().includes(q)));
 if(!el('oscFindings'))return;const groups=new Map();for(const f of filtered){const k=f.conf||f.room+'|'+f.name;if(!groups.has(k))groups.set(k,{...f,items:[]});groups.get(k).items.push(f);}
 const rows=[...groups.values()];el('oscFindCount').textContent=rows.length+' bookings';
 el('oscFindings').innerHTML=rows.length?rows.slice(0,100).map(r=>`<article class="osc-finding"><div><b>Room ${esc(r.room||'—')} · ${esc(r.name)}</b><small>Confirmation ${esc(r.conf||'not visible')}</small><ul>${r.items.map(f=>`<li>${esc(f.why)}</li>`).join('')}</ul></div><div class="osc-row">${r.conf?`<button class="btn" type="button" data-osc-copy="${esc(r.conf)}">Copy confirmation</button>`:''}${[...new Set(r.items.map(f=>f.go))].map(go=>`<button class="btn" type="button" data-osc-go="${go}">Review ${esc({departures:'departure',purpose:'guest details',immig:'guest checks'}[go]||'booking')} ↗</button>`).join('')}</div></article>`).join('')+(rows.length>100?'<p>Search to narrow the remaining bookings.</p>':''):'<p class="osc-note">No operational corrections identified in this view. You can select All findings for guest details that were not visible. Unread screens appear in the coverage cards.</p>';
}
const balanceMoney=c=>c===null?'Not available':new Intl.NumberFormat('en-AE',{style:'currency',currency:'AED'}).format(c/100);
function loadBalancePreferences(){const key='ho_opera_balance_v1_'+S.hotel+'|'+S.settings?.property;if(S.balanceKey===key)return;S.balanceKey=key;S.balanceMin='';S.balanceScope='guests';S.balanceQuery='';try{const saved=JSON.parse(smallGet(key)||'null');if(saved&&C.balanceCents(saved.minimum)!==null&&C.balanceCents(saved.minimum)>=0)S.balanceMin=String(saved.minimum);if(['guests','departures','inhouse','pm'].includes(saved?.scope))S.balanceScope=saved.scope;}catch(_){}el('oscBalanceMin').value=S.balanceMin;el('oscBalanceScope').value=S.balanceScope;el('oscBalanceSearch').value='';}
function saveBalancePreferences(){try{smallSet(S.balanceKey,JSON.stringify({minimum:S.balanceMin,scope:S.balanceScope}));}catch(_){} }
function applyBalances(){const input=el('oscBalanceMin'),value=input.value.trim(),bad=input.validity.badInput||value!==''&&(C.balanceCents(value)===null||C.balanceCents(value)<0);el('oscBalanceError').hidden=!bad;el('oscBalanceError').textContent=bad?'Enter a minimum of zero or more, with up to two decimal places.':'';if(bad)return false;S.balanceMin=value;saveBalancePreferences();el('oscBalanceExportNote').textContent='';paintBalances();return true;}
function paintBalances(){
 const node=el('oscBalanceContent');if(!node||!S.result)return;
 S.balancePaintAt=Date.now();const result=S.result,review=C.balanceReview(result,context(),{minimum:S.balanceMin,scope:S.balanceScope,query:S.balanceQuery});
 const exportButton=el('oscExportBalances');if(exportButton){exportButton.disabled=!!review.issue||!canExportBalances();exportButton.title=review.issue||(!canExportBalances()?'File export is disabled for your role.':'Export the displayed balances, totals and checks.');}const badge=el('oscTabCount-balances');if(badge){badge.hidden=!!review.issue;badge.textContent=review.issue?'':review.rows.length;}
 let html;
 if(review.issue)html='<p class="osc-balance-warning">'+esc(review.issue)+'</p>';
 else{
  const url=A.validateOperaUrl(result.target?.url),notes=[...review.warnings,...(review.unknown?[review.unknown+' booking(s) had no readable balance; their amounts are unknown.']:[]),...(review.conflicts?[review.conflicts+' booking(s) have conflicting list or bill balances and are excluded from the totals.']:[]),...(review.pmCount?[review.pmCount+' PM / holding account(s) are kept separate from guest balances.']:[])];
  html='<p class="osc-note">'+esc(S.balanceMin===''?'No minimum set · showing positive balances.':'Minimum '+balanceMoney(review.minimumCents))+ ' · Opera business date '+esc(review.businessDate)+' · Read '+esc(stamp(result.finishedAt))+' Dubai</p><div class="osc-balance-summary"><div><small>Bookings shown</small><strong>'+review.rows.length+'</strong></div><div><small>Balance total shown</small><strong>'+esc(balanceMoney(review.totalCents))+'</strong></div><div><small>Of these · departing today</small><strong>'+esc(balanceMoney(review.dueCents))+'</strong></div></div>';
  html+=notes.map(n=>'<p class="osc-balance-warning">'+esc(n)+'</p>').join('');
  html+='<p class="osc-note">Check the bill, payments, deposits, routing and approved credit before requesting payment. These are observed balances; the full stay amount and payment terms have not been audited.</p>';
  html+=review.rows.length?'<div class="osc-balance-list">'+review.rows.map(r=>{
   const bill=(result.bills||[]).find(b=>b.state==='read'&&String(b.conf)===r.conf&&b.snapshot?.prop===result.target.property&&b.snapshot.rows?.length===1&&String(b.snapshot.rows[0].conf)===r.conf&&b.snapshot.folio),folio=bill?.snapshot.folio;
   return '<article class="osc-balance-item" data-osc-balance-conf="'+esc(r.conf)+'"><div class="osc-heading"><div><b>Room '+esc(r.room||'—')+' · '+esc(r.name)+'</b><small>Confirmation '+esc(r.conf)+' · Departure '+esc(r.departure||'not visible')+'</small></div><strong class="osc-balance-amount">'+esc(r.conflict?r.amounts.map(balanceMoney).join(' / '):balanceMoney(r.cents))+'</strong></div><p>'+esc(r.conflict?'Balance changed between source readings. Run a fresh scan and check the bill.':r.pm?'PM / holding account: confirm the owning bill before settlement.':r.dueToday?'Departure today: review this balance before checkout.':'Positive balance meets your selected minimum. Review billing and payment terms.')+'</p><small>Source: '+r.sources.map(k=>esc(k==='bill'?'Scanned bill':C.LABELS[k])).join(' + ')+(r.stayChanged?' · Departure changed between lists; refresh the booking.':'')+'</small><details><summary>'+ (bill?'View scanned bill evidence':'How to check this balance')+'</summary>'+(bill?'<p>Observed bill balance: '+esc(balanceMoney(C.balanceCents(folio.balance)))+'. Visible folio windows: '+esc((folio.windows||[]).length)+'. Visible postings: '+esc((folio.postings||[]).length)+'. This may cover only part of the bill.</p>':'<p>No verified bill was collected for this confirmation. Copy the confirmation, open Opera, search for that booking and review Billing. Optional scan bill reads currently cover departures.</p>')+'</details><div class="osc-row"><button class="btn" type="button" data-osc-copy="'+esc(r.conf)+'">Copy confirmation</button>'+(url.ok?'<a class="btn" href="'+esc(url.url)+'" target="_blank" rel="noopener">Open Opera ↗</a>':'')+'</div></article>';
  }).join('')+'</div>':'<p class="osc-note">No positive balances match this minimum, scope and search in the verified lists. Review any coverage gaps above.</p>';
 }
 if(node._html!==html){node._html=html;node.innerHTML=html;}
}
function reportName(k){return {journal:'Journal by Transaction Code',reservations:'Reservation Detail',changes:'User Activity Log','changes-new':'Activity log · New Reservation','changes-update':'Activity log · Update Reservation',tax:'Tourism Dirham tax journal'}[k]||k;}
function paintResults(){const r=S.result,ready=terminal(r)&&S.evidenceLevel==='full';el('oscResults').hidden=!ready;if(!ready)return;
 paintBalances();paintUseChoices();
 if(r===S.resultSig)return;S.resultSig=r;
 el('oscResultDate').textContent=stamp(r.finishedAt||r.at)+' Dubai · Property '+(r.target?.property||'unverified');
 el('oscCoverage').innerHTML=C.KINDS.map(k=>{const s=r.screens?.find(s=>s.kind===k);return `<article class="osc-coverage-card ${s?.state==='complete'?'is-complete':''}"><b>${C.LABELS[k]}</b><strong>${s?.state==='complete'?s.snapshot.total:esc(s?.state||'Not scanned')}</strong><small>${esc(s?.reason||s?.snapshot?.businessDate||'Not included in this scan.')}</small></article>`;}).join('');
 el('oscReports').innerHTML='<h3>Bill checks</h3><p class="osc-note">'+(r.bills?.length?r.bills.length+' of '+(r.billTotal||r.bills.length)+' departure bills checked (limit '+(r.billLimit||20)+'). Bills show observed evidence only; a partial folio is never used as a full monthly journal.':'Not included, or no verified departure bill was available.')+'</p>'+(r.bills||[]).map(b=>'<div class="osc-report"><div><b>Confirmation '+esc(b.conf)+'</b><small>'+esc(b.state==='read'?'Bill read · balance '+String(b.snapshot.folio.balance??'not visible'):b.reason)+'</small></div></div>').join('')+'<div class="osc-heading"><h3>Collected reports</h3><button type="button" class="btn" data-osc-scan="audit">Scan Package Audit reports only</button></div><p class="osc-note">Each report can be scanned separately. Earlier files stay in Run history; use each collected file in the same Package Audit when its hotel and period match.</p>'+(['journal','reservations',...(r.reports?.some(f=>f.kind==='changes')?['changes']:['changes-new','changes-update']),'tax'].map(k=>{const f=r.reports?.find(f=>f.kind===k);return `<div class="osc-report"><div><b>${reportName(k)}</b>${f?'<small class="osc-report-status">'+(f.state==='collected'?'File ready':f.found||/finished report file|export file/i.test(f.reason||'')?'Report found · needs a completed export':'Needs checking')+'</small>':''}<small>${{journal:'finjrnlbytrans',reservations:'res_detail',tax:'finjrnlbytax','changes-new':'New Reservation activity','changes-update':'Update Reservation activity',changes:'User Activity Log'}[k]}</small><small>${f?.state==='collected'?esc(f.name)+' · '+Math.ceil(f.bytes/1024)+' KB'+(f.amountBasis?' · '+esc(f.amountBasis):'')+(f.codes?.length?' · Codes '+f.codes.map(esc).join(', '):''):esc(f?.reason||(r.requestedReports&&!r.requestedReports.includes(k.startsWith('changes')?'changes':k)?'Not selected in this scan.':'Not collected in this scan.'))}</small>${f?.inventory?.length?'<details><summary>Report screen found</summary><small>'+f.inventory.map(esc).join(' · ')+'</small></details>':''}</div><div class="osc-row">${f?.state==='collected'?`<button class="btn" type="button" data-osc-download="${k}">Download</button>`:''}<button class="btn" type="button" data-osc-scan="${k.startsWith('changes')?'changes':k}">${f?.state==='collected'?'Scan again':'Scan this report'}</button></div></div>`;}).join(''))+`<div class="osc-row"><button class="btn gold" type="button" data-osc-action="audit">Use collected reports in Package Audit</button></div><div class="osc-row"><button class="btn" type="button" data-osc-action="td">Use reports in TD checks</button></div><p class="osc-note">Reports use the existing parsers. Unsupported navigation or report settings are shown above and never counted as successful. Missing changes evidence still blocks seller attribution.</p>`;

 el('oscRecords').innerHTML=(r.screens||[]).filter(s=>s.state==='complete').map(s=>`<section data-osc-record-list="${s.kind}"><h3>${C.LABELS[s.kind]} · ${s.snapshot.total}</h3><div class="osc-table-wrap"><table><thead><tr><th>Room</th><th>Confirmation</th><th>Guest</th><th>Arrival</th><th>Departure</th><th>Balance</th></tr></thead><tbody>${s.snapshot.rows.map(x=>`<tr><td>${esc(x.room)}</td><td>${esc(x.conf)}</td><td>${esc(x.name)}</td><td>${esc(x.arrival)}</td><td>${esc(x.departure)}</td><td>${esc(x.balance??'—')}</td></tr>`).join('')}</tbody></table></div></section>`).join('');paintListView();paintFindings();
}
function paint(){if(!el('oscState'))return;
 const r=S.result,working=busy(),state=S.starting?'Starting':({done:'Complete',partial:'Partly read',failed:'Needs attention',cancelled:'Stopped',running:'Running'}[r?.state]||'Ready');el('oscState').textContent=state;el('oscState').dataset.state=state.toLowerCase();if(el('oscLiveProgress'))el('oscLiveProgress').hidden=!working&&!S.error&&!r?.error;
 el('oscStart').disabled=working||!permitted();el('oscBalanceStart').disabled=working||!permitted();el('oscStart').textContent=working?'Scan running…':'Run Opera scan';el('oscStop').hidden=!working;el('oscStop').disabled=!permitted();el('oscAuthMethod').disabled=working||!permitted();el('oscScanPart').disabled=working||!permitted();D.querySelectorAll('[data-osc-scan]').forEach(b=>b.disabled=working||!permitted());
 D.querySelectorAll('#oscSettings input,#oscSettings select,#oscSettings button,[data-osc-scope]').forEach(e=>e.disabled=!permitted()||working&&e.id!=='oscKey'&&e.dataset.oscAction!=='key');
 el('oscProgress').textContent=r?.error||r?.note||(S.starting?'Checking the cloud connection…':working?'Waiting for GitHub to start this scan…':'Ready to scan the selected hotel.');
 el('oscError').hidden=!S.error;el('oscError').textContent=S.error;
 const stages=['starting','signin','departures','reports','finished'],stage=terminal(r)?4:r?.stage==='reports'?3:C.KINDS.includes(r?.stage)||r?.stage==='bills'?2:r?.stage==='starting'?0:working?1:-1;
 D.querySelectorAll('[data-osc-step]').forEach(e=>{const n=stages.indexOf(e.dataset.oscStep);e.classList.toggle('is-current',n===stage);const incomplete=n===2&&terminal(r)&&C.KINDS.some(k=>r.scopes?.includes(k)&&!r.screens?.some(s=>s.kind===k&&s.state==='complete'))||n===3&&terminal(r)&&r.reports?.some(f=>f.state!=='collected');e.classList.toggle('is-done',n<stage&&!incomplete);e.classList.toggle('is-incomplete',!!incomplete);});
 const want=S.want,waiting=!!want&&want.tag===S.active?.tag&&want.state==='waiting'&&working&&Date.now()<Number(want.expiresAt||Number(want.at)+300000);el('oscCodeBox').hidden=!waiting;
 const approving=!!want&&want.tag===S.active?.tag&&want.state==='approval'&&working&&Date.now()<Number(want.expiresAt||Number(want.at)+300000);el('oscApprovalBox').hidden=!approving;
 if(approving){const id=want.tag+'|'+want.at;el('oscApprovalNumber').textContent=/^\d{1,3}$/.test(want.number||'')?want.number:'—';el('oscApprovalNote').textContent=S.approvalChoice===id?'Switching to a six-digit code…':want.number?'Waiting for your approval in Authenticator.':'If the matching number is not visible, choose the code option below.';el('oscUseCode').disabled=S.approvalChoice===id;if(S.focusedCode!=='approval|'+id&&el('oscApprovalBox').getClientRects().length){S.focusedCode='approval|'+id;el('oscApprovalBox').scrollIntoView({block:'nearest'});}}
 const challenge=want?.tag+'|'+want?.at,sent=S.sentCode===challenge,sending=S.codeSending===challenge;
 el('oscCodeSend').disabled=!waiting||sent||sending;el('oscCode').disabled=!waiting||sent||sending;
 if(waiting)el('oscCodeNote').textContent=sent?'Code sent once. Waiting for Opera.':sending?'Sending your code…':'Enter or paste the current six digits. Your code sends automatically.';
 if(waiting&&!sent&&!sending&&S.focusedCode!==challenge&&el('oscCodeBox').getClientRects().length){S.focusedCode=challenge;el('oscCode').focus({preventScroll:true});el('oscCodeBox').scrollIntoView({block:'nearest'});}

 const url=S.run?.html_url;if(/^https:\/\/github\.com\/ahmed0088\/Depature-Tool\/actions\/runs\/\d+$/.test(url||'')){el('oscRunLink').href=url;el('oscRunLink').hidden=false;}else el('oscRunLink').hidden=true;
 el('oscImportNote').textContent=S.imported;
 paintScanPlan();paintResults();paintHistory();paintWorkspace();
}
function fileFor(kind){const f=S.result?.reports?.find(f=>f.kind===kind&&f.state==='collected');if(!f)throw Error('This report was not collected.');const bytes=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));if(bytes.length!==f.bytes||bytes.length>(f.type==='application/pdf'||kind==='tax'?16:4)*1024*1024)throw Error('The saved report is incomplete. Run another scan.');return new File([bytes],f.name,{type:f.type});}
async function useAudit(){const r=S.result;if(!permitted()||!terminal(r)||r.hotel!==S.hotel||r.target?.property!==S.settings.property)throw Error('Choose the matching hotel and scan results first.');
 const audit=W.InGaugeWorkspace;if(!audit)throw Error('Package Audit is not loaded. Refresh the app.');audit.open();
 const b=audit.state.binding;if(!b)throw Error('Connect the matching IN-Gauge hotel in Package Audit, then return to use these reports.');
 const normal=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');if(normal(b.property)!==normal(r.target.name))throw Error('The Package Audit hotel is '+b.property+'. Match it to '+r.target.name+' before importing reports.');
 if(audit.state.selected.size||audit.state.busy)throw Error('Apply or unselect your current reviewed changes before loading new evidence.');
 const journal=r.reports?.find(f=>f.kind==='journal'&&f.state==='collected');if(journal?.codes?.length){if(!W.InGaugeAuditCore?.journalMapping)throw Error('Refresh the app to load journal mapping rules before importing a filtered journal.');const required=W.InGaugeAuditCore.journalMapping(W.InGaugeSettings?.journal?.({binding:b})||{breakfastCode:'2090'});if(Object.keys(required).some(code=>!journal.codes.includes(code)))throw Error('This journal omits a configured package code. Update Journal transaction codes in scan settings and collect it again.');}
 const files=(r.reports||[]).filter(f=>f.state==='collected'&&['journal','reservations','changes','changes-new','changes-update'].includes(f.kind));if(!files.length)throw Error('No supported reports were collected in this scan.');
 const hotel=S.hotel,binding=b;for(const f of files){if(hotel!==hid()||audit.state.binding!==binding)throw Error('The audit hotel changed. Import stopped.');await audit.upload(f.group||(/^changes-/.test(f.kind)?'changes':f.kind),fileFor(f.kind));}
 const period=files.find(f=>f.kind==='journal')?.period;if(period)await audit.choosePeriod(period);
 S.imported='Collected reports loaded into the existing Package Audit. Refresh live IN-Gauge records and check the reports before selecting changes.';paint();
}
async function useTd(){const r=S.result;if(!permitted()||!terminal(r)||r.hotel!==S.hotel||r.target?.property!==W.hoOpera?.prop?.())throw Error('Choose the HotelOps property matching this scan before loading TD evidence.');
 const journal=r.reports?.find(f=>f.kind==='journal'&&f.state==='collected');if(journal?.codes?.length){const required=String(W.HotelCfg?.codeLabel?.()||'7510').split(/[,;\s]+/).filter(Boolean);if(required.some(code=>!journal.codes.includes(code)))throw Error('This journal omits this hotel’s TD code. Update Journal transaction codes in scan settings and collect it again.');}
 const kinds=['journal','tax'].filter(k=>r.reports?.some(f=>f.kind===k&&f.state==='collected'));if(!kinds.length)throw Error('No Opera TD source reports were collected.');
 if(typeof W.dtcHandleFiles!=='function')throw Error('TD reconciliation is not ready. Refresh the app.');
 W.dtcHandleFiles(kinds.map(fileFor));if(kinds.includes('tax')&&typeof W.tdaLoadOperaFile==='function')W.tdaLoadOperaFile({files:[fileFor('tax')]});
 S.imported='Opera evidence loaded into TD reconciliation and the tax report into the 30-day check. Add the matching DTCM export to compare both sources. Nothing has been marked fixed.';paint();W.showPanel?.('dtcm');
}
async function action(e){const t=e.target.closest?.('[data-osc-action],[data-osc-go],[data-osc-copy],[data-osc-download],[data-osc-history],[data-osc-tab],[data-osc-list],[data-osc-scan]');if(!t)return;try{
 if(t.dataset.oscScan){await start(t.dataset.oscScan);return;}if(t.dataset.oscTab){setView(t.dataset.oscTab,{user:true,scroll:true});if(t.dataset.oscTab==='history')await history();return;}if(t.dataset.oscList){S.listView=t.dataset.oscList;paintListView();return;}
 if(t.dataset.oscGo){W.showPanel?.(t.dataset.oscGo);W.closeMobMore?.();return;}
 if(t.dataset.oscCopy){await navigator.clipboard.writeText(t.dataset.oscCopy);t.textContent='Copied';return;}
 if(t.dataset.oscDownload){if(!canExportBalances())throw Error('Your role does not allow file exports.');const f=fileFor(t.dataset.oscDownload),url=URL.createObjectURL(f),a=D.createElement('a');a.href=url;a.download=f.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
 if(t.dataset.oscHistory){if(busy())return;const v=(await ref('operaScanRuns/'+t.dataset.oscHistory+'/result').once('value')).val();if(!v)throw Error('This scan’s private evidence has expired.');S.result=v;S.resultSig=null;S.evidenceKey=resultKey(v);S.evidenceLevel='full';S.nextResultView=null;setView('overview',{user:true,scroll:true});paint();await refreshReceipts(v);return;}
 switch(t.dataset.oscAction){case 'balance-export':exportBalances();break;case 'balance-scan':await start('balances');break;case 'balances':applyBalances();break;case 'save':await save();break;case 'start':await start();break;case 'stop':await stop();break;case 'code':await sendCode();break;case 'use-code':await useCode();break;case 'update':await update();break;case 'audit':await useAudit();break;case 'td':await useTd();break;case 'history':await history();break;case 'key':{const value=el('oscKey').value.trim();if(!value)throw Error('Paste the GitHub start key first.');smallSet(KEY,value);el('oscKey').value='';error('');if(busy()&&S.active?.tag)pollRun(S.active.tag,S.token).catch(e=>error(e.message));break;}}
 }catch(e){error(e.message);}}
D.addEventListener('click',action);
D.addEventListener('keydown',e=>{if(!e.target.closest?.('#operaScanRoot .osc-tabs [role=tab]')||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const index=VIEWS.findIndex(v=>v[0]===S.view),next=e.key==='Home'?0:e.key==='End'?VIEWS.length-1:(index+(e.key==='ArrowRight'?1:-1)+VIEWS.length)%VIEWS.length;setView(VIEWS[next][0],{user:true,focus:true});});
D.addEventListener('change',e=>{const input=e.target.closest?.('[data-osc-use]');if(!input)return;S.useKinds=[...D.querySelectorAll('[data-osc-use]:checked')].map(x=>x.dataset.oscUse);if(S.settings)S.settings.useKinds=[...S.useKinds];paintUseChoices();});
function shortcuts(){for(const [parent,id] of [['#panel-opera','oscOperaShortcut'],['#panel-departures','oscDeparturesShortcut']]){const p=D.querySelector(parent);if(p&&!el(id)){const b=D.createElement('button');b.id=id;b.className='btn osc-shortcut';b.type='button';b.textContent='◉ Run Opera scan';b.onclick=()=>open();p.prepend(b);}}}
async function open(){W.showPanel?.('opera-scan');W.closeMobMore?.();await bind();if(terminal(S.result))await loadEvidence('full').catch(e=>error(e.message));paint();}
W.OperaScan={open,start,stop,update,useAudit,useTd,exportBalances,setView,state:S,bind};
function tick(){if((!hid()||!profileReady())&&S.hotel){detach();S.token++;S.hotel='';if(el('operaScanRoot'))el('operaScanRoot').innerHTML='Sign in to view Opera scans.';return;}if(hid()!==S.hotel){bind();return;}if(scanVisible()&&terminal(S.result)&&S.result.tag===S.active?.tag&&S.evidenceLevel!=='full'&&!S.evidencePending)loadEvidence('full').catch(e=>error(e.message));if(scanVisible()&&terminal(S.result)&&S.evidenceLevel==='full'&&Date.now()-Number(S.balancePaintAt||0)>60000)paintBalances();shortcuts();}
if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',tick);else tick();setInterval(tick,2000);
})(window,document);
