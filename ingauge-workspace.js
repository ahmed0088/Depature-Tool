// Opera reports -> live IN-Gauge snapshot -> explicit review -> exact selected operations.
(function(W){
  'use strict';
  const C=W.InGaugeAuditCore,D=document,el=id=>D.getElementById(id),E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const S={binding:null,discovery:null,snapshot:null,drafts:new Map(),selected:new Set(),view:'proposals',query:'',from:today().slice(0,7)+'-01',to:today(),busy:false,reviewed:false,readyHash:'',readyAt:0,job:null,tag:'',unwatch:null,error:'',editing:null,runMode:'',runShown:false,scope:'manual',analysisScope:'',analysisDone:false,autoAnalyse:false,history:[],historyLoading:false,historyError:'',cycleAt:0,task:'edit',findAfterFetch:false,limit:20,historyLoaded:false,screen:'monthly',legacyBinding:null,targetKey:'',independent:false,targetContext:{},reports:{},reportFiles:{},targetPdf:{events:{},files:[]},reservationText:'',targetIngauge:null,manualResult:null,autoResults:[],uploading:false,switching:false,overviewMonth:today().slice(0,7),overviewSnapshot:null,overviewGoal:null,overviewLoading:false,auditStep:'reports',reviewReturn:''};
  const db=()=>typeof _ref!=='undefined'?_ref:null,hotel=()=>typeof HOTEL_ID!=='undefined'?String(HOTEL_ID):'',profile=()=>typeof currentProfile!=='undefined'?currentProfile:null;
  const allowed=()=>['owner','manager'].includes(profile()?.role),notify=(m,t)=>W.showToast?.(m,t),money=n=>Number.isSafeInteger(n)?(n/100).toFixed(2):'',hotelName=()=>el('hotelName')?.textContent.trim()||hotel();
  const list=v=>Array.isArray(v)?v:Object.values(v||{}),clone=v=>JSON.parse(JSON.stringify(v));
  const activePeriod=()=>({from:S.from,to:S.to});
  const inAuditDate=value=>C.withinPeriod(value,activePeriod());
  function periodStorageKey(){
    const b=S.binding||{};let uid='';try{uid=W.firebase?.auth?.().currentUser?.uid||'';}catch(_){}
    return 'ho_ingauge_period_v1:'+JSON.stringify([hotel(),uid,b.portalUrl||'',b.tenantId||'',b.propertyId||'',b.departmentId||'']);
  }
  function rememberPeriod(){if(!C.day(S.from)||!C.day(S.to)||S.from>S.to)return;try{localStorage.setItem(periodStorageKey(),JSON.stringify({schema:1,...activePeriod(),selectedInMonth:today().slice(0,7)}));}catch(_){} }
  function restorePeriod(){
    let saved;try{saved=JSON.parse(localStorage.getItem(periodStorageKey())||'null');}catch(_){}
    const month=today().slice(0,7),valid=saved?.schema===1&&saved.selectedInMonth===month&&C.day(saved.from)&&C.day(saved.to)&&saved.from<=saved.to;
    S.from=valid?saved.from:month+'-01';S.to=valid?saved.to:today();
  }
  function choosePeriod(next){
    if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run, hotel selection or report upload before changing dates.');
    const options=el('igWorkOptions'),expanded=options?.open,focused=D.activeElement?.id;
    const from=String(next.from||''),to=String(next.to||''),changed=from!==S.from||to!==S.to;
    if(changed){closeEditor(false);S.from=from;S.to=to;S.autoAnalyse=false;S.findAfterFetch=false;clearReview();S.manualResult=null;if(!S.independent)W.ManualUpsells?.invalidateJournal?.();}
    rememberPeriod();S.error='';renderControls();renderProposals();renderTask();if(options)options.open=!!expanded;if(focused&&['igFrom','igTo','igCurrentMonth'].includes(focused))el(focused)?.focus({preventScroll:true});
  }
  const DEFAULT_PREFERENCES={quickReview:true,monthly:true,manual:true,automatic:true,find:true,automation:true,add:true,edit:true,approve:true,deny:true,remove:true,graphs:true,breakdown:true,history:true,hints:true,compact:false,autoOpenRun:true,landing:W.InGaugeOverview?'overview':'monthly'};
  const preferences=()=>W.InGaugeSettings?.get(S)||DEFAULT_PREFERENCES;
  const actionEnabled=action=>preferences()[action==='delete'?'remove':action]!==false;
  const scopeEnabled=(scope,p=preferences())=>scope==='all'?p.manual&&p.automatic:scope==='manual'?p.manual:scope==='automatic'&&p.automatic;
  const enabledScope=(scope,p=preferences())=>scopeEnabled(scope,p)?scope:p.manual&&!p.automatic?'manual':!p.manual&&p.automatic?'automatic':'all';
  function actionIssue(op){if(!op)return 'This change is unavailable.';if(!actionEnabled(op.action))return 'This action is turned off in IN-Gauge settings.';if(!preferences().approve&&['add','edit'].includes(op.action)&&op.statusAfter==='APPROVED'&&(op.action==='add'||S.snapshot?.records.find(r=>r.id===op.recordId)?.status==='PENDING'))return 'Approving requests is turned off in IN-Gauge settings.';return '';}
  const operationIssue=op=>actionIssue(op)||packageIssue(op)||C.operationError(op,S.snapshot,activePeriod())||(W.InGaugeSellerPins?W.InGaugeSellerPins.issue(op,S.snapshot,sellerPins(),Object.values(aliases())):'');
  let settingsKey='';
  function syncSettings(){
    const p=preferences(),key=W.InGaugeSettings?.key(S)||'';
    if(key!==settingsKey){settingsKey=key;S.scope=enabledScope(S.scope,p);if(!S.selected.size&&!S.editing&&!S.busy){S.screen=p.landing==='overview'&&W.InGaugeOverview?'overview':p.landing==='monthly'&&p.monthly?'monthly':'work';S.task=p.landing==='edit'&&p.find?'edit':'audit';S.view=S.task==='edit'?'records':'proposals';}}
    if(!scopeEnabled(S.scope,p))S.scope=enabledScope(S.scope,p);
    if(S.screen==='monthly'&&!p.monthly)S.screen='work';
    if(S.screen==='quick'&&p.quickReview===false)S.screen=p.monthly?'monthly':'work';
    if(S.task==='edit'&&!p.find){S.task='audit';S.view='proposals';}
  }
  function updateSettings(patch){
    if(!W.InGaugeSettings)throw Error('Refresh the app to load settings.');
    if(S.busy||S.uploading||S.switching||restoring)throw Error('Wait for the current run, upload or hotel selection to finish before changing settings.');
    const before=preferences();for(const [key,value] of Object.entries(patch||{})){if(!(key in DEFAULT_PREFERENCES)||(key==='landing'?!['overview','monthly','audit','edit'].includes(value):typeof value!=='boolean'))throw Error('Choose a valid setting.');}
    const next={...before,...patch};if(!next.manual&&!next.automatic)throw Error('Keep Manual upsells or Automatic packages enabled.');
    const business=['manual','automatic','add','edit','approve','deny','remove'];
    if(S.selected.size&&business.some(key=>before[key]!==next[key]))throw Error('Apply or unselect your saved changes before changing tools or allowed actions.');
    const previousScope=S.scope,p=W.InGaugeSettings.set(S,patch);S.scope=enabledScope(S.scope,p);if(S.scope!==previousScope){S.autoAnalyse=false;S.findAfterFetch=false;clearReview();}
    if([...business,'automation'].some(key=>before[key]!==p[key]))invalidate();syncSettings();render();W.InGaugeSettings.sync(S);return p;
  }
  function updateJournalCodes(patch){
    if(!W.InGaugeSettings?.setJournal)throw Error('Refresh the app to load journal settings.');
    if(S.busy||S.uploading||S.switching||restoring||!S.independent&&W.ManualUpsells?.state.busy)throw Error('Wait for the current run, analysis or upload before changing journal codes.');
    if(!S.binding)throw Error('Choose the IN-Gauge hotel before changing journal codes.');
    if(S.selected.size)throw Error('Apply or unselect your saved changes before changing journal codes.');
    const before=W.InGaugeSettings.journal(S),after=W.InGaugeSettings.setJournal(S,patch);
    if(JSON.stringify(before)!==JSON.stringify(after)){clearReview();S.manualResult=null;if(!S.independent)W.ManualUpsells?.invalidateJournal?.();}
    S.error='';render();W.InGaugeSettings.sync(S);const key=W.InGaugeSettings.journalKey(S);return W.InGaugeSettings.saveJournalStatus(S).then(status=>{if(status.error)throw Error(status.error);if(W.InGaugeSettings.journalKey(S)===key)notify(status.warning||'Package choices saved for this hotel · comparison updated',status.warning?'err':'ok');return after;});
  }
  function openSettings(button){if(!W.InGaugeSettings)throw Error('Refresh the app to load settings.');W.InGaugeSettings.open(S,button||el('igSettingsButton'));}
  function openPackageChoices(button){if(!W.InGaugeSettings?.openPackages)throw Error('Refresh the app to load package choices.');W.InGaugeSettings.openPackages(S,button);}
  function openHotelSettings(){W.InGaugeSettings?.close();const setup=el('igSetupDetails');if(setup)setup.open=true;const details=el('igConfiguration')?.querySelector('details');if(details)details.open=true;setup?.scrollIntoView({behavior:'smooth',block:'start'});}
  async function digest(s){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
  async function github(suffix,options={}){
    const key=W.HoCloudKey?W.HoCloudKey.get():localStorage.getItem('ho_gh_start_key_v1');if(!key)throw Error('Save the GitHub start key in Settings → Cloud automation. All cloud tools share it.');
    const r=await fetch('https://api.github.com/repos/ahmed0088/Depature-Tool/actions/workflows/ingauge-audit.yml'+suffix,{...options,headers:{Accept:'application/vnd.github+json','Content-Type':'application/json',Authorization:'Bearer '+key,'X-GitHub-Api-Version':'2022-11-28'}});
    if(r.status===429){const ra=+r.headers.get('retry-after')||0,wait=ra>=90?Math.ceil(ra/60)+' minutes':ra>=30?'about a minute':'a few quiet minutes';throw Error('GitHub is limiting how often cloud jobs can start right now. Nothing was started. Wait '+wait+' without tapping, then tap once more.');}
    if(!r.ok&&W.HoCloudKey&&[401,403,404].includes(r.status))throw Error(W.HoCloudKey.problem(r.status,r.headers?.get?.('x-ratelimit-remaining'))+' Open Settings → Cloud automation.');
    if(!r.ok)throw Error('GitHub could not access this workflow ('+r.status+'). Check the start key’s Actions access.');return r.status===204?null:r.json();
  }
  function invalidate(){S.reviewed=false;S.readyHash='';S.readyAt=0;}
  function currentPlan(){if(!preferences().automation)throw Error('Automation is turned off in IN-Gauge settings.');const operations=[...S.selected].map(k=>S.drafts.get(k)).filter(Boolean);const issue=operations.map(operationIssue).find(Boolean);if(issue)throw Error(issue);if(!scopeEnabled(S.scope)||operations.some(op=>!inScopeOperation(op)))throw Error('The selection contains a sale outside the chosen mode. Review it again.');return C.validatePlan({schema:2,mode:'apply',hotelId:hotel(),binding:S.binding,snapshotId:S.snapshot?.id,scope:S.scope,period:activePeriod(),operations},S.snapshot);}
  function hydrate(s){s.records=list(s.records);s.products=list(s.products);s.contributors=list(s.contributors);if(s.invalidatedAt||!s.pagination?.verified||s.pagination.total!==s.records.length||s.pagination.read!==s.records.length)s.complete=false;return s;}
  async function job(plan,test=true){
    if(plan.mode==='apply'&&(!preferences().automation||!scopeEnabled(plan.scope)||plan.operations.some(op=>actionIssue(op))))throw Error('This automation or selected action is turned off in IN-Gauge settings.');
    if(S.busy)throw Error('Wait for the current cloud job to finish.');if(restoring||S.switching||S.uploading)throw Error('Wait for the hotel selection or report upload to finish.');if(!allowed()||!db())throw Error('An owner or manager must start this job.');
    const uid=W.firebase?.auth?.().currentUser?.uid;if(!uid)throw Error('Sign in before starting.');
    S.busy=true;renderScope();renderControls();renderConfiguration();renderProposals();
    try {
    const hash=await digest(C.stable(plan)),target=plan.binding?'ig-'+(await digest(C.stable(C.binding(plan.binding)))).slice(0,32):'discover-'+hotel();
    const tag='ig'+Date.now().toString(36)+crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
    const record={...(plan.sellerTransfer?{sellerTransfer:plan.sellerTransfer}:{}),planJson:C.stable(plan),hash,test,scope:plan.scope||S.scope,approvedBy:uid,reviewedAt:Date.now(),state:'queued',results:[],tag};
    await db().child('ingauge/jobs/'+tag).set(record);await db().child('ingauge/latestJob').set(tag);S.runMode=plan.mode;S.tag=tag;S.job=record;S.busy=true;S.error='';
    if(W.hoRuns)await W.hoRuns.start('ingauge',tag,{hotel:plan.binding?.property||hotelName(),test,how:plan.mode==='apply'?scopeLabel(plan.scope||S.scope)+' · '+(test?'check':'apply'):plan.mode,from:plan.from||plan.period?.from||'',to:plan.to||plan.period?.to||'',n:plan.operations?.length||0});
    if(preferences().autoOpenRun)openRun();renderControls();
    try{await github('/dispatches',{method:'POST',body:JSON.stringify({ref:'main',inputs:{tag,hid:hotel(),plan_hash:hash,target_key:target,test:test?'1':'0'}})});}
    catch(error){S.busy=false;S.job={...record,state:'error',note:error.message};await db().child('ingauge/jobs/'+tag).update({state:'error',note:error.message});renderRun();throw error;}
    watchJob(tag,plan);return tag;
    }catch(error){S.busy=false;renderScope();renderControls();renderConfiguration();renderProposals();throw error;}
  }
  function watchJob(tag,plan){
    if(S.unwatch)S.unwatch();
    const root=db(),hid=hotel(),ref=root.child('ingauge/jobs/'+tag);let finished=false;
    const current=()=>S.tag===tag&&db()===root&&hotel()===hid&&!S.switching&&(plan.mode==='discover'||C.sameBinding(plan.binding,S.binding));
    const callback=async snap=>{
      if(!current())return;const report=snap.val();if(!report)return;S.job=report;renderRun();
      if(!finished&&['done','error','stopped'].includes(S.job.state)){
        finished=true;S.historyLoaded=false;if(el('igHistoryDetails')?.open)loadHistory();if(S.job.state!=='done'){S.autoAnalyse=false;S.findAfterFetch=false;}
        try{
          const test=report.test,hash=report.hash;
          if(plan.mode==='apply'&&typeof test!=='boolean')throw Error('The run’s readiness mode is missing. Refresh and check the selection again.');
          if(S.job.state==='done'&&plan.mode==='discover'){S.discovery=hydrateDiscovery(S.job.result);renderConfiguration();}
          if(S.job.state==='done'&&plan.mode==='snapshot'){
            const data=(await root.child('ingauge/snapshots/'+S.job.snapshotId).once('value')).val();if(!current())return;if(!data?.complete||data.hotelId!==hid||!C.sameBinding(data.binding,S.binding))throw Error('The fetched snapshot did not match this hotel.');
            if(plan.purpose==='overview'){S.overviewSnapshot=hydrate(data);if(S.targetKey)await root.child('ingauge/targets/'+S.targetKey+'/overview/'+plan.from.slice(0,7)+'/snapshotId').set(data.id);if(!current())return;render();return;}
            S.snapshot=hydrate(data);S.drafts.clear();S.selected.clear();invalidate();importSnapshot();await root.child('ingauge/latestSnapshot').set(data.id);if(!current())return;render();if(S.autoAnalyse){S.autoAnalyse=false;await analyseReports();}else if(S.findAfterFetch){S.findAfterFetch=false;S.view='records';S.limit=20;renderProposals();closeRun();el('igStepReview')?.scrollIntoView({behavior:'smooth',block:'start'});}
          }
          if(plan.mode==='apply'&&test&&S.job.state==='done'){
            if(!/^[a-f0-9]{64}$/.test(hash||''))throw Error('The run’s reviewed-plan hash is missing. Check readiness again.');
            const checked=(await root.child('ingauge/tests/'+hash).once('value')).val();if(!current())return;S.readyHash=checked?.ready?hash:'';S.readyAt=checked?.at||0;
          }
          if(plan.mode==='apply'&&!test){if(S.overviewSnapshot&&list(S.job.results).some(r=>['applied','uncertain','unchanged'].includes(r.state))){S.overviewSnapshot.complete=false;S.overviewSnapshot.invalidatedAt=Date.now();}if(S.snapshot&&list(S.job.results).some(r=>['applied','uncertain','unchanged'].includes(r.state))){S.snapshot.complete=false;S.snapshot.invalidatedAt=Date.now();}invalidate();S.selected.clear();for(const r of list(S.job.results))if(['applied','unchanged'].includes(r.state)){const draft=S.drafts.get(r.key);if(draft)draft.completed=true;}renderProposals();
            if(S.job.verifiedSnapshotId){const fresh=(await root.child('ingauge/snapshots/'+S.job.verifiedSnapshotId).once('value')).val();if(!current())return;if(!fresh?.complete||fresh.hotelId!==hid||!C.sameBinding(fresh.binding,S.binding)||!C.withinPeriod(plan.period?.from||S.from,fresh)||!C.withinPeriod(plan.period?.to||S.to,fresh))throw Error('Refresh IN-Gauge to verify the latest hotel records.');S.snapshot=hydrate(fresh);if(!S.snapshot.complete)throw Error('Refresh IN-Gauge to verify every page.');S.drafts.clear();S.selected.clear();S.analysisDone=false;importSnapshot();if(S.reviewReturn==='quick'&&preferences().quickReview!==false)S.screen='quick';else if(preferences().monthly)S.screen='monthly';await loadHistory();}
          }
        }catch(error){if(current()){S.autoAnalyse=false;S.findAfterFetch=false;S.error=error.message;}}finally{if(current()){S.busy=false;renderScope();renderConfiguration();renderControls();renderProposals();renderRun();}}
      }
    };
    ref.on('value',callback);S.unwatch=()=>ref.off('value',callback);
    setTimeout(()=>poll(tag),12000);
  }
  async function poll(tag){if(S.tag!==tag||!S.busy)return;try{const data=await github('/runs?event=workflow_dispatch&per_page=20'),run=data.workflow_runs.find(r=>(r.display_title||'').includes(tag));if(run){S.job.run=run.html_url;renderRun();if(run.status==='completed'&&['queued','running'].includes(S.job.state)){const latest=(await db().child('ingauge/jobs/'+tag).once('value')).val();if(!latest||!['queued','running'].includes(latest.state)){S.endedMisses=0;return;} /* a failed read or a fresh final state: trust the live job, keep watching */S.endedMisses=(S.endedMisses||0)+1;if(S.endedMisses<2)return; /* one completed+running sighting can be a stale read right after the app comes back from the background; only the same reading 12s later proves the final report never arrived */S.endedMisses=0;await db().child('ingauge/jobs/'+tag).update({state:'error',note:'The workflow ended without a final private report. Inspect its run before retrying.'});return;}}}catch(_){}setTimeout(()=>poll(tag),12000);}
  async function discover(){const url=C.portalUrl(el('igPortalUrl').value);await job({schema:2,mode:'discover',hotelId:hotel(),portalUrl:url},true);}
  function targetIdentity(value){const b=C.binding(value);return {portalUrl:b.portalUrl,tenantId:b.tenantId,propertyId:b.propertyId,departmentId:b.departmentId};}
  const sameTarget=(a,b)=>{try{return C.stable(targetIdentity(a))===C.stable(targetIdentity(b));}catch(_){return false;}};
  async function targetKey(value){return 't'+(await digest(C.stable(targetIdentity(value)))).slice(0,40);}
  async function legacyContext(ref){
    const stored=(await ref.child('ingauge/legacyContext').once('value')).val();if(stored?.schema===1)return stored.binding||null;
    const previous=(await ref.child('ingauge/binding').once('value')).val(),marker={schema:1,binding:previous||null};if(!allowed())return marker.binding;
    const node=ref.child('ingauge/legacyContext');
    if(typeof node.transaction==='function'){const saved=await node.transaction(current=>current||marker);return saved.snapshot.val()?.binding||null;}
    await node.set(marker);return marker.binding;
  }
  async function prepareTarget(binding,ref){
    const key=await targetKey(binding),independent=!sameTarget(binding,S.legacyBinding);
    const stored=(await ref.child('ingauge/targets/'+key+'/auditContext').once('value')).val()||{},context=independent?stored:{bookingLinks:stored.bookingLinks||{},bookingRules:stored.bookingRules||{},sellerRules:stored.sellerRules||null};
    return {key,independent,context};
  }
  function aliases(){return S.independent?S.targetContext.staff||{}:typeof pkgStaffDb!=='undefined'?pkgStaffDb:{};}
  let freezeEdit=null;
  function sellerPins(){return S.independent?S.targetContext.pins||{}:typeof pkgPins!=='undefined'?pkgPins:{};}
  function freezeKey(op,productId=op.productId){
    const product=S.snapshot?.products.find(p=>p.id===productId);if(!product||!op.confirmation||typeof W.pkgSellerPinKey!=='function')return '';
    const key=W.pkgSellerPinKey({conf:op.confirmation,product:product.name,code:product.code},S.independent?S.targetContext:undefined);
    return W.InGaugeSellerPins?W.InGaugeSellerPins.entry(sellerPins(),op.confirmation,product.id,key,S.binding).key:key;
  }
  function applySellerPin(op){
    if(!W.InGaugeSellerPins||!['add','edit'].includes(op.action))return op;
    const key=freezeKey(op),pin=sellerPins()[key];if(!W.InGaugeSellerPins.applicable(pin,S.binding)||!pin.seller||pin.skip)return op;
    const who=W.InGaugeSellerPins.owner(pin,S.snapshot,Object.values(aliases()));
    op.contributorId=who.state==='matched'?String(who.person.id):'';op.sellerFreeze={key,contributorId:op.contributorId};
    op.sellerFreezeEvidence='Fixed seller: '+pin.seller+(pin.contributorId?' (ID '+pin.contributorId+')':'')+' · '+who.reason;
    if(who.state!=='matched'){op.requireAssignment=true;op.assignmentReviewed=false;op.assignmentContributorId='';}
    if(op.sellerCredit?.recommendedContributorId&&op.contributorId!==op.sellerCredit.recommendedContributorId&&!op.reason)op.reason=pin.reason||'Previously fixed to '+pin.seller+' by '+(pin.by||'a manager')+' on '+String(pin.at||'').slice(0,10)+'.';
    return op;
  }
  function installSellerPin(key,value){
    if(S.independent){const pins={...(S.targetContext.pins||{})};if(value)pins[key]=value;else delete pins[key];S.targetContext.pins=pins;}
    else if(typeof W.pkgInstallSavedPin==='function')W.pkgInstallSavedPin(key,value);
  }
  function renderSellerFreeze(reset=false,prefill=false){
    const box=el('igSellerFreeze'),op=S.editing,P=W.InGaugeSellerPins;if(!box||!op||!P)return;
    const key=freezeKey(op,el('igEditProduct')?.value||op.productId),pin=sellerPins()[key],current=P.applicable(pin,S.binding)?pin:null;
    const checked=!reset&&freezeEdit?.key===key?!!el('igFreezeSeller')?.checked:!!current?.seller&&!current.skip;
    if(reset||freezeEdit?.key!==key){freezeEdit={key,original:current?clone(current):null};if(prefill&&current?.seller&&!current.skip){const who=P.owner(current,S.snapshot,Object.values(aliases()));if(who.state==='matched'){el('igEditPerson').value=who.person.id;refreshPickers(el('igEditPerson').parentNode);}}}
    const person=S.snapshot.contributors.find(p=>p.id===el('igEditPerson')?.value),blocked=!key||!allowed()||!db()||!!current?.skip;
    box.innerHTML=`<label class="iga-freeze-choice"><input type="checkbox" id="igFreezeSeller" ${checked?'checked':''} ${blocked?'disabled':''}><span><b>📌 Keep this seller fixed</b><small>Remember this contributor for this confirmation and package.</small></span></label><p>${current?.seller?'Currently fixed to <b>'+E(current.seller)+'</b>'+ (current.contributorId?' · ID '+E(current.contributorId):'')+' by '+E(current.by||'a manager')+(current.at?' · '+E(String(current.at).slice(0,10)):'')+'. ':''}${blocked?(current?.skip?'Remove this package’s Skip decision in Package Audit before fixing a seller.':!db()?'Connect to HotelOps to save a seller choice.':!key?'Choose the package first.':'An owner or manager can change this choice.'):checked?(person?'Will keep credit with <b>'+E(person.name)+'</b> · ID '+E(person.id)+'.':'Choose an identified contributor above.'):current?.seller?'Saving will unfreeze this seller; the audit rules will decide again.':'Check this to remember the selected contributor for future audits.'}</p><details><summary>About this choice</summary><small>Includes this package’s daily rows. Other reservations and packages keep their own sellers. Saved when you press Save &amp; select; IN-Gauge changes still wait for your reviewed run.</small></details>`;
  }
  async function saveSellerFreeze(op,stillEditing,ref){
    const P=W.InGaugeSellerPins,check=el('igFreezeSeller');if(!P||!check||!freezeEdit)return {changed:false};
    const original=freezeEdit.original,key=freezeEdit.key,checked=check.checked;
    if(!checked&&!original?.seller){delete op.sellerFreeze;op.sellerFreezeEvidence='';return {changed:false};}
    if(!key||key!==freezeKey(op))throw Error('Choose this hotel’s exact package before saving its seller choice.');
    if(!allowed()||!ref){const who=P.owner(original,S.snapshot,Object.values(aliases()));if(checked&&who.person?.id===op.contributorId){op.sellerFreeze={key,contributorId:op.contributorId};return {changed:false};}throw Error('Connect as an owner or manager before changing a fixed seller.');}
    const person=S.snapshot.contributors.find(p=>p.id===op.contributorId),product=S.snapshot.products.find(p=>p.id===op.productId);
    if(checked&&!person)throw Error('Choose an identified contributor before fixing the seller.');
    const existing=S.snapshot.records.find(r=>r.id===op.recordId);if(checked&&person.activeStatus!=='NORMAL'&&existing?.contributorId!==person.id)throw Error('Choose an active contributor for a new seller assignment.');
    const desired=checked?(original?.contributorId===person.id&&P.applicable(original,S.binding)?original:P.decision({confirmation:op.confirmation,product,person,binding:S.binding,previous:original,by:profile()?.name,reason:op.reason})):P.release(original);
    if(P.equal(desired,original)){if(checked){op.sellerFreeze={key,contributorId:person.id};op.sellerFreezeEvidence='Fixed seller: '+person.name+' (ID '+person.id+').';}else{delete op.sellerFreeze;op.sellerFreezeEvidence='';}return {changed:false};}
    if(typeof navigator!=='undefined'&&navigator.onLine===false)throw Error('You are offline. Reconnect to save the fixed seller for the team.');
    const path=S.independent?'ingauge/targets/'+S.targetKey+'/auditContext/pins':'pkgPins',node=ref.child(path+'/'+key);
    if(typeof node.transaction!=='function')throw Error('The connected database cannot safely save this choice. Reconnect before trying again.');
    const keep=()=>{};node.on?.('value',keep);
    try{
      const latest=(await node.once('value')).val();if(!stillEditing())return {aborted:true};
      if(!P.equal(latest,original)){installSellerPin(key,latest);throw Error('The fixed seller changed on another device. Close and reopen this sale to review the current choice.');}
      const saved=await node.transaction(value=>P.equal(value,original)?desired:undefined,undefined,false);
      if(!stillEditing())return {aborted:true};
      if(!saved?.committed){installSellerPin(key,saved?.snapshot?.val?.()||null);throw Error('The fixed seller changed while saving. Close and reopen this sale before trying again.');}
      installSellerPin(key,desired);freezeEdit.original=desired?clone(desired):null;
      if(checked){op.sellerFreeze={key,contributorId:person.id};op.sellerFreezeEvidence='Fixed seller: '+person.name+' (ID '+person.id+').';}else{delete op.sellerFreeze;op.sellerFreezeEvidence='';}
      try{if(typeof logActivity==='function')logActivity('pkg_pin',S.binding.property+' · Conf '+op.confirmation+' · '+product.name+' → '+(checked?'fixed to '+person.name+' (ID '+person.id+')':'seller unfrozen')+' (IN-Gauge automation)');}catch(_){}
      return {changed:true,fixed:checked,name:person?.name||original?.seller};
    }finally{node.off?.('value',keep);}
  }
  function clearTargetSession(){
    closeEditor(false);
    if(S.unwatch)S.unwatch();S.unwatch=null;S.snapshot=null;S.drafts.clear();S.selected.clear();S.reports={};S.reportFiles={};S.targetPdf={events:{},files:[]};S.reservationText='';S.targetIngauge=null;S.manualResult=null;S.autoResults=[];S.overviewSnapshot=null;S.overviewGoal=null;S.overviewMonth=today().slice(0,7);S.auditStep='reports';S.analysisDone=false;S.analysisScope='';S.autoAnalyse=false;S.findAfterFetch=false;S.query='';S.limit=20;S.screen='monthly';S.job=null;S.tag='';S.runMode='';S.runShown=false;S.history=[];S.historyLoaded=false;S.historyError='';invalidate();
    if(el('igRunWindow'))el('igRunWindow').hidden=true;clearInterval(runClock);runClock=0;
    for(const kind of ['journal','reservations','changes'])if(el('igFile-'+kind))el('igFile-'+kind).textContent='Choose report';
  }
  async function saveBinding(){
    if(!allowed()||!db())throw Error('An owner or manager must select the audit hotel.');
    if(S.busy||restoring||S.switching||S.uploading)throw Error('Wait for the current run or report upload before changing the audit hotel.');
    if(S.selected.size)throw Error('Apply or unselect your saved changes before changing the audit hotel.');
    const property=el('igProperty').value,department=el('igDepartment').value,h=S.discovery?.hotels.find(h=>h.id===property),g=h?.departments.find(g=>g.id===department);
    if(!h||!g||!el('igBindConfirmed').checked)throw Error('Choose the property and department, then confirm the hotel to audit.');
    const next=C.binding({portalUrl:S.discovery.portalUrl,tenantId:h.tenantId,propertyId:h.id,departmentId:g.id,property:h.name,department:g.name}),ref=db(),hid=hotel();
    S.switching=true;renderConfiguration();
    try{
      S.legacyBinding=await legacyContext(ref);const target=await prepareTarget(next,ref);
      if(db()!==ref||hotel()!==hid)throw Error('The signed-in account changed. Select the audit hotel again.');
      await ref.child('ingauge/binding').set({...next,linkedBy:W.firebase.auth().currentUser.uid,linkedAt:Date.now()});
      await ref.child('ingauge/targets/'+target.key+'/binding').set(next);
      const changed=!C.sameBinding(S.binding,next);if(changed){await ref.child('ingauge/latestSnapshot').set(null);await ref.child('ingauge/latestJob').set(null);}
      if(db()!==ref||hotel()!==hid)throw Error('The signed-in account changed. Select the audit hotel again.');
      if(changed)clearTargetSession();
      S.binding=next;S.targetKey=target.key;S.independent=target.independent;S.targetContext=target.context;if(changed)restorePeriod();S.error='';render();notify(next.property+' selected. Add this hotel’s Opera reports and compare.','ok');
    }finally{if(db()===ref&&hotel()===hid){S.switching=false;renderConfiguration();renderScope();renderControls();}}
  }

  async function fetchSnapshot(refreshReferenceData=false){if(!S.binding)throw Error('Select the IN-Gauge hotel first.');S.from=el('igFrom').value;S.to=el('igTo').value;if(!C.day(S.from)||!C.day(S.to)||S.from>S.to)throw Error('Choose a valid audit period.');rememberPeriod();await job({schema:2,mode:'snapshot',hotelId:hotel(),binding:C.binding(S.binding),from:S.from,to:S.to,...(refreshReferenceData?{refreshReferenceData:true}:{})},true);}
  function tableRows(snapshot){
    const head=['ID','Product','Product ID','Employee','Employee ID','Confirmation no','Room No','Product Charge','Charge Days','Arrival Date','Departure Date','Daily Date( Other Data )','Daily Date','Status','Currency','Tenant Location','Manually Added Record','Created By'];
    const catalog=new Map(snapshot.products.map(p=>[String(p.id),p]));
    const productName=r=>!C.kind(r.product)&&C.kind(catalog.get(r.productId)?.name)?catalog.get(r.productId).name:r.product;
    return [head,...snapshot.records.map(sourceRecord=>{const r=C.reportingRecord(sourceRecord);return [r.id,productName(r),r.productId,r.seller||'-',r.contributorId,r.confirmation,r.room,r.unitCents===null?'':r.unitCents/100,r.chargeDays,r.arrival,r.departure,r.businessDate,r.businessDate,r.status,snapshot.settings.currency,snapshot.binding.property,r.isManuallyAddedRecord?'Yes':'No',r.raw?.cByIdentity||''];})];
  }
  function importSnapshot(){
    if(!S.snapshot?.complete)return;
    const rows=tableRows(S.snapshot);
    if(S.independent){S.targetIngauge=S.snapshot.records.length?W.ManualUpsells.parseIngauge(rows):{rows:[],warnings:[]};return;}
    if(W.ManualUpsells)W.ManualUpsells.useLiveSnapshot(S.snapshot,rows);
    if(typeof _pkgLastRows!=='undefined'&&typeof _pkgParseExcelUnknowns==='function'){
      _pkgLastRows.ig=rows;pkgUnknowns=_pkgParseExcelUnknowns(rows);pkgReportAt=S.snapshot.fetchedAt;
      const label=el('pkgExcelLabel');if(label)label.textContent='✓ Live IN-Gauge · '+pkgUnknowns.length+' records · '+S.binding.property;
      if(typeof _pkgRenderCoverage==='function')_pkgRenderCoverage();
    }
  }
  function draftFor(r,action='edit',source='Existing record'){
    if(!inAuditDate(r.businessDate))throw Error('This sale’s posting date is outside the selected audit period.');
    return {key:'r-'+r.id,action,source,recordId:r.id,expected:C.fingerprint(r),confirmation:r.confirmation,productId:r.productId,contributorId:r.contributorId,values:C.values(r),statusAfter:action==='approve'?'APPROVED':r.status==='PENDING'?'PENDING':C.isRevenueStatus(r.status)?'APPROVED':'',reason:'',evidence:'Selected IN-Gauge record '+r.id};
  }
  function proposedAudit(r){
    const excluded=W.InGaugeSettings?.journal?.(S)?.excludedPackageCodes||[];if(excluded.includes(String(r?.matchedEvent?.code||r?.code||'').toUpperCase()))return null;
    if(r.pinSkip||(r.requestedSale&&!r.pin?.seller))return null;
    const current=S.snapshot.records.find(x=>x.id===String(r.recordId||''));if(!current||!inAuditDate(current.businessDate))return null;
    const decisionSeller=Object.prototype.hasOwnProperty.call(r,'user')?r.user:(r.originEvent?.user||'');
    const op=draftFor(current,r.verdict==='deny'?'deny':'edit','Package Audit');op.operaLogin=decisionSeller||'';op.evidence=[r.note,r.denyReason,r.memoryNote,'Package Audit seller decision: '+(decisionSeller||'Unresolved'),r.originEvent?.user&&'Per-booking Opera event user: '+r.originEvent.user,r.extendedFrom&&'Original package seller carried from booking '+r.extendedFrom,r.pin?.seller&&'User-confirmed seller decision: '+r.pin.seller].filter(Boolean).join(' · ');
    if(op.action==='deny'){op.reason=r.denyReason||r.note||'Opera evidence does not support this charge.';return op;}
    if(r.needsProduct){const p=C.resolveProduct({code:r.matchedEvent?.code||r.code,kind:C.kind(r.matchedEvent?.code||r.code)},S.snapshot.products);op.productId=p.product?.id||'';}
    if(r.reassign||r.needsEmployee){const alias=Object.values(aliases()),who=C.resolveSeller(r.pinnedContributorId||decisionSeller,S.snapshot.contributors,alias);op.contributorId=who.person?.id||'';op.requireAssignment=who.state!=='matched'||!!r.identityReview||!!r.splitSeller;op.assignmentReviewed=false;op.assignmentContributorId='';op.evidence+=' · '+who.reason;}
    if(op.productId){const p=S.snapshot.products.find(p=>p.id===op.productId);try{op.values.totalCents=C.amountTotal(op.values,p,S.snapshot.settings);}catch(_){} }
    applySellerPin(op);if(C.matches(op,current))return null;return op;
  }
  function buildProposals(){
    if(!S.snapshot)throw Error('Fetch live IN-Gauge records first.');S.drafts.clear();S.selected.clear();invalidate();
    if(S.scope!=='manual')for(const row of S.independent?S.autoResults:typeof pkgResults!=='undefined'?pkgResults:[]){if(!row.pinSkip&&(!row.requestedSale||row.pin?.seller)&&['credit','deny','review'].includes(row.verdict)&&(!row.alreadyComplete||row.needsEmployee||row.needsProduct||row.reassign)){const op=proposedAudit(row);if(op)S.drafts.set(op.key,op);}}
    for(const row of S.scope==='automatic'?[]:(S.independent?S.manualResult:W.ManualUpsells?.state.result)?.rows||[]){
      if(!inAuditDate(row.day))continue;
      if(row.bucket!=='add'&&!(row.bucket==='review'&&/^Not found in this export, but seller credit needs confirmation\./.test(row.reason)&&row.conf&&row.candidates.length===1&&!row.matches.length))continue;
      const p=C.resolveProduct({label:row.product,kind:row.family||C.kind(row.product)},S.snapshot.products),numericFallback=row.seller.basis!=='Opera note'&&/^\d+$/.test(row.seller.name),who=numericFallback?{state:'unmatched',reason:'An Opera posting-user ID is not an IN-Gauge contributor ID.'}:C.resolveSeller(row.seller.employeeId||row.seller.name,S.snapshot.contributors,Object.values(aliases()));
      const values={unitCents:row.cents,totalCents:row.cents,chargeDays:1,arrival:row.day,departure:row.day,businessDate:row.day,room:row.room,memo:'Opera journal '+row.transaction+' · '+row.note};
      const op={key:'t-'+row.transaction,transaction:row.transaction,action:'add',source:'Opera manual sale',journalFamily:row.family||C.kind(row.product),journalCodes:[row.code],confirmation:row.conf,productId:p.product?.id||'',contributorId:who.person?.id||'',values,statusAfter:'PENDING',reason:'',requireAssignment:true,assignmentReviewed:false,assignmentContributorId:'',sellerCredit:{named:row.seller.name,recommendedContributorId:row.seller.basis==='Opera note'&&row.seller.mapped?row.seller.employeeId:'',basis:row.seller.basis,warning:row.seller.warning||'',postedBy:row.cashier||row.username||row.userId||'Unknown posting user',postingLogin:row.username||'',explanation:row.seller.explanation},evidence:row.seller.explanation+' · '+row.reason+' · Guest: '+row.guest+' · Room: '+row.room+' · Reservation stay: '+(row.candidates[0]?.TRUNC_BEGIN||'')+' → '+(row.candidates[0]?.TRUNC_END||'')+' · Opera posting user: '+(row.username||row.cashier)+' · Journal line '+row.line+' · '+row.note};
      applySellerPin(op);S.drafts.set(op.key,op);
    }
    // Sales credited to an unknown contributor: suggest the seller named in the Opera charge note.
    if(W.InGaugeSellerSuggest){
      const sgIdx=W.InGaugeSellerSuggest.cached(S,S.snapshot),hasJournal=W.InGaugeSellerSuggest.journalRows(S).length>0,contributorIds=new Set((S.snapshot.contributors||[]).map(p=>String(p.id)));
      for(const r of S.snapshot.records){
        if(!inAuditDate(r.businessDate)||!C.scopeAllows(S.scope,C.saleCategory(r)))continue;
        if(['DENIED','PURGED','DELETED'].includes(String(r.status).toUpperCase()))continue;
        const rr=C.reportingRecord(r),noSeller=['','0'].includes(String(rr.contributorId||'')),unlisted=!noSeller&&!contributorIds.has(String(rr.contributorId));
        if(!noSeller&&!unlisted)continue;
        const key='r-'+r.id;if(S.drafts.has(key))continue;
        const sug=hasJournal?W.InGaugeSellerSuggest.forRecord(sgIdx,rr):{state:'no-journal',note:''},person=sug.state==='matched'&&sug.person.activeStatus==='NORMAL'?sug.person:null;
        const op=draftFor(r,'edit','Opera note seller');
        op.contributorId=person?String(person.id):'';
        op.requireAssignment=true;op.assignmentReviewed=false;op.assignmentContributorId='';
        op.sellerCredit={named:person?person.name:(sug.rawName||''),recommendedContributorId:person?String(person.id):'',basis:'Opera note',warning:sug.state==='unlisted'?'The Opera note names '+sug.rawName+', who is not on the seller list. Pick the seller before selecting.':'',postedBy:noSeller?'No seller assigned':'Unknown seller (ID '+rr.contributorId+')',postingLogin:'',explanation:person?'The Opera charge text for room '+(rr.room||'—')+' on '+rr.businessDate+' names '+person.name+'.':sug.note?'The Opera charge text does not name a listed seller clearly. Pick the seller for this sale.':hasJournal?'No Opera charge matches this sale by date, room and amount. Pick the seller for this sale.':'Upload the Opera Journal in Monthly close to read the seller from the charge text.'};
        op.evidence=[noSeller?'No seller assigned':'Unknown seller (ID '+rr.contributorId+')',person?'Opera note seller: '+person.name+' (from the charge text)':'Pick the seller for this sale',sug.note?'Opera note: '+sug.note:''].filter(Boolean).join(' · ');
        applySellerPin(op);
        S.drafts.set(key,op);
      }
    }
    S.screen='work';S.task='audit';S.auditStep='review';S.analysisScope=S.scope;S.analysisDone=true;S.view='proposals';render();
  }
  const scopeLabel=scope=>({manual:'Manual upsells only',automatic:'Automatic packages only',all:'Manual + automatic'}[scope]||'Both');
  function packageIssue(op){const ids=W.InGaugeSettings?.journal?.(S)?.productIds;return ids&&op?.productId&&!ids.includes(String(op.productId))?'This package is outside your saved package selection. Update Packages and Opera codes before reviewing it.':'';}
  function inScopeRecord(record){return !packageIssue(record)&&inAuditDate(record.businessDate)&&C.scopeAllows(S.scope,C.saleCategory(record));}
  function inScopeOperation(op){return !!S.snapshot&&!packageIssue(op)&&!C.operationPeriodError(op,S.snapshot,activePeriod())&&C.scopeAllows(S.scope,C.operationCategory(op,S.snapshot));}
  function reportRequirements(){
    const missing=[],data=S.independent?S.reports:W.ManualUpsells?.state.data||{};
    if(S.scope!=='automatic'&&!data.journal)missing.push('Opera Journal');
    if(S.scope!=='automatic'&&!data.reservations)missing.push('Reservation Detail');
    if(S.scope!=='manual'&&!(S.independent?Object.keys(S.targetPdf.events).length&&new Set(S.targetPdf.files).size>=2:typeof pkgEvents!=='undefined'&&Object.keys(pkgEvents).length&&typeof pkgPdfFiles!=='undefined'&&new Set(pkgPdfFiles).size>=2))missing.push('Changes Logs: New Reservation + Update Reservation');
    return missing;
  }
  function clearReview(){S.auditStep='reports';S.cycleAt=Date.now();S.drafts.clear();S.selected.clear();S.analysisScope='';S.analysisDone=false;invalidate();}
  function setScope(scope){
    if(!scopeEnabled(scope))throw Error('This audit mode is turned off in IN-Gauge settings.');
    if(!['manual','automatic','all'].includes(scope))throw Error('Choose one of the three audit modes.');
    if(S.busy||restoring||S.switching||S.uploading)throw Error('Wait for the current run or report upload to finish before changing mode.');
    if(scope===S.scope)return;S.scope=scope;S.autoAnalyse=false;S.findAfterFetch=false;clearReview();S.view='proposals';S.query='';S.limit=20;S.error='';
    try{localStorage.setItem('ho_ingauge_scope_v1:'+hotel(),scope);}catch(_){}render();
  }
  async function checkReports({fresh=false}={}){
    if(!scopeEnabled(S.scope))throw Error('This audit mode is turned off in IN-Gauge settings.');
    if(S.busy||S.switching||S.uploading)throw Error('Wait for the current run or report upload to finish.');
    const missing=reportRequirements();if(missing.length)throw Error('Add these reports first: '+missing.join(' · '));
    S.from=el('igFrom')?.value||S.from;S.to=el('igTo')?.value||S.to;
    if(!C.day(S.from)||!C.day(S.to)||S.from>S.to)throw Error('Choose valid From and Through dates.');rememberPeriod();
    if(!S.binding)throw Error('Select the IN-Gauge hotel to audit first.');
    const current=!fresh&&S.snapshot?.complete&&C.sameBinding(S.snapshot.binding,S.binding)&&S.snapshot.from===S.from&&S.snapshot.to===S.to&&Date.now()-S.snapshot.fetchedAt<=21600000;
    if(!current){S.autoAnalyse=true;try{await fetchSnapshot();}catch(error){S.autoAnalyse=false;throw error;}return;}
    await analyseReports();
  }
  async function analyseReports(){
    if(restoring||S.switching)throw Error('Wait for the hotel selection to finish.');
    if(!S.snapshot?.complete)throw Error('Fetch a complete IN-Gauge snapshot first.');
    const missing=reportRequirements();if(missing.length)throw Error('Add these reports first: '+missing.join(' · '));
    if(S.uploading||S.scope!=='automatic'&&!S.independent&&W.ManualUpsells.state.busy)throw Error('Wait for the Opera report to finish loading.');
    S.busy=true;clearReview();renderScope();renderControls();
    try{
      importSnapshot();
      if(S.scope!=='automatic'){if(S.independent){S.manualResult=W.ManualUpsells.reconcile(S.reports.journal.rows,S.reports.reservations.rows,S.targetIngauge.rows,{contributors:S.snapshot.contributors,coverage:{complete:S.snapshot.complete,from:S.snapshot.from,to:S.snapshot.to},period:activePeriod(),...(W.InGaugeSettings?.journal?.(S)||{}),lineRules:W.InGaugeSettings?.lineRules?.(S)||{}});}else{await W.ManualUpsells.run({...W.InGaugeSettings?.journal?.(S),period:activePeriod()});if(W.ManualUpsells.state.error)throw Error(W.ManualUpsells.state.error);}}
      if(S.scope!=='manual'){
        if(S.independent){if(typeof W.pkgComputeForTarget!=='function')throw Error('Refresh the app to load the independent hotel audit engine.');const computed=W.pkgComputeForTarget({rows:tableRows(S.snapshot),events:S.targetPdf.events,reservationText:S.reservationText,context:S.targetContext});S.autoResults=computed.results;if(computed.memoryPatch&&Object.keys(computed.memoryPatch).length){await db().child('ingauge/targets/'+S.targetKey+'/auditContext/memory').update(computed.memoryPatch);S.targetContext.memory=computed.memoryNext;}}else if(typeof pkgRun==='function'&&typeof pkgUnknowns!=='undefined'&&pkgUnknowns.length)await pkgRun();
        else if(typeof pkgResults!=='undefined')pkgResults=[];
      }
      buildProposals();
    }finally{S.busy=false;render();}
  }

  function fromAudit(recordId){if(S.independent){notify('Open Review & fix for '+S.binding.property+'; the original Package Audit reports belong to the original hotel.','warn');return;}open();S.screen='work';S.task='audit';render();if(S.busy||S.switching||S.uploading||restoring||!S.snapshot?.complete){S.error='Find packages again after the current run to load current values.';renderControls();return;}const source=S.snapshot?.records.find(r=>r.id===String(recordId));if(source&&!inAuditDate(source.businessDate)){S.error='This sale was posted outside '+S.from+' → '+S.to+'. Choose its period explicitly to review it.';renderControls();return;}if(source&&!inScopeRecord(source)){S.error='This record is outside '+scopeLabel(S.scope)+'. Choose Automatic packages or Both to review it.';renderControls();return;}if(!S.snapshot){notify('Fetch the live IN-Gauge snapshot to review this record.','warn');return;}const rows=typeof pkgResults!=='undefined'?pkgResults:[],row=rows.find(r=>String(r.recordId)===String(recordId)),op=row&&proposedAudit(row);if(op){S.drafts.set(op.key,op);edit(op.key);}else{S.view='records';S.query=recordId;renderProposals();}}
  async function upload(kind,selection){
    const files=selection&&typeof selection.length==='number'&&!selection.name?Array.from(selection):selection?[selection]:[];
    if(!files.length)return;if(S.independent)return uploadTarget(kind,files);if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run or report upload to finish.');S.uploading=true;renderConfiguration();
    try{S.error='';clearReview();renderControls();renderProposals();
    if(kind==='changes'){
      await pkgLoadPdf({files});
      const loaded=typeof pkgPdfFiles!=='undefined'?pkgPdfFiles:[];
      const missing=files.filter(file=>!loaded.includes(file.name));
      invalidate();renderControls();
      const label=el('igFile-changes');if(label)label.textContent=loaded.length?'✓ '+loaded.length+' log'+(loaded.length===1?'':'s')+' loaded · '+loaded.join(' · '):'Choose both Changes Log PDFs';
      if(missing.length)throw Error('These Changes Logs were not loaded: '+missing.map(f=>f.name).join(', ')+'. Check the PDF message and try those files again.');
      return;
    }
    const file=files[0];
    await W.ManualUpsells.load(kind,file);
    if(!W.ManualUpsells.state.data[kind])throw Error(W.ManualUpsells.state.error||'This report could not be loaded.');
    if(kind==='reservations'&&typeof pkgLoadGuests==='function')await pkgLoadGuests({files:[file]});
    invalidate();renderControls();const label=el('igFile-'+kind);if(label)label.textContent='✓ '+file.name;
    }finally{S.uploading=false;renderConfiguration();renderScope();renderControls();}
  }
  // Saved uploads: the uploaded Opera journal / Reservation Detail text is kept per hotel and month in Firebase,
  // so an app update or reload does not lose it. Only an upload by the user writes it.
  const upKey=k=>{let h=5381;for(const c of String(k||''))h=((h*33)^c.charCodeAt(0))>>>0;return 'h'+h.toString(36)+'_'+String(k||'').length;};
  const upMonth=(kind,parsed)=>{try{if(kind==='journal'){const n={};for(const r of parsed.rows||[]){const m=W.ManualUpsells?.date(r.BUSINESS_DATE)?.slice(0,7);if(m)n[m]=(n[m]||0)+1;}const best=Object.entries(n).sort((a,b)=>b[1]-a[1])[0];if(best)return best[0];}}catch(_){}return S.from.slice(0,7);};
  async function saveUpload(kind,text,parsed,name,ref,key){
    try{if(!ref||!key||!text||text.length>3500000)return;const month=upMonth(kind,parsed),base='ingauge/uploadedReports/'+upKey(key);
      await ref.child(base+'/'+kind+'/'+month).set({name:String(name||'').slice(0,160),targetKey:key,month,text,at:Date.now(),by:profile()?.uid||profile()?.name||''});
      await ref.child(base+'/latest/'+kind).set(month);}catch(_){}
  }
  let uploadRestoreSerial=0;
  async function restoreUploads(ref,key,hid,month){
    if(!ref||!key||!S.independent||!/^\d{4}-\d{2}$/.test(month||''))return false;
    const serial=++uploadRestoreSerial,uid=W.firebase.auth().currentUser?.uid,binding=C.binding(S.binding),base='ingauge/uploadedReports/'+upKey(key);
    const current=()=>serial===uploadRestoreSerial&&hotel()===hid&&db()===ref&&S.targetKey===key&&S.from.slice(0,7)===month&&uid===W.firebase.auth().currentUser?.uid&&C.sameBinding(binding,S.binding);
    let changed=false;
    for(const kind of ['journal','reservations']){
      const existing=S.reports[kind];if(existing)continue;
      const v=await ref.child(base+'/'+kind+'/'+month).once('value').then(snap=>snap.val()).catch(()=>null);if(!current())return false;
      if(!v?.text||v.targetKey&&v.targetKey!==key||v.month&&v.month!==month)continue;const parsed=kind==='journal'?W.ManualUpsells.parseJournal(v.text):W.ManualUpsells.parseReservations(v.text);
      if(!current()||S.reports[kind])continue;
      S.reports[kind]=parsed;S.reportFiles[kind]={name:v.name,saved:true,month};if(kind==='reservations')S.reservationText=v.text;changed=true;
      if(el('igFile-'+kind))el('igFile-'+kind).textContent='✓ '+(v.name||'saved')+' (saved '+month+')';
    }
    return changed;
  }
  W.IngaugeSavedUploads={month:async month=>{
    if(!S.independent)return false;if(S.busy||S.switching||S.uploading||restoring)throw Error('Finish the current run or upload before loading another month.');
    if(S.from.slice(0,7)!==month)throw Error('Select that audit month first.');
    const ref=db(),key=S.targetKey,hid=hotel();for(const kind of ['journal','reservations']){delete S.reports[kind];delete S.reportFiles[kind];if(el('igFile-'+kind))el('igFile-'+kind).textContent='Choose report';}S.reservationText='';invalidate();renderControls();
    await restoreUploads(ref,key,hid,month);return true;
  }};
  async function uploadTarget(kind,files){
    if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run or report upload to finish.');
    const ref=db(),hid=hotel(),key=S.targetKey,assertTarget=()=>{if(db()!==ref||hotel()!==hid||S.targetKey!==key)throw Error('The selected hotel changed. Upload this report again for the intended hotel.');};
    S.uploading=true;S.error='';clearReview();renderConfiguration();renderScope();renderControls();
    try{
      if(kind==='changes'){
        if(typeof W.pkgLoadTargetPdf!=='function')throw Error('Refresh the app to load the independent PDF reader.');
        const pdf=await W.pkgLoadTargetPdf(files,{...S.targetPdf,hotelName:S.binding.property,chrome:S.targetContext.settings?.chrome});assertTarget();S.targetPdf=pdf;
        if(el('igFile-changes'))el('igFile-changes').textContent='✓ '+S.targetPdf.files.length+' logs loaded · '+S.targetPdf.files.join(' · ');
      }else{
        delete S.reports[kind];delete S.reportFiles[kind];if(kind==='reservations')S.reservationText='';if(el('igFile-'+kind))el('igFile-'+kind).textContent='Choose report';
        const file=files[0],text=await file.text();assertTarget();const parsed=kind==='journal'?W.ManualUpsells.parseJournal(text):W.ManualUpsells.parseReservations(text);
        S.reports[kind]=parsed;S.reportFiles[kind]={name:file.name};if(kind==='reservations')S.reservationText=text;
        saveUpload(kind,text,parsed,file.name,ref,key);
        if(el('igFile-'+kind))el('igFile-'+kind).textContent='✓ '+file.name;
      }
    }finally{if(db()===ref&&hotel()===hid&&S.targetKey===key){S.uploading=false;renderConfiguration();renderScope();renderControls();renderProposals();}}
  }
  let editReturn=null;
  function captureEditPosition(source){
    const containers=[];for(let node=source||el('igStepReview');node&&node!==D.body;node=node.parentElement){if(node.scrollTop||node.scrollLeft)containers.push({node,top:node.scrollTop,left:node.scrollLeft});}
    editReturn={top:W.scrollY||0,left:W.scrollX||0,containers,source,record:source?.dataset.igRecord,action:source?.dataset.igAction,key:source?.dataset.igEdit,monthlyRecord:source?.dataset.mtEditRecord||source?.dataset.mtDenyRecord};
  }
  function restoreEditPosition(position){
    if(!position)return;
    const source=position.source?.isConnected?position.source:position.monthlyRecord?D.querySelector('[data-mt-entry="'+position.monthlyRecord+'"] button'):[...D.querySelectorAll('[data-ig-record],[data-ig-edit]')].find(button=>position.key?button.dataset.igEdit===position.key:position.record&&button.dataset.igRecord===position.record&&button.dataset.igAction===position.action);
    source?.focus({preventScroll:true});
    for(const item of position.containers)if(item.node.isConnected)item.node.scrollTo({top:item.top,left:item.left,behavior:'instant'});
    W.scrollTo({top:position.top,left:position.left,behavior:'instant'});
  }
  function edit(k,source){if(!actionEnabled(S.drafts.get(k)?.action))throw Error('This action is turned off in IN-Gauge settings.');if(editReadIssue())throw Error(editReadIssue());const op=S.drafts.get(k);if(!op)return;if(C.operationPeriodError(op,S.snapshot,activePeriod()))throw Error('This sale is outside the selected audit period.');captureEditPosition(source);S.editing=clone(op);if(S.editing.action==='edit'&&!S.editing.reconciliation&&C.duplicates(S.editing,S.snapshot.records.filter(r=>r.id!==S.editing.recordId),S.snapshot.products).length&&(!S.editing.recordReview||S.editing.recordReview.snapshotId!==S.snapshot.id))S.editing.recordReview=C.recordReview(S.editing,S.snapshot,activePeriod());applySellerPin(S.editing);paintEditor();}
  function editReadIssue(){
    if(S.busy||S.switching||S.uploading||restoring)return 'Wait for the current automation, hotel change or report upload to finish.';
    if(!S.snapshot?.complete||S.snapshot.invalidatedAt)return 'Refresh IN-Gauge records before reviewing changes. The previous read is incomplete or has been replaced.';
    if(!Number.isFinite(S.snapshot.fetchedAt)||S.snapshot.fetchedAt>Date.now()+60000||Date.now()-S.snapshot.fetchedAt>21600000)return 'This IN-Gauge read is more than 6 hours old or its time cannot be verified. Press Refresh IN-Gauge records, then review this entry again.';
    return '';
  }
  function recordAccess(id,action,{period=activePeriod(),scope=S.scope}={}){
    let reason='';const row=S.snapshot?.records.find(r=>r.id===String(id));
    if(!allowed())reason='An owner or manager must review changes.';
    else if(!actionEnabled(action))reason='This action is turned off. Enable it in IN-Gauge settings.';
    else if(editReadIssue())reason=editReadIssue();
    else if(!row)reason='This entry is no longer in the current read. Refresh IN-Gauge records.';
    else if(!C.sameBinding(S.snapshot.binding,S.binding)||S.snapshot.hotelId!==hotel()||row.propertyId!==S.binding?.propertyId||row.departmentId!==S.binding?.departmentId)reason='Select the correct hotel and refresh its IN-Gauge records.';
    else if(!C.withinPeriod(row.businessDate,period))reason='This posting is outside the selected audit period. Choose its dates to review it.';
    else if(!C.scopeAllows(scope,C.saleCategory(row)))reason='This entry is outside the selected sales filter. Choose Manual + automatic to include it.';
    else if(row.reportingOnly)reason='This is a rounded reporting view. Refresh the original IN-Gauge record before changing it.';
    else if(!['APPROVED','REVIEWED','PENDING','ERROR','DENIED'].includes(row.status))reason='This status needs its dedicated IN-Gauge adjustment workflow.';
    else if(action==='approve'&&row.status!=='PENDING')reason='Only a Pending request needs approval. This entry is already '+row.status+'.';
    else if(action==='approve'&&!S.snapshot.permissions?.canEdit)reason='Approval uses the edit form. This account also needs edit permission.';
    else if(action==='deny'&&row.status==='DENIED')reason='Already denied. No further denial is needed.';
    else if(!S.snapshot.permissions?.[({edit:'canEdit',deny:'canDeny',approve:'canApprove',delete:'canDelete'})[action]])reason='The connected IN-Gauge account does not have permission to '+action+' this entry.';
    return {allowed:!reason,reason};
  }
  function editRecord(id,action,source){const access=recordAccess(id,action);if(!access.allowed)throw Error(access.reason);const r=S.snapshot?.records.find(r=>r.id===String(id));if(!r)return;if(!inAuditDate(r.businessDate))throw Error('This sale was posted outside the selected audit period.');if(!inScopeRecord(r))throw Error('This record is outside the chosen audit mode.');S.cycleAt=Date.now();const saved=S.drafts.get('r-'+r.id),op=saved?.action===action&&!saved.completed&&saved.expected===C.fingerprint(r)?saved:draftFor(r,action);captureEditPosition(source);S.editing=clone(op);if(S.editing.action==='edit'&&!S.editing.reconciliation&&C.duplicates(S.editing,S.snapshot.records.filter(r=>r.id!==S.editing.recordId),S.snapshot.products).length&&(!S.editing.recordReview||S.editing.recordReview.snapshotId!==S.snapshot.id))S.editing.recordReview=C.recordReview(S.editing,S.snapshot,activePeriod());applySellerPin(S.editing);paintEditor();}
  // Use an ordinary searchable sheet: phone webviews can fail to open native select popups.
  let pickerSource=null,pickerReturn=null;
  function closePicker(){const sheet=el('igPicker');if(sheet)sheet.hidden=true;const back=pickerReturn;if(back)back.setAttribute('aria-expanded','false');pickerSource=null;pickerReturn=null;if(back?.isConnected)back.focus({preventScroll:true});}
  function pickerRows(query=''){
    const root=el('igPickerOptions');if(!root||!pickerSource)return;
    const options=[...pickerSource.options].filter(o=>!o.disabled&&o.value&&o.textContent.toLowerCase().includes(query.toLowerCase()));
    root.innerHTML=options.length?options.map(o=>`<button type="button" role="option" aria-selected="${o.selected}" data-ig-pick-value="${E(o.value)}"><span>${E(o.textContent)}</span><b aria-hidden="true">${o.selected?'✓':''}</b></button>`).join(''):'<p class="iga-hint">No matching options. Try another name.</p>';
  }
  function openPicker(source,button){
    if(source.disabled)return;pickerSource=source;pickerReturn=button;
    let sheet=el('igPicker');if(!sheet){sheet=D.createElement('div');sheet.id='igPicker';sheet.className='iga-overlay iga-picker-overlay';sheet.hidden=true;D.body.appendChild(sheet);
      sheet.addEventListener('click',e=>{if(e.target===sheet||e.target.closest('[data-ig-picker-close]'))closePicker();const row=e.target.closest('[data-ig-pick-value]');if(!row||!pickerSource)return;const source=pickerSource;source.value=row.dataset.igPickValue;source.dispatchEvent(new Event('change',{bubbles:true}));refreshPickers(source.parentNode);closePicker();});
      sheet.addEventListener('input',e=>{if(e.target.id==='igPickerSearch')pickerRows(e.target.value);});
      sheet.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePicker();}if(['ArrowDown','ArrowUp'].includes(e.key)){const items=[...sheet.querySelectorAll('[data-ig-pick-value]')];if(!items.length)return;e.preventDefault();const i=items.indexOf(D.activeElement);items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}if(e.key==='Tab'){const items=[...sheet.querySelectorAll('button,input')],first=items[0],last=items.at(-1);if(e.shiftKey&&D.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&D.activeElement===last){e.preventDefault();first.focus();}}});
    }
    const title=source.closest('label')?.firstChild?.textContent?.trim()||'Choose an option';
    sheet.innerHTML=`<section class="iga-editor iga-picker" role="dialog" aria-modal="true" aria-labelledby="igPickerTitle"><header><h2 id="igPickerTitle">${E(title)}</h2><button type="button" data-ig-picker-close aria-label="Close choices">×</button></header><div class="iga-picker-search"><label for="igPickerSearch">Search ${E(title.toLowerCase())}</label><input id="igPickerSearch" type="search" autocomplete="off" placeholder="Type a name…"></div><div id="igPickerOptions" role="listbox" aria-labelledby="igPickerTitle"></div></section>`;
    sheet.hidden=false;button.setAttribute('aria-expanded','true');pickerRows();sheet.querySelector('[data-ig-picker-close]').focus({preventScroll:true});
  }
  function refreshPickers(root){
    if(!root)return;for(const source of root.querySelectorAll('select')){
      let button=source.nextElementSibling;if(!button?.classList.contains('iga-choice')){button=D.createElement('button');button.type='button';button.className='iga-choice';button.setAttribute('aria-haspopup','dialog');button.addEventListener('click',()=>openPicker(source,button));source.after(button);source.classList.add('iga-native-select');source.tabIndex=-1;source.setAttribute('aria-hidden','true');source.addEventListener('change',()=>refreshPickers(source.parentNode));}
      button.setAttribute('aria-label',(source.closest('label')?.firstChild?.textContent?.trim()||'Choose')+': '+(source.selectedOptions[0]?.textContent||'Choose…'));button.disabled=source.disabled;button.setAttribute('aria-expanded',String(pickerSource===source));button.innerHTML=`<span>${E(source.selectedOptions[0]?.textContent||'Choose…')}</span><b aria-hidden="true">⌄</b>`;
    }
  }
  function option(values,selected,label){return values.map(p=>`<option value="${E(p.id)}" ${p.id===selected?'selected':''}>${E(label(p))}</option>`).join('');}
  function moneyCase(caseKey,context){
    if(!W.InGaugeReconciliation||!context)throw Error('Refresh the monthly comparison to load its evidence.');
    if(S.busy||S.switching||S.uploading||restoring||!S.snapshot?.complete||S.snapshot.invalidatedAt||Date.now()-S.snapshot.fetchedAt>21600000)throw Error('Wait for the current run and refresh the live records before reviewing corrections.');
    if(context.snapshot!==S.snapshot||context.result?.snapshotId!==S.snapshot.id||!C.sameBinding(context.result.binding,S.binding))throw Error('The hotel or snapshot changed. Refresh the monthly comparison.');
    const source=S.independent?S.reports.journal:W.ManualUpsells?.state.data.journal,reservations=S.independent?S.reports.reservations:W.ManualUpsells?.state.data.reservations;
    if(source?.rows!==context.journal||reservations?.rows!==context.reservations)throw Error('The source reports changed. Refresh the monthly comparison.');
    const fresh=W.InGaugeReconciliation.analyse(context),item=fresh.cases.find(c=>c.key===caseKey);if(!fresh.ready||!item)throw Error(fresh.reason||'This difference changed. Review the fresh comparison.');
    return item;
  }
  function reviewMoneyDifference(caseKey,choice={},context){
    let item=moneyCase(caseKey,context);
    if(item.kind==='booking'&&choice.sourceSignature===undefined){chooseMoneyBooking(caseKey,context);if(choice.confirmation){el('igBookingConfirmation').value=choice.confirmation;lookupMoneyBooking();}return {bookingRequired:true};}
    if(choice.sourceSignature!==undefined){const result=W.InGaugeReconciliation.resolveBooking(context,caseKey,choice);if(result.settled)return result;item=result.item;}
    const nextPeriod=context.period,mode=context.scope||'all';
    if(!C.withinPeriod(nextPeriod.from,activePeriod())||!C.withinPeriod(nextPeriod.to,activePeriod()))throw Error('This difference is outside the selected posting dates. Choose that audit period explicitly to review it.');
    if(S.scope!==mode&&S.selected.size)throw Error('Finish or unselect your saved changes before reviewing a different audit mode.');if(S.scope!==mode)setScope(mode);
    let op=W.InGaugeReconciliation.proposal(item,S.snapshot,nextPeriod,choice,Object.values(aliases()));
    const prior=S.drafts.get(op.key);if(prior&&!prior.completed&&S.selected.has(op.key)){
      if(C.stable((prior.reconciliation?.journalIds||[]).slice().sort())!==C.stable((op.reconciliation?.journalIds||[]).slice().sort()))throw Error('This record is already selected for another Opera posting. Unselect it and review the related postings together; one charge must not replace another.');
      if(prior.action!==op.action||C.stable({...prior.values,unitCents:0,totalCents:0})!==C.stable({...op.values,unitCents:0,totalCents:0}))throw Error('This record already has a different saved edit. Review or unselect that edit first.');
      op={...op,contributorId:prior.contributorId,reason:prior.reason||op.reason,requireAssignment:prior.requireAssignment,assignmentReviewed:false,assignmentContributorId:'',sellerCredit:prior.sellerCredit||op.sellerCredit,evidence:op.evidence+' · Earlier saved edit: '+prior.evidence};
    }
    captureEditPosition(el('igMonthlyTally'));S.editing=op;applySellerPin(op);paintEditor();
    return {opened:true};
  }
  let bookingSession=null;
  function closeBooking(restore=true){const focus=bookingSession?.returnFocus,modal=el('igBookingReview');if(modal)modal.hidden=true;bookingSession=null;if(restore&&focus?.isConnected)focus.focus({preventScroll:true});}
  function chooseMoneyBooking(caseKey,context){
    if(!allowed())throw Error('Your role cannot prepare IN-Gauge corrections.');
    const item=moneyCase(caseKey,context);if(!item.canChooseBooking)throw Error('This entry needs its existing billing review.');
    closeBooking();const post=item.posts[0];bookingSession={caseKey,context,item,details:null,returnFocus:D.activeElement};
    let modal=el('igBookingReview');if(!modal){modal=D.createElement('div');modal.id='igBookingReview';modal.className='iga-overlay';D.body.appendChild(modal);
      modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-ig-booking-close]'))closeBooking();else if(e.target.closest('[data-ig-booking-lookup]'))lookupMoneyBooking();else if(e.target.closest('[data-ig-booking-continue]'))continueMoneyBooking();});
      modal.addEventListener('input',e=>{if(e.target.id==='igBookingConfirmation'){if(bookingSession)bookingSession.details=null;el('igBookingResult').innerHTML='';el('igBookingContinue').disabled=true;}else if(['igBookingArrival','igBookingDeparture'].includes(e.target.id)||e.target.matches('[data-ig-related-posting]')){const check=el('igBookingVerified');if(check)check.checked=false;}});
      modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeBooking();}else if(e.key==='Enter'&&e.target.id==='igBookingConfirmation'){e.preventDefault();lookupMoneyBooking();}else if(e.key==='Tab'){const nodes=[...modal.querySelectorAll('button,input')].filter(n=>!n.disabled&&n.getClientRects().length),first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&D.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&D.activeElement===last){e.preventDefault();first?.focus();}}});
    }
    modal.innerHTML=`<section class="iga-editor iga-booking-editor" role="dialog" aria-modal="true" aria-labelledby="igBookingTitle"><header><div><span class="iga-eyebrow">${post.automatic?'Automatic package':'Manual sale · already posted in Opera'}</span><h2 id="igBookingTitle">Enter the booking confirmation</h2><p>${E(item.product)} · ${E(S.snapshot.settings.currency)} ${money(post.cents)} · Posted ${E(post.day)}</p></div><button type="button" data-ig-booking-close aria-label="Close booking check">×</button></header><div class="iga-editor-body"><div class="iga-before"><b>${E(post.guest)}</b><p>Room ${E(post.room)} · Opera #${E(post.id)} · Code ${E(post.code)}</p><p>${E(post.note)}</p></div><p class="iga-hint">The confirmation links this posting to the reservation. Its Opera posting date remains ${E(post.day)}; the stay dates can be different.</p><label class="iga-booking-number">Confirmation number<input id="igBookingConfirmation" type="text" inputmode="numeric" autocomplete="off" maxlength="24" placeholder="Enter the confirmation from Opera"></label><button type="button" class="btn" data-ig-booking-lookup>Check booking</button><div id="igBookingResult" aria-live="polite"></div><p id="igBookingError" class="iga-error" role="alert"></p><footer><button type="button" class="btn" data-ig-booking-close>Cancel</button><button type="button" class="btn gold" id="igBookingContinue" data-ig-booking-continue disabled>Review proposed fix</button></footer></div></section>`;
    modal.hidden=false;el('igBookingConfirmation').focus({preventScroll:true});
  }
  function lookupMoneyBooking(){
    const session=bookingSession;if(!session)return;
    try{moneyCase(session.caseKey,session.context);const details=W.InGaugeReconciliation.bookingDetails(session.context,session.caseKey,el('igBookingConfirmation').value);session.details=details;el('igBookingError').textContent='';
      el('igBookingResult').innerHTML=`<section class="iga-booking-result"><b>Confirmation ${E(details.confirmation)}</b><p>${E(details.source)}${details.arrival?' · '+E(details.arrival)+' → '+E(details.departure):''}</p>${details.warnings.map(w=>'<p class="iga-hint">'+E(w)+'</p>').join('')}${details.records.length?'<p><b>Already in IN-Gauge</b></p>'+details.records.map(r=>'<p>#'+E(r.id)+' · '+E(r.product)+' · '+E(r.status)+' · '+E(r.day)+' · '+E(r.seller||'Unassigned')+' · '+E(S.snapshot.settings.currency)+' '+money(r.cents)+'</p>').join(''):'<p>No existing IN-Gauge entries found for this confirmation in the loaded snapshot.</p>'}${details.relatedPostings?.length?'<fieldset class="iga-related-postings"><legend>Other postings for this guest and day</legend><p>Tick only the charges you verified belong to this same confirmation. They will be reviewed together, preserving each transaction.</p>'+details.relatedPostings.map(p=>'<label class="iga-confirm"><input type="checkbox" data-ig-related-posting="'+E(p.id)+'"><span>Opera #'+E(p.id)+' · '+E(S.snapshot.settings.currency)+' '+money(p.cents)+'<br>'+E(p.note)+'</span></label>').join('')+'</fieldset>':''}${details.needsStay?'<div class="iga-fields"><label>Actual arrival<input type="date" id="igBookingArrival"></label><label>Actual departure<input type="date" id="igBookingDeparture"></label></div>':''}<label class="iga-confirm"><input type="checkbox" id="igBookingVerified"><span>I checked in Opera that this posting belongs to confirmation ${E(details.confirmation)} for ${E(details.post.guest)}.</span></label></section>`;
      el('igBookingContinue').disabled=false;
    }catch(error){session.details=null;el('igBookingResult').innerHTML='';el('igBookingContinue').disabled=true;el('igBookingError').textContent=error.message;}
  }
  async function continueMoneyBooking(){
    const session=bookingSession;if(!session?.details)return;
    const button=el('igBookingContinue');if(button.disabled)return;button.disabled=true;
    try{const choice={confirmation:el('igBookingConfirmation').value,bookingVerified:!!el('igBookingVerified')?.checked,sourceSignature:session.details.sourceSignature,additionalTransactions:[...el('igBookingReview').querySelectorAll('[data-ig-related-posting]:checked')].map(n=>n.dataset.igRelatedPosting),arrival:el('igBookingArrival')?.value||session.details.arrival,departure:el('igBookingDeparture')?.value||session.details.departure};
      moneyCase(session.caseKey,session.context);const prepared=W.InGaugeReconciliation.resolveBooking(session.context,session.caseKey,choice);await saveBookingLinks(prepared.proofs||[prepared.proof],session.context);
      if(bookingSession!==session)return;
      if(prepared.settled){closeBooking(false);render();notify('Confirmation matched · the existing IN-Gauge amount already agrees. No financial change needed.','ok');return;}
      const result=reviewMoneyDifference(session.caseKey,choice,session.context);closeBooking(false);
    }catch(error){el('igBookingError').textContent=error.message;}
    finally{if(button.isConnected)button.disabled=false;}
  }
  async function matchBookings(context,picks,progress){
    if(!allowed())throw Error('Your role cannot prepare IN-Gauge corrections.');
    moneyCase(picks?.[0]?.caseKey,context);
    const {proofs,failed}=await W.InGaugeReconciliation.bulkProofs(context,picks||[],progress);
    const known=S.targetContext?.bookingLinks||{},fresh=proofs.filter(x=>!known[x.transaction]);
    if(progress)progress(picks.length,picks.length,'Saving');
    if(fresh.length)await saveBookingLinks(fresh,context);
    return {saved:fresh.length,skipped:proofs.length-fresh.length,failed};
  }
  async function saveBookingLinks(proofs,context){
    if(!allowed()||!db())throw Error('Connect as an owner or manager to save the confirmation for future comparisons.');
    const ref=db(),hid=hotel(),snapshot=S.snapshot,binding=C.binding(S.binding),key=S.targetKey||await targetKey(binding),links={};
    if(context.snapshot!==snapshot)throw Error('The snapshot changed. Check the confirmation again.');
    for(const p of proofs){if(!p||p.verified!==true||p.snapshotId!==snapshot.id||!C.sameBinding(p.binding,binding)||!/^\d+$/.test(p.transaction))throw Error('Recheck the confirmation against this Opera posting.');links[p.transaction]={...p,hotelId:hid,at:Date.now(),by:profile()?.name||''};}
    await ref.child('ingauge/targets/'+key+'/auditContext/bookingLinks').update(links);
    if(ref!==db()||hid!==hotel()||snapshot!==S.snapshot||!C.sameBinding(binding,S.binding))throw Error('The hotel or snapshot changed. Refresh the comparison.');
    S.targetContext={...S.targetContext,bookingLinks:{...S.targetContext.bookingLinks,...links}};
  }
  async function deleteBookingLink(tx){
    if(!allowed()||!db()||S.busy||S.switching||S.uploading||restoring)throw Error('Connect as an owner or manager and finish the current run before deleting a learned rule.');
    if(!/^\d+$/.test(String(tx)))throw Error('This learned rule has no valid ID.');
    const ref=db(),hid=hotel(),binding=C.binding(S.binding),uid=W.firebase.auth().currentUser?.uid,original=S.targetContext?.bookingLinks?.[tx],key=S.targetKey||await targetKey(binding);
    const current=()=>allowed()&&db()===ref&&hotel()===hid&&uid===W.firebase.auth().currentUser?.uid&&C.sameBinding(binding,S.binding)&&(!S.targetKey||S.targetKey===key)&&!S.busy&&!S.switching&&!S.uploading&&!restoring;
    if(!current())throw Error('The hotel or account changed. Reopen the learned choices.');
    const node=ref.child('ingauge/targets/'+key+'/auditContext/bookingLinks/'+tx);if(!node.transaction)throw Error('Reconnect before deleting this shared choice.');
    const result=await node.transaction(value=>current()&&C.stable(value)===C.stable(original)?null:undefined);
    if(!result.committed)throw Error('This choice changed on another device. Refresh before deleting it.');
    if(!current())throw Error('The choice was deleted for the previous hotel. Reopen that hotel to see the result.');
    const next={...(S.targetContext?.bookingLinks||{})};delete next[tx];S.targetContext={...S.targetContext,bookingLinks:next};invalidate();notify('Learned choice deleted. Refreshing the booking check.','ok');
  }
  function reviewMonthlyRecord(id,action,context,source){
    if(!allowed()||!['edit','deny'].includes(action))throw Error('An owner or manager must review this existing entry.');
    if(!context||context.snapshot!==S.snapshot||context.result?.snapshotId!==S.snapshot?.id||!C.sameBinding(context.result.binding,S.binding))throw Error('Refresh this monthly comparison before editing its entries.');
    const journal=S.independent?S.reports?.journal:W.ManualUpsells?.state.data.journal,reservations=S.independent?S.reports?.reservations:W.ManualUpsells?.state.data.reservations;
    if(journal?.rows!==context.journal||reservations?.rows!==context.reservations)throw Error('The source reports changed. Refresh Monthly Check.');
    const row=S.snapshot.records.find(r=>r.id===String(id));if(!row||!C.withinPeriod(row.businessDate,context.period)||!C.scopeAllows(context.scope,C.saleCategory(row)))throw Error('This entry is outside the monthly comparison.');
    if(S.scope!==context.scope){if(S.selected.size)throw Error('Apply or unselect the saved changes before changing the audit mode.');setScope(context.scope);}
    editRecord(id,action,source);S.editing.source='Monthly check';if(action==='edit'){const group=W.MonthlyTally?.roomLedger(el('igMonthlyTally')?._mtComparison,S).find(g=>g.suggestions[row.id]),suggestion=group?.suggestions[row.id];if(suggestion&&!S.selected.has(S.editing.key)){S.editing.values.unitCents=S.editing.values.totalCents=suggestion.cents;S.editing.evidence+=' · Opera charge '+suggestion.transaction+' is '+S.snapshot.settings.currency+' '+money(suggestion.cents)+'; the other room charge already matches.';}}S.editing.monthlyReview={snapshotId:S.snapshot.id,binding:C.binding(S.binding),period:{...context.period}};S.editing.recordReview=C.recordReview(S.editing,S.snapshot,activePeriod());paintEditor();
  }
  let pkgDenySession=null;
  function closePkgDeny(restore=true){const focus=pkgDenySession?.returnFocus,modal=el('igPkgDeny');if(modal)modal.hidden=true;pkgDenySession=null;if(restore&&focus?.isConnected)focus.focus({preventScroll:true});}
  function pkgDenyCount(){const modal=el('igPkgDeny'),session=pkgDenySession;if(!modal||!session)return;const ids=[...modal.querySelectorAll('[data-pkgdeny-record]:checked')].map(n=>n.dataset.pkgdenyRecord),total=ids.reduce((n,id)=>n+(session.rows.find(m=>m.id===id)?.cents||0),0);modal.querySelector('#igPkgDenyCount').textContent=ids.length+' of '+session.rows.length+' selected';modal.querySelector('#igPkgDenyTotal').textContent=money(total,S.snapshot.settings.currency);modal.querySelector('[data-ig-pkgdeny-apply]').textContent='Select '+ids.length+' denial'+(ids.length===1?'':'s');}
  // Review one journal sub-line's matching IN-Gauge entries and stage their denial as one reviewed
  // batch. Nothing is sent here: the batch lands in the normal selection and needs his Apply tap.
  function reviewPackageDenials(lineKey,source){
    if(!allowed()||!actionEnabled('deny'))throw Error('An owner or manager must review these denials.');
    if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run, hotel change or upload.');
    const root=el('igMonthlyTally'),context=root?._mtMoney,comparison=root?._mtComparison;
    if(!context||!comparison||context.snapshot!==S.snapshot||context.result?.snapshotId!==S.snapshot?.id||!C.sameBinding(context.result?.binding,S.binding))throw Error('Refresh this monthly comparison before denying its entries.');
    const journal=S.independent?S.reports?.journal:W.ManualUpsells?.state.data.journal,reservations=S.independent?S.reports?.reservations:W.ManualUpsells?.state.data.reservations;
    if(journal?.rows!==context.journal||reservations?.rows!==context.reservations)throw Error('The source reports changed. Refresh Monthly Check.');
    if(context.coverageVerified!==true){if(comparison&&!comparison.snapshotReady)throw Error('The comparison is still Provisional: the IN-Gauge read does not cover the whole selected period yet. Close this panel and tap Compare my reports at the top of the page; when the Provisional line clears, tap Deny again.');throw Error('Confirm the journal covers this hotel and the whole period first. Unsupported entries can only be denied with full coverage.');}
    if(!W.InGaugeReconciliation?.packageDenyMatches)throw Error('Refresh HotelOps to load the package denial review.');
    const matches=W.InGaugeReconciliation.packageDenyMatches({...context,bookingLinks:S.targetContext?.bookingLinks||{}},comparison,lineKey),line=matches.line;
    if(!line)throw Error('This line is no longer in the comparison. Refresh Monthly Check.');
    const label=line.pkg||(line.manual?'Manual postings':line.label||line.code),currency=S.snapshot.settings.currency,all=[...matches.exact,...matches.ambiguous];
    if(!all.length)throw Error('No approved, reviewed or pending IN-Gauge entries match the '+label+' postings under code '+line.code+'.');
    const capacity=Math.max(0,100-S.selected.size),rows=all.map(m=>({...m,access:recordAccess(m.id,'deny',{period:context.period,scope:context.scope}),already:S.selected.has('r-'+m.id)&&S.drafts.get('r-'+m.id)?.action==='deny'}));
    let pre=0;for(const m of rows)m.pre=m.access.allowed&&!m.already&&!m.why&&pre++<capacity;
    const prefill=line.pkg?'Rate-included package '+line.pkg+', posted automatically with the booking - not a sold upsell.':'Imported under code '+line.code+' by mistake - not a sold upsell.';
    pkgDenySession={lineKey,line,label,rows,returnFocus:D.activeElement};
    let modal=el('igPkgDeny');
    if(!modal){modal=D.createElement('div');modal.id='igPkgDeny';modal.className='iga-overlay';D.body.appendChild(modal);
      modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-ig-pkgdeny-close]'))closePkgDeny();else if(e.target.closest('[data-ig-pkgdeny-apply]'))selectPackageDenials();});
      modal.addEventListener('change',e=>{if(e.target.matches('[data-pkgdeny-record]'))pkgDenyCount();});
      modal.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closePkgDeny();}});
    }
    const rowHtml=m=>{const blocked=!m.access.allowed&&!m.already,tag=m.already?'Already selected for denial':blocked?'Blocked: '+m.access.reason:m.why?'Check first: '+m.why:'';return `<label class="iga-confirm igp-row${tag&&!m.why?' igp-off':''}"><input type="checkbox" data-pkgdeny-record="${E(m.id)}" ${m.pre?'checked':''} ${m.already||blocked?'disabled':''}><span><b>${money(m.cents,currency)}</b> · ${E(m.product||'Sale')} · ${E(m.seller||'Unassigned')}<small>Confirmation ${E(m.confirmation)} · ${E(m.day)}${m.room?' · Room '+E(m.room):''} · #${E(m.id)} · ${E(m.status)}${m.postings?.length?' · Opera '+m.postings.map(p=>'#'+E(p.id)).join(', '):''}${m.via?' · matched by '+E(m.via):''}${tag?' · '+E(tag):''}</small></span></label>`;};
    const exact=rows.filter(m=>!m.why),uncertain=rows.filter(m=>m.why);
    modal.innerHTML=`<section class="iga-editor iga-pkgdeny-editor" role="dialog" aria-modal="true" aria-labelledby="igPkgDenyTitle"><header><div><span class="iga-eyebrow">Package line · code ${E(line.code)}</span><h2 id="igPkgDenyTitle">Deny ${E(label)} entries</h2><p>${rows.length} IN-Gauge entr${rows.length===1?'y matches':'ies match'} these journal postings · ${money(rows.reduce((n,m)=>n+m.cents,0),currency)}</p></div><button type="button" data-ig-pkgdeny-close aria-label="Close">×</button></header><div class="iga-editor-body"><p class="iga-hint">Tick only the entries you verified against the Opera bill. They join your selection here; nothing is sent to IN-Gauge until you tap Apply in Review &amp; apply.${rows.length>capacity?' The next run takes up to 100 changes'+(S.selected.size?' minus your current selection':'')+'; the rest wait for the following batch.':''}</p><label class="igp-reason">Denial reason<textarea id="igPkgDenyReason" rows="2">${E(prefill)}</textarea></label><h5>${exact.length?'Matched entries':'No exact matches'}</h5><div class="igp-list">${exact.map(rowHtml).join('')||'<p class="iga-hint">Every match needs a manual check; see below.</p>'}</div>${uncertain.length?`<h5>Needs a manual check</h5><div class="igp-list">${uncertain.map(rowHtml).join('')}</div>`:''}<div class="igp-sum"><span id="igPkgDenyCount"></span><span id="igPkgDenyTotal"></span></div><p id="igPkgDenyError" class="iga-error" role="alert"></p><footer><button type="button" class="btn" data-ig-pkgdeny-close>Cancel</button><button type="button" class="btn gold" data-ig-pkgdeny-apply>Select denials</button></footer></div></section>`;
    modal.hidden=false;pkgDenyCount();modal.querySelector('#igPkgDenyReason')?.focus({preventScroll:true});
  }
  function selectPackageDenials(){
    const session=pkgDenySession;if(!session)return;
    try{
      const modal=el('igPkgDeny'),ids=[...modal.querySelectorAll('[data-pkgdeny-record]:checked')].map(n=>n.dataset.pkgdenyRecord);
      if(!ids.length)throw Error('Tick at least one entry to deny.');
      if(ids.length+S.selected.size>100)throw Error('The next run takes up to 100 changes. Untick some entries or apply the current selection first.');
      const root=el('igMonthlyTally'),context=root?._mtMoney;
      if(!context||context.snapshot!==S.snapshot||context.coverageVerified!==true)throw Error('Refresh this monthly comparison before selecting.');
      if(S.scope!==context.scope){if(S.selected.size)throw Error('Apply or unselect the saved changes before changing the audit mode.');setScope(context.scope);}
      const reason=(modal.querySelector('#igPkgDenyReason')?.value||'').trim(),byId=new Map(session.rows.map(m=>[m.id,m]));
      const ops=ids.map(id=>{
        const m=byId.get(id);if(!m)throw Error('Refresh this list before selecting.');
        const access=recordAccess(id,'deny',{period:context.period,scope:context.scope});if(!access.allowed)throw Error(access.reason);
        if(S.selected.has('r-'+id))throw Error('Entry #'+id+' is already selected. Unselect it there first.');
        const op=W.InGaugeReconciliation.proposal({kind:'ingauge-only',canReview:true,coverageVerified:true,key:'pkgdeny-'+id,posts:[],records:[{id:String(id)}],reason:'',how:'',family:session.line.family||''},S.snapshot,context.period,{recordId:id},Object.values(aliases()));
        op.reason=reason;op.source='Package line deny';op.reconciliation.reviewed=true;
        op.evidence='Package line '+session.label+' under code '+session.line.code+' · matched by '+(m.via||'a manual tick after the shown warning')+(m.postings?.length?' · Opera '+m.postings.map(p=>'#'+p.id+(p.day?' '+p.day:'')).join(', '):'')+' · Denied together with '+(ids.length-1)+' related entr'+(ids.length===2?'y':'ies')+'.';
        return op;
      });
      C.validatePlan({schema:2,mode:'apply',hotelId:hotel(),binding:S.binding,snapshotId:S.snapshot.id,scope:S.scope,period:activePeriod(),operations:[...[...S.selected].map(k=>S.drafts.get(k)).filter(Boolean),...ops]},S.snapshot);
      for(const op of ops){S.drafts.set(op.key,op);S.selected.add(op.key);}
      S.analysisDone=true;S.analysisScope=S.scope;S.cycleAt=Date.now();invalidate();const count=ops.length;closePkgDeny(false);notify(count+' denial'+(count===1?'':'s')+' selected · review and apply this batch','ok');showReviewSelection();
    }catch(error){const n=el('igPkgDenyError');if(n)n.textContent=error.message;}
  }
  function editSelectedChange(key,source){if(!S.selected.has(key))throw Error('This change is no longer selected. Review its remaining case.');edit(key,source);}
  function unselectChange(key){if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run or report upload before changing your selection.');if(!S.selected.delete(key))return;invalidate();renderProposals();renderControls();notify('Unselected · no change was sent to IN-Gauge','ok');}
  function operaReportContext({automatic=false}={}){
    if(!allowed()||!db()||!W.firebase?.auth?.().currentUser?.uid)throw Error('Sign in as an owner or manager to collect audit reports.');
    if(!S.binding)throw Error('Connect the IN-Gauge hotel first.');
    if(S.busy||S.switching||S.uploading||restoring||S.editing||!automatic&&S.selected.size)throw Error('Finish the current run or edit, and apply or unselect reviewed changes before collecting new reports.');
    if(!C.day(S.from)||!C.day(S.to)||S.from>S.to)throw Error('Choose the audit report dates first.');
    const mapping=C.journalMapping(W.InGaugeSettings?.journal?.(S)||{breakfastCode:'2090'}),codes=Object.keys(mapping).filter(code=>mapping[code]!=='exclude');
    if(!codes.length)throw Error('Keep at least one Opera transaction code in Packages and Opera codes.');
    return {schema:1,uid:W.firebase.auth().currentUser.uid,hotel:hotel(),binding:C.binding(S.binding),period:activePeriod(),codes,journalAmountBasis:W.InGaugeSettings?.journal?.(S)?.journalAmountBasis||'NET'};
  }
  function operaReportIssue(expected){
    try{const current=operaReportContext({automatic:!!expected?.automationId});if(!expected||expected.schema!==1||current.uid!==expected.uid||current.hotel!==expected.hotel||current.journalAmountBasis!==(expected.journalAmountBasis||'NET')||!C.sameBinding(current.binding,expected.binding)||C.stable(current.period)!==C.stable(expected.period)||C.stable(current.codes)!==C.stable(expected.codes))return 'The hotel, dates, account or kept codes changed. Start Get reports from Opera again from the current Package Audit.';return '';}catch(error){return error.message;}
  }
  function renderOperaReports(){const node=el('igOperaReportSource');if(!node)return;node.hidden=!W.OperaAuditBridge;if(W.OperaAuditBridge)node.innerHTML=W.OperaAuditBridge.card(S,S.busy||S.switching||S.uploading||restoring||!allowed());}
  function easyGuard(){
    if(!W.firebase?.auth?.().currentUser?.uid)throw Error('Sign in to HotelOps before reviewing these changes.');
    if(!allowed())throw Error('An owner or manager must review these changes.');
    if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run, hotel change or upload.');
    const snap=S.snapshot;
    if(!snap?.complete||snap.invalidatedAt||!snap.pagination?.verified||snap.pagination.total!==snap.records.length||snap.pagination.read!==snap.records.length||!C.sameBinding(snap.binding,S.binding)||snap.hotelId!==hotel()||!Number.isFinite(snap.fetchedAt)||snap.fetchedAt>Date.now()+60000||Date.now()-snap.fetchedAt>21600000)throw Error('Compare or refresh this hotel’s live IN-Gauge records first.');
  }
  async function readSellerRules(){
    easyGuard();const binding=S.binding,snapshot=S.snapshot,ref=db(),hid=hotel(),uid=W.firebase?.auth?.().currentUser?.uid;
    const key=S.targetKey||await targetKey(binding);
    if(S.snapshot!==snapshot||!C.sameBinding(binding,S.binding))throw Error('The hotel changed. Reopen seller rules.');
    if(ref){const value=(await ref.child('ingauge/targets/'+key+'/auditContext/sellerRules').once('value')).val();if(hotel()!==hid||db()!==ref||S.snapshot!==snapshot||!C.sameBinding(binding,S.binding)||uid!==W.firebase?.auth?.().currentUser?.uid)throw Error('The hotel or account changed. Reopen seller rules.');S.targetContext.sellerRules=W.InGaugeSellerRules.document(value,binding);}
    return W.InGaugeSellerRules.document(S.targetContext.sellerRules,S.binding);
  }
  async function saveSellerRules(next,baseline){
    easyGuard();if(S.selected.size)throw Error('Apply or unselect your saved changes before changing seller rules.');
    const ref=db(),binding=S.binding,hid=hotel(),uid=W.firebase?.auth?.().currentUser?.uid,snapshot=S.snapshot;
    if(!ref||!uid||navigator.onLine===false)throw Error('Connect to HotelOps before saving shared seller rules.');
    const R=W.InGaugeSellerRules,doc=R.document(next,binding),key=S.targetKey||await targetKey(binding),node=ref.child('ingauge/targets/'+key+'/auditContext/sellerRules');
    const current=()=>hotel()===hid&&allowed()&&db()===ref&&S.snapshot===snapshot&&C.sameBinding(binding,S.binding)&&uid===W.firebase?.auth?.().currentUser?.uid&&!S.busy&&!S.switching&&!S.uploading&&!S.selected.size;
    if(!current())throw Error('The hotel or account changed. Reopen seller rules.');
    if(typeof node.transaction!=='function')throw Error('Reconnect to safely save shared seller rules.');
    let result;const keep=()=>{};node.on?.('value',keep);
    try{
      const latest=(await node.once('value')).val();if(!current()||C.stable(R.document(latest,binding))!==C.stable(R.document(baseline,binding)))throw Error('The rules changed on another device or your hotel changed. Reload the latest rules before saving.');
      result=await node.transaction(value=>{if(!current())return;try{return C.stable(R.document(value,binding))===C.stable(R.document(baseline,binding))?doc:undefined;}catch(_){return;}});
    }finally{node.off?.('value',keep);}
    if(!result.committed)throw Error('The rules changed on another device or your hotel changed. Reload the latest rules before saving.');
    if(!current())throw Error('The rule was saved for the previous hotel. Reopen that hotel to see it.');
    S.targetContext.sellerRules=doc;invalidate();renderControls();return doc;
  }
  function ruleOperation(op,doc,resolver){
    if(!W.InGaugeSellerRules||!['add','edit','approve'].includes(op.action))return op;
    if(op.assignmentReviewed||op.recordReview?.reviewed||op.reconciliation?.reviewed)return op;
    const before=S.snapshot.records.find(r=>r.id===op.recordId),source=before||{contributorId:op.contributorId,productId:op.productId,seller:S.snapshot.contributors.find(p=>p.id===op.contributorId)?.name};
    const match=(resolver||W.InGaugeSellerRules.compile(S.snapshot,doc)).match(source);if(!match)return op;
    if(match.issue)throw Error(match.issue);
    if(before&&match.to.id===before.contributorId)return op;
    const pin=W.InGaugeSellerPins?.find(sellerPins(),op,S.snapshot),skipped=pin?.skip||Object.values(sellerPins()).some(p=>p?.skip&&W.InGaugeSellerPins?.applicable(p,S.binding)&&String(p.confirmation)===String(op.confirmation)&&String(p.productId)===String(op.productId));
    if(skipped)throw Error('This booking/package is excluded in Package Audit. Review its Skip choice individually.');
    if(pin?.seller){const who=W.InGaugeSellerPins.owner(pin,S.snapshot,Object.values(aliases()));if(who.person?.id!==match.to.id)throw Error('A fixed seller conflicts with this replacement rule. Review or unfreeze this sale individually.');}
    if(op.action==='approve'){op.action='edit';op.statusAfter='APPROVED';}
    op.contributorId=String(match.to.id);op.reason=[op.reason,match.reason].filter(Boolean).join(' · ');op.evidence+=' · '+match.reason;op.sellerRule={id:match.rule.id,fromId:match.rule.fromId,toId:match.rule.toId};
    if(op.requireAssignment){op.assignmentReviewed=true;op.assignmentContributorId=op.contributorId;}
    return op;
  }
  function easyStateToken(){
    const data=S.independent?S.reports:W.ManualUpsells?.state.data||{},context=el('igMonthlyTally')?._mtMoney;
    return C.stable({uid:W.firebase?.auth?.().currentUser?.uid,hotel:hotel(),binding:S.binding,snapshot:S.snapshot,period:activePeriod(),scope:S.scope,preferences:preferences(),codes:W.InGaugeSettings?.journal?.(S),context:context?.signature||'',journal:data.journal?.rows,reservations:data.reservations?.rows,rules:S.targetContext.sellerRules,pins:sellerPins(),selected:[...S.selected],drafts:[...S.drafts.values()],fresh:Date.now()-S.snapshot.fetchedAt<=21600000});
  }
  async function openSellerTransfer(button,prefill){
    if(!W.InGaugeEasyUI?.transfer)throw Error('Refresh HotelOps to load Move upsells.');
    if(!prefill||!C.day(prefill.from)||!C.day(prefill.to)||prefill.from>prefill.to)throw Error('Choose the sale dates to move first.');
    const covers=snap=>snap?.complete&&!snap.invalidatedAt&&C.sameBinding(snap.binding,S.binding)&&C.withinPeriod(prefill.from,{from:snap.from,to:snap.to})&&C.withinPeriod(prefill.to,{from:snap.from,to:snap.to});
    if(!covers(S.snapshot)){
      const source=W.InGaugeOverview?.source?.(S);
      if(!covers(source))throw Error('Refresh IN-Gauge to load the live records covering these sales first.');
      if(S.selected.size)throw Error('Apply or unselect your saved changes before starting a seller transfer.');
      S.snapshot=source;
    }
    return W.InGaugeEasyUI.transfer(button,{prefill});
  }
  function previewSellerTransfer(input){
    easyGuard();if(!W.InGaugeSellerTransfer)throw Error('Refresh HotelOps to load Move upsells.');
    if(S.selected.size)throw Error('Apply or unselect your saved changes before starting a separate seller transfer.');
    if(!scopeEnabled(input.scope||'all'))throw Error('These sale types are turned off in IN-Gauge settings.');
    const period={from:input.from,to:input.to},validate=op=>actionIssue(op)||packageIssue(op)||C.operationError(op,S.snapshot,period)||(W.InGaugeSellerPins?W.InGaugeSellerPins.issue(op,S.snapshot,sellerPins(),Object.values(aliases())):'');
    const result=W.InGaugeSellerTransfer.build({snapshot:S.snapshot,input,pins:sellerPins(),productIds:W.InGaugeSettings?.journal?.(S)?.productIds,validate});
    result.token=easyStateToken();result.snapshotId=S.snapshot.id;return result;
  }
  async function applySellerTransfer(preview,keys,reviewed){
    if(!reviewed)throw Error('Review the source, destination, selected sales and total before moving credit.');
    const fresh=previewSellerTransfer(preview.input);
    if(fresh.token!==preview.token||fresh.snapshotId!==preview.snapshotId||C.stable(fresh.operations)!==C.stable(preview.operations))throw Error('The data or settings changed. Preview the seller transfer again.');
    const {operations}=W.InGaugeSellerTransfer.selection(fresh,keys);
    const plan=C.validatePlan({schema:2,mode:'apply',hotelId:hotel(),binding:S.binding,snapshotId:S.snapshot.id,scope:fresh.scope,period:fresh.period,sellerTransfer:{schema:1,reviewed:true,...fresh.transfer,productId:fresh.input.productId,includePending:fresh.input.includePending},operations},S.snapshot);
    return job(plan,false);
  }
  async function sellerTransferHistory(){
    easyGuard();const snap=S.snapshot,uid=W.firebase.auth().currentUser.uid,hid=hotel();await loadHistory();easyGuard();if(S.snapshot!==snap||uid!==W.firebase.auth().currentUser.uid||hotel()!==hid)throw Error('The hotel or account changed. Reopen Past moves.');if(S.historyError)throw Error(S.historyError);
    return S.history.filter(j=>{try{return j.test===false&&['done','error','stopped'].includes(j.state)&&JSON.parse(j.planJson).sellerTransfer?.schema===1;}catch(_){return false;}}).map(j=>{const p=JSON.parse(j.planJson),name=id=>S.snapshot.contributors.find(x=>x.id===id)?.name||('Seller '+id);const progress=W.InGaugeSellerTransfer.progress(p,list(j.results));return {tag:j.tag,at:j.reviewedAt,period:p.period,currency:S.snapshot.settings.currency,verifiedCount:(progress?.moved||0)+(progress?.already||0),verifiedCents:(progress?.movedCents||0)+(progress?.alreadyCents||0),from:p.sellerTransfer.unassigned?(p.sellerTransfer.fromName||'Unknown seller'):name(p.sellerTransfer.fromId),to:name(p.sellerTransfer.toId),count:p.operations.length};});
  }
  async function previewSellerHistory(tag,input){
    easyGuard();if(S.selected.size)throw Error('Apply or unselect your saved changes before restoring a move.');
    if(!/^[a-zA-Z0-9_-]{1,150}$/.test(tag||''))throw Error('Choose a saved seller move.');
    const snapshot=S.snapshot,uid=W.firebase.auth().currentUser.uid,hid=hotel(),binding=S.binding,ref=db();
    const run=(await ref.child('ingauge/jobs/'+tag).once('value')).val();
    easyGuard();if(S.snapshot!==snapshot||uid!==W.firebase.auth().currentUser.uid||hid!==hotel()||ref!==db()||!C.sameBinding(binding,S.binding))throw Error('The hotel or account changed. Reopen Past moves.');
    if(!scopeEnabled(input.scope||'all'))throw Error('These sale types are turned off in settings.');
    const period={from:input.from,to:input.to},validate=op=>actionIssue(op)||packageIssue(op)||C.operationError(op,S.snapshot,period)||(W.InGaugeSellerPins?W.InGaugeSellerPins.issue(op,S.snapshot,sellerPins(),Object.values(aliases())):'');
    const result=W.InGaugeSellerTransfer.historyPreview({snapshot,run,input,pins:sellerPins(),productIds:W.InGaugeSettings?.journal?.(S)?.productIds,validate});
    result.historyTag=tag;result.historyToken=C.stable({planJson:run.planJson,results:run.results,state:run.state,test:run.test});result.token=easyStateToken();result.snapshotId=snapshot.id;return result;
  }
  async function applySellerHistory(preview,keys,reviewed){
    if(!reviewed)throw Error('Review the sellers, selected sales and total before restoring or redirecting credit.');
    const fresh=await previewSellerHistory(preview.historyTag,preview.historyInput);
    if(fresh.token!==preview.token||fresh.historyToken!==preview.historyToken||fresh.snapshotId!==preview.snapshotId||C.stable(fresh.operations)!==C.stable(preview.operations))throw Error('The saved move, data or settings changed. Preview it again.');
    const {operations}=W.InGaugeSellerTransfer.selection(fresh,keys);
    const plan=C.validatePlan({schema:2,mode:'apply',hotelId:hotel(),binding:S.binding,snapshotId:S.snapshot.id,scope:fresh.scope,period:fresh.period,sellerTransfer:{schema:1,reviewed:true,...fresh.transfer,productId:'',includePending:true,history:{tag:fresh.historyTag,mode:fresh.historyMode}},operations},S.snapshot);
    return job(plan,false);
  }
  async function saveSellerAlias(login,contributorId){
    easyGuard();const text=String(login||'').trim(),person=S.snapshot?.contributors?.find(p=>String(p.id)===String(contributorId));
    if(!text||text.length>150||!person||person.activeStatus!=='NORMAL')throw Error('Choose an active IN-Gauge seller for this Opera user.');
    const target=S.targetKey,snapshot=S.snapshot,ref=db(),hid=hotel(),same=()=>S.targetKey===target&&S.snapshot===snapshot&&db()===ref&&hotel()===hid;
    const current=Object.entries(aliases()).find(([k,s])=>String(s.contributorId)===String(person.id)||s.name===person.name),staffKey=current?.[0]||'ig_'+person.id,previous=current?.[1]||{};
    const other=Object.entries(aliases()).find(([k,s])=>k!==staffKey&&(s.logins||[]).some(l=>C.stable(String(l).toLowerCase())===C.stable(text.toLowerCase())));
    if(other)throw Error('This Opera user is already mapped to '+(other[1].name||'another seller')+'. Remove that mapping first.');
    const value={...previous,name:person.name,contributorId:person.id,logins:[...new Set([...(previous.logins||[]),text])],status:'active'};
    if(S.independent){await ref.child('ingauge/targets/'+target+'/auditContext/staff/'+staffKey).set(value);if(!same())return;S.targetContext.staff={...(S.targetContext.staff||{}),[staffKey]:value};}
    else{await ref.child('packageAudit/staff/'+staffKey).set(value);if(!same())return;if(typeof pkgStaffDb!=='undefined'){pkgStaffDb={...pkgStaffDb,[staffKey]:value};if(typeof _pkgApplyStaff==='function')_pkgApplyStaff();}}
    return {login:text,seller:person.name};
  }
  async function suggestedFixes(){
    let recentInfo=null;
    easyGuard();if(!W.InGaugeEasyAudit||!W.InGaugeSellerRules)throw Error('Refresh HotelOps to load easy review.');
    const monthly=el('igMonthlyTally')?._mtMoney;if(S.screen==='monthly'&&monthly?.scope&&monthly.scope!==S.scope&&!S.drafts.size&&!S.selected.size)setScope(monthly.scope);
    const rules=await readSellerRules(),resolver=W.InGaugeSellerRules.compile(S.snapshot,rules),candidates=[],selected=[...S.selected].map(k=>S.drafts.get(k)).filter(Boolean),period=activePeriod(),context=el('igMonthlyTally')?._mtMoney;
    const add=(op,label)=>{try{candidates.push({op:ruleOperation(clone(op),rules,resolver),label});}catch(error){candidates.push({label,issue:error.message});}};
    for(const op of S.drafts.values())if(!op.completed)add(op,op.confirmation+' · '+(op.source||'Saved suggestion'));
    if(context&&context.snapshot===S.snapshot){
      const data=S.independent?S.reports:W.ManualUpsells?.state.data||{};
      if(data.journal?.rows===context.journal&&data.reservations?.rows===context.reservations&&C.withinPeriod(context.period.from,period)&&C.withinPeriod(context.period.to,period)){
        const result=W.InGaugeReconciliation.analyse(context);recentInfo=result;
        for(const item of result.cases){const label=(item.confirmation||'Booking needed')+' · '+item.product;if(!item.canReview){if(item.gapCents)candidates.push({label,issue:item.reason});continue;}
          try{const op=W.InGaugeReconciliation.proposal(item,S.snapshot,context.period,{},Object.values(aliases()));add(op,label);}catch(error){candidates.push({label,issue:error.message});}}
      }
    }
    const used=new Set(candidates.filter(c=>c.op).map(c=>c.op.key));
    for(const record of S.snapshot.records){if(!inScopeRecord(record)||!['APPROVED','REVIEWED','PENDING'].includes(record.status))continue;
      const match=resolver.match(record);if(!match||used.has('r-'+record.id))continue;
      if(match.issue){candidates.push({label:record.confirmation,issue:match.issue});continue;}
      const op=draftFor(record,'edit','Seller replacement rule');op.recordReview=C.recordReview(op,S.snapshot,period);add(op,record.confirmation+' · '+record.product);used.add(op.key);
    }
    const result=W.InGaugeEasyAudit.collect({candidates,existing:selected,snapshot:S.snapshot,period,scope:S.scope,validate:operationIssue});
    result.recent=recentInfo&&recentInfo.recent||[];result.recentFrom=recentInfo?.recentFrom||'';result.lagDays=recentInfo?.lagDays;result.existingOperations=selected.map(clone);result.token=easyStateToken();result.snapshotId=S.snapshot.id;result.binding=C.binding(S.binding);result.period={...period};result.scope=S.scope;result.currency=S.snapshot.settings.currency;return result;
  }
  async function acceptSuggestedFixes(preview,keys,reviewed,{apply=false}={}){
    if(!reviewed)throw Error('Review the displayed bookings, sellers, amounts and statuses first.');
    if(!Array.isArray(keys)||!keys.length||keys.length>100||new Set(keys).size!==keys.length)throw Error('Choose up to 100 suggested fixes.');
    const fresh=await suggestedFixes();if(fresh.token!==preview.token||fresh.snapshotId!==preview.snapshotId||!C.sameBinding(fresh.binding,preview.binding))throw Error('The data or seller rules changed. Reload and review the fresh suggestions.');
    const operations=keys.map(key=>{const op=fresh.operations.find(o=>o.key===key),shown=preview.operations.find(o=>o.key===key);if(!op||C.stable(op)!==C.stable(shown))throw Error('A suggestion changed. Reload the review.');return op;});
    const all=[...[...S.selected].map(k=>S.drafts.get(k)).filter(Boolean),...operations];
    C.validatePlan({schema:2,mode:'apply',hotelId:hotel(),binding:S.binding,snapshotId:S.snapshot.id,scope:S.scope,period:activePeriod(),operations:all},S.snapshot);
    for(const op of operations){S.drafts.set(op.key,op);S.selected.add(op.key);}S.analysisDone=true;S.analysisScope=S.scope;S.cycleAt=Date.now();invalidate();showReviewSelection();if(apply){S.reviewed=true;renderControls();try{await startApply();}catch(error){S.error=error.message;renderControls();notify('Your selection is saved. '+error.message,'err');throw error;}}else notify(operations.length+' suggested fixes selected · review and apply this batch','ok');return operations.length;
  }
  function showReviewSelection(){const origin=S.screen;setTask('audit');S.reviewReturn=['quick','monthly'].includes(origin)?origin:'';S.auditStep='apply';render();el('igStepRun')?.scrollIntoView({behavior:'smooth',block:'start'});}
  function returnToReview(){const target=S.reviewReturn;S.reviewReturn='';if(target==='quick')showQuickReview();else if(target==='monthly')showMonthly();else auditStep('review');}
  function moneyEvidence(op){const proof=op.reconciliation;if(!proof)return '';const currency=S.snapshot.settings.currency;
    if(proof.kind==='split-missing')return `<section class="iga-money-evidence iga-split-review"><h3>${proof.postings.length} charges → one ${E(S.snapshot.products.find(p=>p.id===op.productId)?.name||C.familyLabel(proof.family))} request</h3><p>These charges are missing from the current IN-Gauge read.</p><ol class="iga-split-postings">${proof.postings.map(p=>`<li><div><b>${E(currency)} ${money(p.cents)}</b><span>${E(p.note||'No posting note')}</span></div><small>Opera #${E(p.id)} · Posted by ${E(p.cashier||p.login||'Unknown')}</small></li>`).join('')}</ol><div class="iga-split-total"><span>Total · one charge day</span><strong>${E(currency)} ${money(proof.journalCents)}</strong></div><small>Every transaction stays linked. Confirm the bill and seller below, then save your review.</small></section>`;
    return `<section class="iga-money-evidence"><h3>Why this needs attention</h3><p>${E(proof.why)}</p><div class="iga-money-source"><span>Opera net posting <b>${E(currency)} ${money(proof.journalCents)}</b></span><span>Transaction${proof.journalIds.length>1?'s':''} <b>${E(proof.journalIds.join(', '))}</b></span></div><p><b>How to fix it</b><br>${E(proof.how)}</p><small>Review this hotel, the bill, posting date, amount and seller. Only your saved selection is sent to the cloud automation.</small></section>`;
  }
  function recordReviewEvidence(op){
    const proof=op.recordReview;if(!proof)return '';const rows=proof.related.map(p=>S.snapshot.records.find(r=>r.id===p.id)).filter(Boolean),currency=S.snapshot.settings.currency;
    return `<section class="iga-money-evidence iga-record-review"><h3>${op.action==='deny'?'Confirm this denial':'Check this existing entry'}</h3><p>Room ${E(op.values.room)} · ${E(op.values.businessDate)} · Record #${E(op.recordId)}</p>${rows.length?'<p>Other entries stay separate. Check each against Opera before saving.</p><ul>'+rows.map(r=>'<li>#'+E(r.id)+' · '+E(r.product)+' · '+E(r.seller)+' · <b>'+E(currency)+' '+money(r.totalCents)+'</b></li>').join(''):'<p>Check the Opera bill and choose the amount or denial for this exact record.</p>'}<label class="iga-confirm"><input type="checkbox" id="igRecordReviewed" ${proof.reviewed?'checked':''}><span>I checked the bill, booking, seller and ${rows.length?'separate existing charges':'proposed correction'}. This change belongs to this entry.</span></label><small>Save selects your change. A fresh IN-Gauge comparison marks the room tallied after its amounts match.</small></section>`;
  }
  function paintEditor(){
    const op=S.editing;if(!op)return;const before=S.snapshot.records.find(r=>r.id===op.recordId),shownBefore=before&&C.reportingRecord(before),financial=['add','edit'].includes(op.action),currency=S.snapshot.settings.currency;
    let modal=el('igEditor');if(!modal){modal=D.createElement('div');modal.id='igEditor';modal.className='iga-overlay';D.body.appendChild(modal);modal.addEventListener('change',e=>{if(S.editing?.recordReview&&/^igEdit(?:Person|Product|Unit|Days|Status|Arrival|Departure|Day|Room|Memo)$/.test(e.target.id)){S.editing.recordReview.reviewed=false;const check=el('igRecordReviewed');if(check)check.checked=false;}if(S.editing?.reconciliation&&/^igEdit(?:Person|Product|Unit|Days|Status|Arrival|Departure|Day|Room)$/.test(e.target.id)){const check=el('igMoneyReviewed')||el('igAssignmentConfirmed');if(check)check.checked=false;S.editing.reconciliation.reviewed=false;}if(e.target.id==='igEditPerson'){if(el('igEditError'))el('igEditError').textContent='';const check=el('igAssignmentConfirmed');if(check)check.checked=false;if(S.editing){S.editing.assignmentReviewed=false;S.editing.assignmentContributorId='';}renderSellerCredit();renderSellerFreeze();}else if(e.target.id==='igEditProduct'){const check=el('igAssignmentConfirmed');if(check)check.checked=false;renderSellerFreeze(true,true);renderSellerCredit();}else if(e.target.id==='igFreezeSeller'){renderSellerFreeze();}else if(e.target.id==='igAssignmentConfirmed'){if(el('igEditError'))el('igEditError').textContent='';renderSellerCredit();}});modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-ig-cancel]'))closeEditor();else if(e.target.closest('[data-ig-denial-reason]')){const field=el('igEditReason');if(field){field.value=e.target.closest('[data-ig-denial-reason]').dataset.igDenialReason;field.focus({preventScroll:true});}}else if(e.target.closest('[data-ig-save]'))saveEditor().catch(error=>{el('igEditError').textContent=error.message;});});}
    const people=S.snapshot.contributors.filter(p=>p.activeStatus==='NORMAL'||p.id===before?.contributorId);
    modal.innerHTML=`<section class="iga-editor" role="dialog" aria-modal="true" aria-labelledby="igEditTitle"><header><div><span class="iga-eyebrow">${E(op.source)}</span><h2 id="igEditTitle">${E(op.reconciliation?.kind==='split-missing'?'Review split charges':op.action==='add'?'Add missing sale':op.action==='edit'?'Review package changes':op.action==='deny'?'Review denial':op.action+' request')}</h2><p>Confirmation ${E(op.confirmation)} · ${E(S.binding.property)}<span class="iga-posting-date">Posting date ${E(op.values?.businessDate||before?.businessDate||'Unverified')}${op.reconciliation?.kind==='split-missing'?' · Room '+E(op.values.room):' · selected '+E(S.from)+' → '+E(S.to)}</span></p></div><button type="button" data-ig-cancel aria-label="Close review">×</button></header><div class="iga-editor-body">
      ${before?`<div class="iga-before"><b>Currently in IN-Gauge · #${E(before.id)}</b><p>${E(before.product)} · ${E(before.seller||'Unassigned')} · ${E(currency)} ${money(shownBefore.totalCents)} · ${E(before.status)}</p>${shownBefore.reportingOnly?'<p class="iga-precision-note">The original API amount contains fractions of a cent ('+E(before.raw?.totalUpsellAmount??before.raw?.upsellCharge??'unavailable')+'). Reports show currency precision. Enter and review the exact amount before changing this sale; display rounding is not submitted automatically.</p>':''}</div>`:''}
      ${op.action==='deny'?`<section class="iga-denial-impact"><b>After you apply this denial</b><p>Record #${E(before.id)} becomes DENIED. ${C.isRevenueStatus(before.status)?Number.isSafeInteger(shownBefore.totalCents)?'Settled revenue decreases by '+E(currency)+' '+money(shownBefore.totalCents)+'.':'This settled entry will be excluded. Verify its original amount in IN-Gauge.':'This entry is not in settled revenue, so the settled total stays the same.'} No replacement sale is added.</p><small>Save selects this denial only. Review &amp; apply sends it to IN-Gauge and verifies the result.</small></section>`:''}
      ${moneyEvidence(op)}${op.sellerCredit?'<section id="igSellerCredit" class="iga-seller-credit" aria-label="Seller credit evidence"></section>':''}${op.reconciliation?.kind==='split-missing'?'':`<p class="iga-evidence">${E(op.evidence)}</p>`}${op.sellerFreezeEvidence?'<p class="iga-fixed-badge">📌 '+E(op.sellerFreezeEvidence)+'</p>':''}<div class="iga-fields">
      ${financial&&op.reconciliation?.kind!=='split-missing'&&(op.journalFamily||op.reconciliation?.family)?'<p class="iga-wide iga-journal-family">Opera '+E((op.journalCodes||op.reconciliation?.codes||[]).join(', '))+' → <b>'+E(C.familyLabel(op.journalFamily||op.reconciliation.family))+'</b>. Choose the exact product in this family.</p>':''}${financial?`<label>Product<select id="igEditProduct"><option value="">Choose the exact product…</option>${option(S.snapshot.products.filter(p=>p.activeStatus==='NORMAL'&&!/unknown|unmapped/i.test(p.code+' '+p.name)&&(!(op.journalFamily||op.reconciliation?.family)||(C.kind(p.name)||C.kind(p.code))===(op.journalFamily||op.reconciliation.family))),op.productId,p=>p.name+(p.sku?' · '+p.sku:''))}</select></label>
      <label>Credit to<select id="igEditPerson"><option value="">Choose a contributor…</option>${before&&!before.contributorId?'<option value="0">Keep unassigned</option>':''}${option(people,op.contributorId,p=>p.name+' · '+(p.pulseId||'ID '+p.id)+(p.activeStatus!=='NORMAL'?' · historical/inactive':''))}</select></label>
      ${W.InGaugeSellerPins?'<section id="igSellerFreeze" class="iga-wide iga-seller-freeze" aria-label="Fixed seller choice"></section>':''}
      <label>Unit / daily charge · ${E(currency)}<input id="igEditUnit" inputmode="decimal" value="${E(money(op.values.unitCents))}"></label><label>Charge days<input id="igEditDays" type="number" min="1" max="3660" value="${E(op.values.chargeDays)}"></label>
      <label>Resulting status<select id="igEditStatus"><option value="">Choose resulting status…</option><option ${op.statusAfter==='PENDING'?'selected':''}>PENDING</option>${preferences().approve||op.action==='edit'&&S.snapshot.records.find(r=>r.id===op.recordId)?.status==='APPROVED'?`<option ${op.statusAfter==='APPROVED'?'selected':''}>APPROVED</option>`:''}</select></label><details class="iga-wide iga-edit-advanced"><summary>Stay, room and notes <small>${E(op.values.arrival)} → ${E(op.values.departure)} · Room ${E(op.values.room||'—')} · Posted ${E(op.values.businessDate)}</small></summary><div class="iga-fields"><label>Arrival<input id="igEditArrival" type="date" value="${E(op.values.arrival)}"></label><label>Departure<input id="igEditDeparture" type="date" value="${E(op.values.departure)}"></label><label>Business date<input id="igEditDay" type="date" value="${E(op.values.businessDate)}"></label><label>Room<input id="igEditRoom" value="${E(op.values.room)}"></label>
      <label class="iga-wide">Memo<textarea id="igEditMemo" rows="2">${E(op.values.memo)}</textarea></label></div></details>`:''}
      ${op.reconciliation?.kind==='split-missing'?'<details class="iga-split-note iga-wide" id="igSplitNote"><summary>Add a review note</summary>':''}<label class="iga-wide">${['deny','delete'].includes(op.action)||before?.status==='DENIED'?'Required reason':op.sellerCredit?.recommendedContributorId?'Reason if overriding the note’s seller':'Review note (optional)'}<textarea id="igEditReason" rows="2" placeholder="Explain why this change is needed">${E(op.reason)}</textarea></label>${op.reconciliation?.kind==='split-missing'?'</details>':''}${op.action==='deny'?'<div class="iga-wide iga-denial-reasons"><span>Use a reason, then add details if needed</span>'+['Duplicate request verified on the Opera bill','Charge reversed on the Opera bill','Entry not supported by the checked Opera bill'].map(reason=>'<button type="button" class="btn" data-ig-denial-reason="'+E(reason)+'">'+E(reason)+'</button>').join('')+'</div>':''}</div>
      ${recordReviewEvidence(op)}
      ${financial&&op.requireAssignment?`<label class="iga-confirm iga-seller-confirm"><input type="checkbox" id="igAssignmentConfirmed" ${op.assignmentReviewed&&op.assignmentContributorId===op.contributorId?'checked':''}><span>${op.reconciliation?.kind==='split-missing'?'I checked every listed charge in Opera. All are valid, belong to this confirmation and credit the selected contributor.':op.reconciliation?'I checked the bill, confirmation, posted amount and credit to the selected contributor.':'I checked the note and posting-user evidence and confirm credit to the selected contributor.'}</span></label>`:''}
      ${op.reconciliation&&!op.requireAssignment&&!op.recordReview?'<label class="iga-confirm iga-money-confirm"><input type="checkbox" id="igMoneyReviewed" '+(op.reconciliation.reviewed?'checked':'')+'><span>I checked the bill, confirmation, amount, seller and proposed action.</span></label>':''}
      ${financial&&op.operaLogin?`<label class="iga-confirm"><input type="checkbox" id="igRememberAlias"><span>Remember Opera login <b>${E(op.operaLogin)}</b> as the selected contributor for this hotel’s future audits.</span></label>`:''}<p class="iga-hint">${financial?'The total follows this hotel’s '+E(S.snapshot.settings.validation)+' setting. Daily business-date records use the unit charge as their daily total.':op.action==='approve'?'The existing sale is saved through Edit → Approved → Save. Its product, seller, amounts and dates stay unchanged.':'This changes the status of the selected existing record. No replacement record is created.'}</p>
      <p id="igEditError" class="iga-error" role="alert"></p><footer><button class="btn" data-ig-cancel>Cancel</button><button class="btn gold" data-ig-save>${op.action==='deny'?'Select denial':'Save &amp; select'}</button></footer></div></section>`;
    if(op.reconciliation?.kind==='split-missing')for(const id of ['igEditUnit','igEditDays','igEditArrival','igEditDeparture','igEditDay','igEditRoom']){const field=el(id);if(field){field.readOnly=true;field.title='Verified Opera source · refresh the reports to change this value';if(['igEditUnit','igEditDays'].includes(id))field.closest('label').hidden=true;}}
    if(op.reconciliation?.kind==='split-missing'&&S.snapshot.products.filter(p=>p.activeStatus==='NORMAL'&&(C.kind(p.name)||C.kind(p.code))===op.reconciliation.family).length===1){const product=el('igEditProduct');if(product?.value)product.closest('label').hidden=true;}
    renderSellerCredit();renderSellerFreeze(true);refreshPickers(modal);modal.hidden=false;modal.querySelector('button')?.focus({preventScroll:true});
  }
  function renderSellerCredit(){
    const root=el('igSellerCredit'),op=S.editing;if(!root||!op?.sellerCredit)return;
    const proof=op.sellerCredit,selected=el('igEditPerson')?el('igEditPerson').value:op.contributorId,person=S.snapshot.contributors.find(p=>p.id===selected);
    if(op.reconciliation?.kind==='split-missing'){
      const note=el('igSplitNote'),override=!!proof.recommendedContributorId&&selected!==proof.recommendedContributorId;
      if(note){if(override)note.open=true;note.querySelector('summary').textContent=override?'Explain the seller change · required':'Add a review note';}
      root.innerHTML=`<b>${el('igAssignmentConfirmed')?.checked?'Credit to':'Suggested credit'}: ${E(person?.name||'Choose a contributor')}</b><p>${E(proof.basis==='Opera note'?proof.explanation:'No seller is confirmed in the notes. Select who sold all listed charges.')}</p>`;return;
    }
    root.innerHTML=`<b>${op.requireAssignment&&!el('igAssignmentConfirmed')?.checked?'Suggested credit':'Credit to'}: ${E(person?.name||'Choose a contributor — not confirmed')}</b><dl><div><dt>Note identifies</dt><dd>${E(proof.basis==='Opera note'?proof.named:proof.basis==='Conflicting notes'?'Conflicting seller names: '+proof.named:'No confirmed seller')}</dd></div><div><dt>Posted by</dt><dd>${E(proof.postedBy)}${proof.postingLogin&&proof.postingLogin!==proof.postedBy?' · '+E(proof.postingLogin):''}</dd></div></dl><p>${E(proof.explanation)}</p>${proof.warning?`<p class="iga-seller-warning">${E(proof.warning)}</p>`:''}${op.requireAssignment?'<small>Seller confirmation is required before this sale can be selected.</small>':''}`;
  }
  function closeEditor(restore=true){freezeEdit=null;closePicker();if(el('igEditor'))el('igEditor').hidden=true;S.editing=null;const position=editReturn;editReturn=null;if(restore)restoreEditPosition(position);}
  let savingEditor=false;
  async function saveEditor(){
    if(savingEditor)return;savingEditor=true;const modal=el('igEditor'),button=modal?.querySelector('[data-ig-save]'),controls=[...(modal?.querySelectorAll('input,select,textarea,button:not([data-ig-cancel])')||[])].map(node=>[node,node.disabled]);
    for(const [node] of controls)node.disabled=true;if(button)button.textContent='Saving…';
    try{return await saveEditorValues();}finally{savingEditor=false;for(const [node,disabled] of controls)if(node.isConnected)node.disabled=disabled;if(button?.isConnected)button.textContent=S.editing?.action==='deny'?'Select denial':'Save & select';}
  }
  async function saveEditorValues(){
    if(S.busy||S.switching||S.uploading||restoring||!S.snapshot?.complete)throw Error('Wait for the current run and refresh package values before saving another edit.');const op=S.editing;if(!op)return;if(!actionEnabled(op.action))throw Error('This action is turned off in IN-Gauge settings.');const target=S.targetKey,snapshot=S.snapshot,ref=db(),binding=C.binding(S.binding),hid=hotel(),stillEditing=()=>S.editing===op&&S.targetKey===target&&S.snapshot===snapshot&&db()===ref&&hotel()===hid&&C.sameBinding(binding,S.binding);
    if(op.reconciliation?.kind==='split-missing'){
      const source=S.independent?S.reports?.journal:W.ManualUpsells?.state.data.journal;
      for(const posting of op.reconciliation.postings||[]){const rows=(source?.rows||[]).filter(r=>String(r.TRX_NO).trim()===posting.id);if(rows.length!==1||C.stable(rows[0])!==posting.sourceSignature)throw Error('An included Opera charge changed. Refresh the comparison and review it again.');}
    }
    if(['add','edit'].includes(op.action)){
      op.productId=el('igEditProduct').value;op.contributorId=el('igEditPerson').value;op.statusAfter=el('igEditStatus').value;
      op.values={unitCents:C.cents(el('igEditUnit').value),chargeDays:Number(el('igEditDays').value),arrival:el('igEditArrival').value,departure:el('igEditDeparture').value,businessDate:el('igEditDay').value,room:el('igEditRoom').value.trim(),memo:el('igEditMemo').value.trim()};
      try{op.values.totalCents=C.amountTotal(op.values,S.snapshot.products.find(p=>p.id===op.productId),S.snapshot.settings);}catch(error){el('igEditError').textContent=error.message;return;}
    }
    if(op.recordReview)op.recordReview.reviewed=!!el('igRecordReviewed')?.checked;
    if(op.reconciliation)op.reconciliation.reviewed=!!(el('igMoneyReviewed')||el('igAssignmentConfirmed')||el('igRecordReviewed'))?.checked;
    op.reason=el('igEditReason').value.trim();op.assignmentReviewed=!op.requireAssignment||!!el('igAssignmentConfirmed')?.checked;op.assignmentContributorId=op.assignmentReviewed?op.contributorId:'';if(el('igFreezeSeller'))delete op.sellerFreeze;const error=actionIssue(op)||C.operationError(op,S.snapshot,activePeriod());if(error){el('igEditError').textContent=error;return;}
    if(op.reconciliation?.kind==='split-missing'){
      const ids=new Set(op.reconciliation.journalIds);
      for(const [key,other] of S.drafts)if(key!==op.key&&S.selected.has(key)&&[other.transaction,...(other.reconciliation?.journalIds||[])].some(id=>ids.has(String(id||''))))throw Error('An included Opera charge is already selected separately. Unselect that change before combining these charges.');
    }
    const freeze=await saveSellerFreeze(op,stillEditing,ref);if(freeze.aborted||!stillEditing())return;
    if(op.operaLogin&&el('igRememberAlias')?.checked){const person=S.snapshot.contributors.find(p=>p.id===op.contributorId);if(!person||person.activeStatus!=='NORMAL'||!allowed())throw Error('Choose an active contributor before saving an alias.');const current=Object.entries(aliases()).find(([k,s])=>s.contributorId===person.id||s.name===person.name),staffKey=current?.[0]||'ig_'+person.id,previous=current?.[1]||{},value={...previous,name:person.name,contributorId:person.id,logins:[...new Set([...(previous.logins||[]),op.operaLogin])],status:'active'};if(S.independent){await ref.child('ingauge/targets/'+target+'/auditContext/staff/'+staffKey).set(value);if(!stillEditing())return;S.targetContext.staff={...(S.targetContext.staff||{}),[staffKey]:value};}else{await ref.child('packageAudit/staff/'+staffKey).set(value);if(!stillEditing())return;if(typeof pkgStaffDb!=='undefined'){pkgStaffDb={...pkgStaffDb,[staffKey]:value};_pkgApplyStaff();}}}

    if(op.reconciliation?.role==='keep')for(const [key,other] of S.drafts)if(key!==op.key&&other.reconciliation?.key===op.reconciliation.key&&other.reconciliation.role==='keep'){S.selected.delete(key);S.drafts.delete(key);}
    const before=S.snapshot.records.find(r=>r.id===op.recordId),choiceOnly=freeze.changed&&op.action==='edit'&&C.matches(op,before);
    if(choiceOnly){S.drafts.delete(op.key);S.selected.delete(op.key);}else{S.drafts.set(op.key,op);S.selected.add(op.key);}invalidate();const position=editReturn;closeEditor(false);renderProposals();renderControls();restoreEditPosition(position);notify(choiceOnly?(freeze.fixed?'Seller fixed to '+freeze.name+' · IN-Gauge already matches':'Seller unfrozen · IN-Gauge was not changed'):'Saved to review list · '+S.selected.size+' selected','ok');
  }
  async function startApply(){
    if(!S.reviewed)throw Error('Review the selected hotel, confirmations, sellers, amounts and resulting statuses first.');
    // Live preflight runs inside the same cloud job, before each reviewed operation.
    await job(currentPlan(),false);
  }

  function setTask(task){
    if(!['edit','audit'].includes(task))return;if(task==='edit'&&!preferences().find)throw Error('Find a sale is turned off in IN-Gauge settings.');if(S.busy)throw Error('Wait for this run to finish before switching tasks.');S.screen='work';S.task=task;if(task==='audit')S.auditStep=S.analysisDone?'review':'reports';S.view=task==='edit'?'records':'proposals';S.query='';S.error='';S.limit=20;
    try{localStorage.setItem('ho_ingauge_task_v1:'+hotel(),task);}catch(_){}render();el('igWorkspace')?.scrollIntoView({behavior:'instant',block:'start'});
  }
  function showQuickReview(){
    if(!W.InGaugeQuickReview||preferences().quickReview===false)throw Error('Review list is turned off or unavailable.');
    S.screen='quick';S.error='';render();if(preferences().history&&!S.historyLoaded&&!S.historyLoading)loadHistory();el('igQuickReviewPanel')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function refreshReviewList(){if(S.selected.size)throw Error('Apply or unselect saved changes before refreshing this list.');return fetchSnapshot();}
  function changeReviewScope(scope){if(S.selected.size)throw Error('Apply or unselect saved changes before changing sale types.');setScope(scope);}
  function reviewListRecord(id,action,source,expected){
    if(!['edit','approve','deny'].includes(action))throw Error('Choose Review, Approve or Deny.');
    const r=S.snapshot?.records.find(r=>r.id===String(id));if(!r||C.fingerprint(r)!==expected)throw Error('This entry changed. Refresh the list and review it again.');
    if(action==='approve'&&W.InGaugeQuickReview?.casesFor?.(S,String(id))?.length)throw Error('Review the Opera evidence for this request first.');
    editRecord(id,action,source);S.editing.source='Review list';if(['edit','deny'].includes(action))S.editing.recordReview=C.recordReview(S.editing,S.snapshot,activePeriod());paintEditor();
  }
  function reviewListApprovalIssue(id){try{const r=S.snapshot?.records.find(r=>r.id===String(id));return r?operationIssue(draftFor(r,'approve','Review list')):'Refresh this record before reviewing it.';}catch(error){return error.message;}}
  function queueReviewApprovals(ids,selected,expected={}){
    if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run or upload to finish.');
    if(!Array.isArray(ids)||!ids.length||ids.length>100||new Set(ids).size!==ids.length)throw Error('Select up to 100 visible approvals.');
    if(!selected){for(const id of ids){const key='r-'+id;if(S.drafts.get(key)?.action==='approve')S.selected.delete(key);}invalidate();renderControls();return;}
    if(!allowed()||preferences().quickReview===false)throw Error('An owner or manager must review these approvals.');
    const operations=ids.map(id=>{const r=S.snapshot?.records.find(r=>r.id===String(id));if(!r||C.fingerprint(r)!==expected[id])throw Error('A selected request changed. Refresh and review the current entry.');const issue=W.InGaugeQuickReview.approvalIssue(S,String(id));if(issue)throw Error(issue);const op=draftFor(r,'approve','Review list');const error=operationIssue(op);if(error)throw Error(error);return op;});
    if(new Set([...S.selected,...operations.map(o=>o.key)]).size>100)throw Error('Keep at most 100 changes in one reviewed run.');
    for(const op of operations){S.drafts.set(op.key,op);S.selected.add(op.key);}S.cycleAt=Date.now();invalidate();renderControls();notify(operations.length+' approval'+(operations.length===1?'':'s')+' selected · use Review & apply to send','ok');
  }
  function showMonthly(){if(W.InGaugeMonthlyAssistant&&preferences().history&&!S.historyLoaded&&!S.historyLoading)loadHistory();if(!preferences().monthly)throw Error('Monthly totals is turned off in IN-Gauge settings.');S.screen='monthly';S.error='';render();el('igWorkspace')?.scrollIntoView({behavior:'instant',block:'start'});}
  function renderTask(){
    W.InGaugeEasyUI?.checkContext();renderOperaReports();syncSettings();const prefs=preferences(),files=el('igReportFiles'),quick=el('igQuickFind');if(!files||!quick)return;
    const overview=S.screen==='overview',monthly=S.screen==='monthly',quickList=S.screen==='quick',work=!overview&&!monthly&&!quickList,editing=S.task==='edit',activeApply=S.busy&&S.runMode==='apply',applyResult=S.runMode==='apply'&&S.job&&['done','error','stopped'].includes(S.job.state)&&S.cycleAt<=Number(S.job.reviewedAt||0),hasReview=!!(S.analysisDone||S.drafts.size),applyStep=S.auditStep==='apply';
    const root=el('igWorkspace');root?.classList.toggle('iga-edit-mode',editing);root?.classList.toggle('iga-monthly-mode',monthly);root?.classList.toggle('iga-overview-mode',overview);root?.classList.add('iga-simple');root?.classList.toggle('iga-compact',prefs.compact);root?.classList.toggle('iga-hints-off',!prefs.hints);if(el('igHistoryDetails'))el('igHistoryDetails').hidden=!prefs.history;
    if(el('igMonthlyTally'))el('igMonthlyTally').hidden=!monthly;
    if(el('igOverview'))el('igOverview').hidden=!overview;
    if(el('igQuickReviewPanel'))el('igQuickReviewPanel').hidden=!quickList;
    root.querySelectorAll('[data-ig-quick-review]').forEach(b=>{b.hidden=!W.InGaugeQuickReview||prefs.quickReview===false;b.disabled=S.busy;b.setAttribute('aria-pressed',String(quickList));});
    const easy=el('igEasyActions');if(easy){easy.hidden=!W.InGaugeEasyUI;if(W.InGaugeEasyUI)easy.innerHTML=W.InGaugeEasyUI.toolbar(S);}
    const error=el('igWorkspaceError');if(error){error.textContent=S.error||'';error.hidden=!S.error;}
    el('igStepReports').hidden=!work||!editing&&S.auditStep!=='reports';
    el('igStepReview').hidden=!work||!editing&&S.auditStep!=='review'||editing&&!S.snapshot;
    el('igStepRun').hidden=!work||!editing&&!applyStep||!(S.selected.size||activeApply||applyResult);
    if(el('igStepNav'))el('igStepNav').hidden=!work||editing;
    files.hidden=editing;quick.hidden=!editing;
    root.querySelectorAll('[data-ig-task]').forEach(button=>{button.setAttribute('aria-pressed',String(work&&button.dataset.igTask===S.task));button.disabled=S.busy;button.hidden=button.dataset.igTask==='edit'&&!prefs.find;});
    root.querySelectorAll('[data-ig-monthly]').forEach(button=>{button.setAttribute('aria-pressed',String(monthly));button.disabled=S.busy;button.hidden=!prefs.monthly;});
    root.querySelectorAll('[data-ig-overview]').forEach(button=>{button.setAttribute('aria-pressed',String(overview));button.disabled=S.busy;button.hidden=!W.InGaugeOverview;});
    const title=el('igFindTitle'),intro=el('igFindIntro'),setup=el('igSetupSummary');if(title)title.textContent=editing?'Find a sale':'Choose the sales to check';if(intro)intro.textContent=editing?'Search by confirmation, room, product or seller.':'Choose Manual, Automatic, or Both. Add the reports shown and continue.';
    if(setup)setup.textContent=S.binding?S.binding.property+' · Change hotel':'Connect your IN-Gauge hotel';
    const settings=el('igSetupDetails');if(settings&&settings.dataset.bound!==String(!!S.binding)){settings.open=!S.binding;settings.dataset.bound=String(!!S.binding);}
    const options=el('igWorkOptions'),optionsKey=S.task+':'+String(S.analysisDone);if(options&&options.dataset.mode!==optionsKey){options.open=!editing;options.dataset.mode=optionsKey;}
    if(el('igWorkOptionsLabel'))el('igWorkOptionsLabel').textContent=editing?'Dates & search options':'Reports & posting dates';
    const reviewButton=el('igReviewSelection');if(reviewButton){reviewButton.hidden=!S.selected.size;reviewButton.textContent='Review '+S.selected.size+' selected';reviewButton.disabled=S.busy;}
    if(el('igReviewTitle'))el('igReviewTitle').textContent=editing?'Your search results':'Review the suggested changes';
    if(el('igReviewHint'))el('igReviewHint').textContent=editing?'Open a sale to edit it. Save keeps your place in this list.':'Check what will change and why. Save only the changes you want to apply.';
    const input=el('igQuickSearch');if(input&&D.activeElement!==input)input.value=S.query;
    if(el('igQuickFindButton'))el('igQuickFindButton').disabled=S.busy||restoring||!S.binding;
    const queue=el('igSelectionBar');if(queue){queue.hidden=!work||applyStep||!S.selected.size;queue.innerHTML='<div><b>'+S.selected.size+' change'+(S.selected.size===1?'':'s')+' selected</b><small>Saved for review · not applied yet</small></div><button type="button" class="btn gold" data-ig-review-selection '+(S.busy?'disabled':'')+'>Review &amp; apply →</button>';}
    const back=el('igBackToReview');if(back){back.hidden=!applyStep||!work||editing;back.textContent=S.reviewReturn==='quick'?'← Back to review list':S.reviewReturn==='monthly'?'← Back to monthly comparison':'← Back to review';}
    const banner=el('igWorkflowContext');if(banner){banner.hidden=!work;banner.innerHTML='<span>'+E(S.binding?.property||'Connect your hotel')+'</span><small>'+E(S.from)+' → '+E(S.to)+' · '+E(scopeLabel(S.scope))+'</small>';}
  }

  async function findPackage(){
    if(!preferences().find)throw Error('Find a sale is turned off in IN-Gauge settings.');
    S.error='';if(S.busy||restoring)throw Error('Wait for the current run or saved data to finish loading.');if(!S.binding)throw Error('Connect your hotel first.');
    S.query=el('igQuickSearch')?.value.trim()||'';S.from=el('igFrom')?.value||S.from;S.to=el('igTo')?.value||S.to;if(!C.day(S.from)||!C.day(S.to)||S.from>S.to)throw Error('Choose valid dates.');rememberPeriod();S.view='records';S.limit=20;
    const fresh=S.snapshot?.complete&&C.sameBinding(S.snapshot.binding,S.binding)&&S.snapshot.from===S.from&&S.snapshot.to===S.to&&Date.now()-S.snapshot.fetchedAt<=21600000;
    if(!fresh){S.findAfterFetch=true;try{await fetchSnapshot();}catch(error){S.findAfterFetch=false;throw error;}return;}
    renderProposals();el('igStepReview')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function renderGuide(){
    const root=el('igStepNav');if(!root)return;root.hidden=S.screen!=='work'||S.task==='edit';
    const steps=[['reports','Add reports','Choose sales & dates'],['review','Review fixes','Check the evidence'],['apply','Apply selected',S.selected.size+' selected']],current=S.auditStep||'reports';
    const signature=JSON.stringify([steps,current,S.busy,S.analysisDone,S.drafts.size]);if(root.dataset.signature===signature)return;root.dataset.signature=signature;
    root.innerHTML=steps.map(([step,title,detail],i)=>`<button type="button" data-ig-audit-step="${step}" ${step===current?'aria-current="step"':''} ${S.busy||step==='review'&&!S.analysisDone&&!S.drafts.size||step==='apply'&&!S.selected.size?'disabled':''}><b>${step==='reports'&&S.analysisDone||step==='review'&&S.selected.size?'✓':i+1}</b><span><strong>${title}</strong><small>${E(detail)}</small></span></button>`).join('');
  }
  function auditStep(step){
    if(S.busy)throw Error('Wait for the current run.');if(!['reports','review','apply'].includes(step))return;
    if(step==='review'&&!S.analysisDone&&!S.drafts.size)throw Error('Check your reports first.');if(step==='apply'&&!S.selected.size)throw Error('Review and select at least one change.');
    S.auditStep=step;render();el('igStepNav')?.scrollIntoView({behavior:'instant',block:'start'});
  }
  function runSteps(j){
    const mode=S.runMode,terminal=['done','error','stopped'].includes(j.state),success=j.state==='done';
    const phases=mode==='discover'?[['Start cloud run',['starting']],['Sign in to IN-Gauge',['open','login','account']],['Read hotels and departments',['hotels']],['Return available hotels',[]]]:mode==='snapshot'?[['Start cloud run',['starting']],['Sign in to IN-Gauge',['open','login','account']],['Verify hotel and access',['hotels']],['Load packages and sellers',['products','contributors']],['Read all sale records',['records','reporting','goals']],['Return data for review',[]]]:[['Start cloud run',['starting']],['Sign in to IN-Gauge',['open','login','account']],['Verify the selected hotel',['hotels']],['Check package, seller and sale',['preflight','products','contributors','records']],['Apply and verify each change',['apply','submit','verify']],['Save results and history',['refresh']]];
    let active=phases.findIndex(([,codes])=>codes.includes(j.stage));if(active<0)active=0;if(terminal&&success)active=phases.length-1;
    const trace=list(j.trace),seen=codes=>codes.some(code=>code===j.stage||trace.some(t=>t.stage===code)),sent=list(j.results).some(r=>r.state==='applied'||r.state==='uncertain');
    return `<section class="iga-run-steps" aria-label="Automation steps"><h3>Run steps</h3><ol>${phases.map(([title,codes],i)=>{const finished=success&&(i===phases.length-1||seen(codes))&&!(mode==='apply'&&i===4&&!sent),prior=!terminal&&i<active&&!(mode==='snapshot'&&i===3&&active===4),state=finished||prior?'done':i===active?terminal?'halted':'current':'pending',note=finished||prior?'Finished':i===active?terminal?j.state==='stopped'?'Stopped here':'Needs attention':j.stopRequested?'Cancelling':'In progress':success?'Not needed':terminal?'Not run':seen(codes)?'Started':'Waiting';return `<li class="${state}" ${i===active?'aria-current="step"':''}><b>${finished||prior?'✓':i+1}</b><span>${E(title)}</span><small>${note}</small></li>`;}).join('')}</ol>${mode==='apply'?'<p class="iga-hint">Live checks and verification repeat for every selected change. No separate test action is needed.</p>':''}</section>`;

  }
  function renderConfiguration(){
    const root=el('igConfiguration');if(!root)return;
    const bound=S.binding;root.innerHTML=`<p class="iga-guidance" data-ig-optional><b>${bound?'Hotel connected':'Select a hotel'}</b> · ${bound?E(bound.property):S.discovery?'Choose the correct hotel and Front Desk below.':'Press Connect IN-Gauge. A progress window will open here.'}</p><details ${bound?'':'open'}><summary>${bound?'Linked to '+E(bound.property)+' · '+E(bound.department):'Connect this hotel to IN-Gauge'}</summary><p class="iga-hint" data-ig-optional>Choose any hotel available to this IN-Gauge account. No matching HotelOps space is required. Account passwords stay in GitHub secrets.</p><div class="iga-config"><label>Portal URL<input id="igPortalUrl" type="url" value="${E(S.discovery?.portalUrl||bound?.portalUrl||'https://app.fpg-ingauge.com/')}"></label><button class="btn" data-ig-discover ${S.busy||restoring||S.switching||S.uploading?'disabled':''}>Connect IN-Gauge</button></div>
      ${S.discovery?`<div class="iga-fields"><label>Exact property<select id="igProperty" ${S.busy||restoring||S.switching||S.uploading?'disabled':''}><option value="">Choose hotel…</option>${option(S.discovery.hotels,bound?.propertyId||'',h=>h.name+' · ID '+h.id)}</select></label><label>Department<select id="igDepartment" ${S.busy||restoring||S.switching||S.uploading?'disabled':''}></select></label></div><label class="iga-confirm"><input type="checkbox" id="igBindConfirmed" ${S.busy||restoring||S.switching||S.uploading?'disabled':''}><span>I confirm this is the hotel and department I want to audit.</span></label><button class="btn" data-ig-bind ${S.busy||restoring||S.switching||S.uploading?'disabled':''}>Use selected hotel</button>`:''}</details>`;
    if(S.discovery)renderDepartments();refreshPickers(root);
  }
  function renderDepartments(){const h=S.discovery?.hotels.find(h=>h.id===el('igProperty')?.value),field=el('igDepartment');if(field)field.innerHTML='<option value="">Choose department…</option>'+option((h?.departments||[]).filter(d=>!d.retail&&!d.fnb),S.binding?.departmentId||'',g=>g.name);refreshPickers(el('igConfiguration'));}
  function renderScope(){
    renderTask();
    const root=el('igScope');if(!root)return;
    root.innerHTML=`<div class="iga-scope-options" role="group" aria-label="Choose audit mode">${[
      ['manual','Manual upsells only','Find missing journal sales and review manual requests.'],
      ['automatic','Automatic packages only','Fix imported packages, products and seller credit.'],
      ['all','Both','Review manual upsells and automatic packages together.']
    ].filter(([key])=>scopeEnabled(key)).map(([key,title,description])=>`<button type="button" class="iga-scope-option ${S.scope===key?'on':''}" data-ig-scope="${key}" aria-pressed="${S.scope===key}" ${S.busy||restoring||S.switching||S.uploading?'disabled':''}><b>${S.task==='edit'?({manual:'Manual',automatic:'Automatic',all:'Both'})[key]:title}</b><span>${description}</span>${S.scope===key?'<small>Selected</small>':''}</button>`).join('')}</div>`;
    D.querySelectorAll('[data-ig-upload]').forEach(label=>{const input=label.querySelector('input');if(input)input.disabled=S.busy||restoring||S.uploading||S.switching;label.hidden=label.dataset.igUpload==='journal'&&S.scope==='automatic'||label.dataset.igUpload==='changes'&&S.scope==='manual';});
    const help=el('igReportHelp');if(help)help.textContent=S.scope==='manual'?'Required: Opera Journal + Reservation Detail. Changes Log PDFs are not needed for this mode.':S.scope==='automatic'?'Required: both Changes Log PDFs (New Reservation + Update Reservation). Reservation Detail is recommended for matching extensions.':'Required: Opera Journal + Reservation Detail + both Changes Log PDFs.';
  }
  function selectedPreview(){
    if(!S.snapshot||!S.selected.size)return '';const ix=indexes(S.snapshot),items=[...S.selected].map(k=>S.drafts.get(k)).filter(Boolean),row=op=>`<li><b>${E(op.confirmation)}</b><span>${E(ix.products.get(op.productId)?.name||'Package')} · ${E(ix.people.get(op.contributorId)?.name||'Unassigned')}</span><small>${E(op.action.toUpperCase())} · ${E(S.snapshot.settings.currency)} ${money(op.values?.totalCents)}</small><div class="iga-queued-actions"><button type="button" class="btn" data-ig-edit="${E(op.key)}" ${S.busy?'disabled':''}>Edit selection</button><button type="button" class="iga-text" data-ig-unselect="${E(op.key)}" ${S.busy?'disabled':''}>Unselect</button></div></li>`;
    return `<div class="iga-selected-preview">${items.some(op=>op.reconciliation)&&W.InGaugeReconciliation?'<p class="iga-money-projection">Approved revenue change: <b>'+E(S.snapshot.settings.currency)+' '+money(items.reduce((n,op)=>n+W.InGaugeReconciliation.approvedDelta(op,S.snapshot),0))+'</b>. Pending additions enter approved revenue only after approval.</p>':''}<p>Selected changes · not sent yet</p><ul>${items.slice(0,5).map(row).join('')}</ul>${items.length>5?`<details><summary>View all ${items.length} selected changes</summary><ul>${items.slice(5).map(row).join('')}</ul></details>`:''}</div>`;
  }
  function renderControls(){
    renderTask();
    const root=el('igControls');if(!root)return;const snapshot=S.snapshot,missing=reportRequirements();
    const mainLabel=S.analysisDone?'Recheck reports':'Check reports';
    root.innerHTML=`<div class="iga-period"><button type="button" class="btn iga-current-month" id="igCurrentMonth" data-ig-current-month ${S.busy?'disabled':''}>Current month</button><label>From<input id="igFrom" type="date" value="${E(S.from)}" ${S.busy?'disabled':''}></label><label>Through<input id="igTo" type="date" value="${E(S.to)}" ${S.busy?'disabled':''}></label><button class="btn gold" data-ig-check ${S.task==='edit'?'hidden':''} ${!S.binding||missing.length||S.busy?'disabled':''}>${mainLabel}</button></div><p class="iga-period-hint">Edits apply to posting / business dates ${E(S.from)} → ${E(S.to)} only. Earlier arrivals and Changes Logs can still identify the original seller.</p>
      <p class="iga-hint">${S.task==='edit'?'Choose the dates to search. Loaded live data is reused until a fresh fetch is needed.':!S.binding?'Connect your hotel above first.':missing.length?'Add the required reports above: '+E(missing.join(' · ')):'Ready to check. Current IN-Gauge data is fetched automatically when needed.'}</p>
      ${snapshot&&!snapshot.complete?'<p class="iga-error">Live data needs refreshing. Search or check reports again to fetch current data, or use Refresh live IN-Gauge below.</p>':''}
      <details class="iga-data-details"><summary>IN-Gauge data and refresh</summary>${snapshot?`<div class="iga-snapshot"><span>${snapshot.complete?'✓ All pages verified':'Refresh required'}</span><b>${E(snapshot.binding.property)}</b><small>${snapshot.records.length} records · ${E(snapshot.from)} → ${E(snapshot.to)}</small></div>`:'<p class="iga-hint">Data is fetched for your chosen hotel and dates when you check reports.</p>'}<p class="iga-hint">Packages and sellers are saved privately for this hotel for up to 24 hours. Sales, permissions and final financial checks stay live.${snapshot?.referenceData?' '+Object.entries(snapshot.referenceData).map(([kind,m])=>(kind==='products'?'Packages':'Sellers')+': '+(m.cached?'reused':'refreshed')+' '+new Date(m.fetchedAt).toLocaleString('en-GB',{timeZone:'Asia/Dubai'})).map(E).join(' · '):''}</p><button class="btn" data-ig-refresh-reference ${!S.binding||S.busy?'disabled':''}>Refresh packages &amp; sellers</button> <button class="btn" data-ig-fetch ${!S.binding||S.busy?'disabled':''}>${snapshot?'Refresh':'Fetch'} live IN-Gauge</button></details>
      <div class="iga-reviewbar"><div><b>Apply to ${E(S.binding?.property||hotelName())} · ${E(scopeLabel(S.scope))}</b><small>${S.selected.size} selected changes</small></div>${selectedPreview()}<label class="iga-confirm"><input id="igReviewed" type="checkbox" ${S.reviewed?'checked':''} ${!S.selected.size||S.busy?'disabled':''}><span>I reviewed the hotel, selected sales, sellers and amounts.</span></label><div class="iga-actions"><button class="btn gold" data-ig-apply ${!preferences().automation||!S.reviewed||!S.selected.size||S.busy?'disabled':''}>Apply ${S.selected.size} selected changes</button></div>${!preferences().automation?'<p class="iga-hint">Automation is off. Turn it on in Settings to apply reviewed changes.</p>':''}<p class="iga-hint">Live safety checks run automatically before each change. Cases that fail checks are held and explained in your results.</p></div>
      `;
    const review=root.querySelector('.iga-reviewbar'),actions=el('igReviewActions'),finished=S.runMode==='apply'&&S.job&&['done','error','stopped'].includes(S.job.state)&&!S.selected.size&&S.cycleAt<=Number(S.job.reviewedAt||0);if(finished&&actions){actions.innerHTML='<section class="iga-completion"><h3>'+E(S.job.state==='done'?'Run finished':S.job.state==='stopped'?'Run stopped':'Some changes need attention')+'</h3><p>'+E(S.job.note||'Open the run results for the verified outcome of each change.')+'</p>'+resultSummary(list(S.job.results))+'<button type="button" class="btn" data-ig-open-run>View full results</button></section>';}else if(review&&actions)actions.replaceChildren(review);renderGuide();if(S.screen==='monthly')W.MonthlyTally?.render(S,el('igMonthlyTally'));if(S.screen==='overview')W.InGaugeOverview?.render(S,el('igOverview'));if(S.screen==='quick'){W.MonthlyTally?.render(S,el('igMonthlyTally'));W.InGaugeQuickReview?.render(S,el('igQuickReviewPanel'));}renderTask();
  }
  const snapshotIndexes=new WeakMap();let searchTimer=0;
  function indexes(snapshot){
    if(!snapshot)return {records:new Map(),products:new Map(),people:new Map(),search:new Map()};let ix=snapshotIndexes.get(snapshot);
    if(!ix||ix.source!==snapshot.records||ix.catalog!==snapshot.products||ix.team!==snapshot.contributors){ix={source:snapshot.records,catalog:snapshot.products,team:snapshot.contributors,records:new Map(snapshot.records.map(r=>[r.id,r])),products:new Map(snapshot.products.map(p=>[p.id,p])),people:new Map(snapshot.contributors.map(p=>[p.id,p])),search:new Map(snapshot.records.map(r=>[r.id,[r.confirmation,r.id,r.room,r.product,r.seller].join(' ').toLowerCase()]))};snapshotIndexes.set(snapshot,ix);}return ix;
  }
  function renderProposals(rowsOnly=false){
    const root=el('igProposals');if(!root)return;if(!rowsOnly){clearTimeout(searchTimer);searchTimer=0;}const canEdit=!S.busy&&!S.switching&&!S.uploading&&!restoring&&S.snapshot?.complete&&Date.now()-S.snapshot.fetchedAt<=21600000;
    const drafts=S.snapshot?[...S.drafts.values()].filter(inScopeOperation):[],records=S.snapshot?.records.filter(inScopeRecord)||[],pending=records.filter(r=>r.status==='PENDING');
    const remaining=drafts.filter(op=>!op.completed&&!S.selected.has(op.key)),visible=S.view==='proposals'?remaining:S.view==='pending'?pending:records;
    const outcomeIndex=W.InGaugeReviewState?.index([...(S.history||[]),...(S.job?[{...S.job,tag:S.tag}]:[])],S.snapshot),ix=indexes(S.snapshot),q=S.query.toLowerCase(),matches=visible.filter(r=>!q||(S.view==='proposals'?[r.confirmation,r.recordId,r.values?.room,r.evidence,ix.products.get(r.productId)?.name,ix.people.get(r.contributorId)?.name].join(' ').toLowerCase():ix.search.get(r.id)||'').includes(q)),rows=matches.slice(0,S.limit);
    const readyCount=remaining.filter(op=>!operationIssue(op)).length;
    const toolbar=`<div class="iga-tabs" role="tablist">${[['proposals','Suggested changes',remaining.length],...(S.scope==='automatic'?[]:[['pending','Manual requests',pending.length]]),['records','Find an existing sale',records.length]].map(([k,n,count])=>`<button type="button" role="tab" aria-selected="${S.view===k}" class="${S.view===k?'on':''}" data-ig-view="${k}">${n}<span>${count}</span></button>`).join('')}</div><label class="iga-search"><span>Search confirmation, room, package or seller</span><input id="igSearch" type="search" value="${E(S.query)}" placeholder="Confirmation number…"></label>${S.analysisDone&&S.view==='proposals'?`<div class="iga-ready-tools"><span>${readyCount?readyCount+' changes ready for selection':'Review the held cases below before selecting them.'}</span><button type="button" class="btn" data-ig-select-ready ${S.busy||!readyCount?'disabled':''}>Select ready changes</button></div>`:''}
`;
    const content=`      <div class="iga-list">${rows.length?rows.map(r=>{
        if(S.view!=='proposals'){const shown=C.reportingRecord(r);return `<article class="iga-card"><header><div><b>Confirmation ${E(r.confirmation)}</b><p>${C.saleCategory(r)==='manual'?'Manual upsell':'Automatic package'} · ${E(r.product)} · ${E(r.seller||'Unassigned')}</p></div><span class="iga-status">${E(r.status)}</span></header><div class="iga-facts"><span>${E(S.snapshot.settings.currency)} ${money(shown.totalCents)}</span><span>${E(r.businessDate)}</span><span>Room ${E(r.room||'—')}</span><span>ID ${E(r.id)}</span></div>${shown.reportingOnly?'<p class="iga-hint">Reported at currency precision. Original API total: '+E(r.raw?.totalUpsellAmount??'unavailable')+'. Review the exact amount before editing.</p>':''}<div class="iga-actions">${r.status==='PENDING'&&actionEnabled('approve')?`<button class="btn" data-ig-record="${E(r.id)}" data-ig-action="approve" ${canEdit?'':'disabled'}>Review approval</button>`:''}<button class="btn" data-ig-record="${E(r.id)}" data-ig-action="edit" ${actionEnabled('edit')?'':'hidden'} ${canEdit?'':'disabled'}>Edit package</button><button class="iga-text" data-ig-record="${E(r.id)}" data-ig-action="deny" ${actionEnabled('deny')?'':'hidden'} ${canEdit?'':'disabled'}>Review denial</button><button class="iga-text" data-ig-record="${E(r.id)}" data-ig-action="delete" ${actionEnabled('delete')?'':'hidden'} ${canEdit?'':'disabled'}>Review removal</button></div></article>`;}
        const error=operationIssue(r),before=ix.records.get(r.recordId),product=ix.products.get(r.productId),person=ix.people.get(r.contributorId),lastOutcome=outcomeIndex?.get(W.InGaugeReviewState.signature(r));
        return `<article class="iga-card ${error||lastOutcome?'held':''}" ${lastOutcome?'data-ig-last-outcome="'+E(lastOutcome.state)+'"':''}><header><label class="iga-select"><input type="checkbox" data-ig-select="${E(r.key)}" ${S.selected.has(r.key)?'checked':''} ${error||r.completed||S.busy?'disabled':''}><span><small>${C.operationCategory(r,S.snapshot)==='manual'?'Manual upsell':'Automatic package'} · ${E(r.source)} · Posting ${E(r.values?.businessDate||before?.businessDate||'Unverified')}</small><b>Confirmation ${E(r.confirmation)}</b></span></label><span class="iga-status">${r.completed?'VERIFIED':lastOutcome?.state==='held'?'NOT SAVED':lastOutcome?'CHECK RESULT':E(r.action.toUpperCase())}</span></header><div class="iga-change"><div><small>Currently</small><p>${before?E(before.product)+' · '+E(before.seller||'Unassigned'):'Missing sale'}</p><b>${before?E(before.status)+' · '+E(S.snapshot.settings.currency)+' '+money(before.totalCents):'No new request confirmed'}</b></div><span aria-hidden="true">→</span><div><small>Proposed</small><p>${['add','edit'].includes(r.action)?E(product?.name||'Choose product')+' · '+E(person?.name||'Choose contributor'):E(r.action==='approve'?'Approve existing request':r.action==='deny'?'Deny existing request':'Remove existing request')}</p><b>${['add','edit'].includes(r.action)?E(r.statusAfter)+' · '+E(S.snapshot.settings.currency)+' '+money(r.values.totalCents):E(r.action==='approve'?'APPROVED':r.action==='deny'?'DENIED':'PURGED')}</b></div></div><details><summary>Evidence and explanation</summary><p>${E(r.evidence)}</p>${r.sellerFreezeEvidence?'<p>'+E(r.sellerFreezeEvidence)+'</p>':''}${r.reason?'<p>Reason: '+E(r.reason)+'</p>':''}<p>${r.recordId?'Existing record ID '+E(r.recordId):'Opera transaction '+E(r.transaction)} · ${E(r.values?.businessDate||before?.businessDate||'')}</p></details>${r.sellerFreeze?'<p class="iga-fixed-badge">📌 Seller fixed for this confirmation and package</p>':''}${lastOutcome?'<section class="iga-last-outcome" role="status"><b>'+E(lastOutcome.state==='held'?'Previous run did not save this change':'Previous run needs verification')+'</b><p>'+E(lastOutcome.note)+'</p><small>'+E(new Date(lastOutcome.at).toLocaleString('en-GB',{timeZone:'Asia/Dubai'}))+' · This item is still open; reviewing it alone does not mean it was saved in IN-Gauge.</small><button type="button" class="btn" data-ig-fetch '+(S.busy?'disabled':'')+'>Refresh live records</button></section>':''}${error?'<p class="iga-error">'+E(error)+'</p>':''}<button class="btn" data-ig-edit="${E(r.key)}" ${canEdit&&actionEnabled(r.action)?'':'disabled'}>Review details / assignment</button></article>`;
      }).join(''):`<div class="iga-empty"><b>${q?'No matching packages in '+scopeLabel(S.scope):S.selected.size?'Your selected changes are ready for review':S.analysisDone?'No suggested changes for this mode':S.snapshot?'Ready for your reports':'Choose a mode and add reports'}</b><p>${q?'Try another confirmation or room, check the dates, or choose Both to include all sale types.':S.selected.size?'Press Review & apply below to check the selected changes.':S.analysisDone?'Already matching sales need no update. Cases that need more matching or evidence remain in the detailed Audit and Manual sales views.':'Choose the reports for this mode, then press the check button. You can also review existing requests.'}</p></div>`}</div>${matches.length>S.limit?`<button type="button" class="btn" data-ig-more>Show more · ${rows.length} of ${matches.length}</button>`:''}`;
    const target=el('igProposalRows');if(rowsOnly&&target&&root.dataset.view===S.view){target.innerHTML=content;target.setAttribute('aria-busy','false');}else{root.dataset.view=S.view;root.innerHTML=toolbar+'<div id="igProposalRows">'+content+'</div>';}
  }
  function hydrateDiscovery(value){if(!value)return null;return {...value,hotels:list(value.hotels).map(h=>({...h,departments:list(h.departments)}))};}
  const actionLabel=action=>({add:'Added',edit:'Edited / fixed',approve:'Approved',deny:'Denied',delete:'Removed'})[action]||action||'Change';
  function resultSummary(results){const counts={applied:0,unchanged:0,tested:0,held:0,uncertain:0,verified:0};for(const r of results)if(r.state in counts)counts[r.state]++;return `<div class="iga-result-tally" role="status">${Object.entries({add:'Added',edit:'Edited / fixed',approve:'Approved',deny:'Denied',delete:'Removed'}).map(([action,label])=>{const count=results.filter(r=>r.state==='applied'&&r.action===action).length;return count?`<span><b>${count}</b> ${label}</span>`:'';}).join('')}${[['applied','Verified changes'],['verified','Verified after refresh'],['unchanged','Already correct'],['tested','Readiness passed'],['held','Held — not sent'],['uncertain','Needs verification']].filter(([k])=>counts[k]).map(([k,label])=>`<span><b>${counts[k]}</b> ${label}</span>`).join('')}</div>`;}
  function historyValues(value){if(!value)return '<p>No previous record</p>';return `<p>${E(value.product||value.productId||'')} · ${E(value.seller||value.contributorId||'')}<br>${E(value.status||'')} · Unit ${E(money(value.unitCents))} · Total ${E(money(value.totalCents))}<br>${E(value.chargeDays??'')} days · Room ${E(value.room||'—')}<br>Stay ${E(value.arrival||'—')} → ${E(value.departure||'—')}<br>Business date ${E(value.businessDate||'—')}<br>Memo: ${E(value.memo||'(blank)')}</p>`;}
  function resultDetails(r){return `${r.originalNote?'<details><summary>Original run message</summary><p>'+E(r.originalNote)+'</p></details>':''}${r.differences?.length?`<div class="iga-error">${list(r.differences).map(d=>`<p><b>${E(d.field)}</b>: requested ${E(d.expected??'(empty)')} · returned ${E(d.actual??'(empty)')}</p>`).join('')}</div>`:''}${r.before||r.requested||r.after?`<details><summary>Before, requested and final values</summary><div class="iga-history-values"><div><b>Before</b>${historyValues(r.before)}</div><div><b>Requested</b>${historyValues(r.requested)}</div>${r.after?`<div><b>Observed in IN-Gauge</b>${historyValues(r.after)}</div>`:''}</div>${r.reason?`<p>Why: ${E(r.reason)}</p>`:''}</details>`:''}`;}
  async function loadHistory(){
    if(!preferences().history)return;
    if(!allowed()||!db()||S.historyLoading)return;const hid=hotel(),binding=S.binding;S.historyLoading=true;S.historyError='';renderHistory();
    try{const rows=(await db().child('ingauge/jobs').orderByChild('reviewedAt').limitToLast(40).once('value')).val();if(hotel()!==hid||!sameTarget(binding,S.binding))return;S.history=Object.entries(rows||{}).map(([tag,j])=>({...j,tag})).filter(j=>{try{const p=JSON.parse(j.planJson);return p.mode==='apply'&&p.hotelId===hid&&sameTarget(p.binding,binding);}catch(_){return false;}}).sort((a,b)=>b.reviewedAt-a.reviewedAt);S.historyLoaded=true;}
    catch(error){S.historyError=error.message;}finally{S.historyLoading=false;renderHistory();if(S.screen==='monthly'&&!S.switching)W.MonthlyTally?.render(S,el('igMonthlyTally'));if(S.screen==='quick'&&!S.switching)W.InGaugeQuickReview?.render(S,el('igQuickReviewPanel'));}
  }
  function verifiedHistoryResult(row,op,plan,job,snapshot=S.snapshot){
    const observedAt=row.at||job.at||job.reviewedAt;
    if(row.state!=='uncertain'||!op||!snapshot?.complete||snapshot.invalidatedAt||!C.sameBinding(snapshot.binding,plan.binding)||!Number.isFinite(snapshot.fetchedAt)||!Number.isFinite(observedAt)||observedAt<(job.reviewedAt||0)||snapshot.fetchedAt<=observedAt)return row;
    const live=snapshot.records.find(r=>r.id===(row.recordId||op.recordId));
    if(!live||live.reportingOnly||live.propertyId!==plan.binding.propertyId||live.departmentId!==plan.binding.departmentId||!C.matches(op,live))return row;
    return {...row,state:'verified',after:live,differences:[],verifiedAt:snapshot.fetchedAt,originalNote:row.note,note:C.systemMemoNote(op,live)||'All reviewed values match the latest IN-Gauge record.'};
  }
  function renderHistory(){
    if(!preferences().history)return;
    const root=el('igHistory');if(!root)return;if(el('igHistoryDetails')&&!el('igHistoryDetails').open)return;root.innerHTML=`<header><div><h3>Change history</h3><p class="iga-hint">Saved runs for the selected IN-Gauge hotel, including earlier checks and changes. Older entries show the evidence saved at the time.</p></div><button class="btn" data-ig-history ${S.historyLoading?'disabled':''}>${S.historyLoading?'Loading…':'Refresh history'}</button></header>${S.historyError?`<p class="iga-error">${E(S.historyError)}</p>`:''}${S.history.length?S.history.map(j=>{let plan;try{plan=JSON.parse(j.planJson);}catch(_){return '';}const results=list(j.results).map(row=>verifiedHistoryResult(row,plan.operations.find(o=>o.key===row.key),plan,j)),verified=results.filter(r=>r.state==='verified').length,terminal=['done','error','stopped'].includes(j.state);return `<details class="iga-history-run"><summary><b>${E(new Date(j.reviewedAt).toLocaleString('en-GB',{timeZone:'Asia/Dubai'}))}</b> · ${j.test?'Readiness check':plan.sellerTransfer?'Seller transfer':'Reviewed changes'} · ${E(terminal?'Finished':'In progress')} · ${results.length}/${plan.operations.length}</summary><p>${E(plan.binding?.property)} · ${E(scopeLabel(plan.scope||'all'))}<br>${verified?verified+' earlier uncertain change'+(verified===1?'':'s')+' verified by the latest refresh.':E(j.note||j.state)}</p>${verified?'<details><summary>Original run outcome</summary><p>'+E(j.note||j.state)+'</p></details>':''}${sellerTransferProgress(j,list(j.results))}${plan.sellerTransfer&&!j.test&&terminal?`<button type="button" class="btn" data-ig-seller-history="${E(j.tag)}">Restore / redirect selected credit</button>`:''}${resultSummary(results)}${results.map(row=>{const op=plan.operations.find(o=>o.key===row.key),r={...row};if(op&&!r.requested){const product=S.snapshot?.products.find(p=>p.id===op.productId),person=S.snapshot?.contributors.find(p=>p.id===op.contributorId);r.requested={...op.values,status:({approve:'APPROVED',deny:'DENIED',delete:'PURGED'})[op.action]||op.statusAfter,product:product?.name||op.productId,seller:person?.name||op.contributorId};try{r.before=op.expected?JSON.parse(op.expected):null;}catch(_){}r.reason=op.reason||op.evidence||'';}const reconciled=r.state==='verified';return `<article><b>Confirmation ${E(r.confirmation)} · ${E(actionLabel(r.action||op?.action))}</b><button type="button" class="btn sm" data-ig-copy="${E(r.confirmation)}">Copy confirmation</button><p>${reconciled?'✓ Verified by the latest refresh; the saved values match your reviewed change.':r.state==='applied'?'✓ Saved and verified':r.state==='held'?'Held; no request sent':r.state==='uncertain'?'Request sent; final outcome needs verification':E(r.state)}${r.recordId?' · Record '+E(r.recordId):''}<br>${E(r.note||'')}</p>${resultDetails(r)}</article>`;}).join('')}${terminal&&results.length<plan.operations.length?`<p>${plan.operations.length-results.length} remaining changes were left for you to check.</p>`:''}</details>`;}).join(''):'<p class="iga-hint">No saved changes loaded yet. Refresh history to see earlier runs.</p>'}`;
  }
  const consoleUI={hidden:false,scroll:0,follow:true};
  try{consoleUI.hidden=localStorage.getItem('ho_ingauge_console_hidden_v1')==='1';}catch(_){}
  function toggleConsole(){
    const term=el('igRunConsole'),button=el('igConsoleToggle');if(!term||!button)return;
    if(!consoleUI.hidden){consoleUI.scroll=term.scrollTop;consoleUI.follow=term.scrollTop+term.clientHeight>=term.scrollHeight-40;}
    consoleUI.hidden=!consoleUI.hidden;term.hidden=consoleUI.hidden;button.textContent=consoleUI.hidden?'Show':'Hide';button.setAttribute('aria-expanded',String(!consoleUI.hidden));
    if(!consoleUI.hidden)term.scrollTop=consoleUI.follow?term.scrollHeight:consoleUI.scroll;
    try{localStorage.setItem('ho_ingauge_console_hidden_v1',consoleUI.hidden?'1':'0');}catch(_){}
  }
  function liveConsole(j){
    const terminal=['done','error','stopped'].includes(j.state),tag=stage=>({starting:'SYS',open:'NET',login:'AUTH',account:'AUTH',hotels:'HOTEL',products:'DATA',contributors:'DATA',records:'READ',preflight:'CHECK',apply:'APPLY',submit:'SEND',verify:'VERIFY',refresh:'READ'})[stage]||'BOT';
    const time=at=>Number.isFinite(Number(at))&&Number(at)>0?new Date(Number(at)).toLocaleTimeString('en-GB',{timeZone:'Asia/Dubai',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'--:--:--';
    const line=(at,kind,message)=>`<div class="iga-console-line"><time>${E(time(at))}</time><b class="tag-${kind.toLowerCase()}">${E(kind)}</b><span>${E(message)}</span></div>`;
    let lines=list(j.trace).map(t=>line(t.at,tag(t.stage),t.note||'')).join('');
    if(!lines)lines=line(j.reviewedAt,'SYS','Waiting for the cloud run…');
    if(j.stopRequested)lines+=line(j.stopRequestedAt,'STOP','Cancellation requested. Finishing any request already sent.');
    for(const r of list(j.results))lines+=line(r.at,r.state==='uncertain'?'ERR':r.state==='held'?'WARN':r.state==='applied'?'SAVE':'CHECK',actionLabel(r.action)+' · '+r.state+(r.confirmation?' · confirmation ••••'+String(r.confirmation).slice(-4):''));
    lines+=terminal?line(j.at||j.reviewedAt,j.state==='done'?'EXIT':j.state==='stopped'?'STOP':'ERR',j.note||(j.state==='done'?'Run finished.':j.state==='stopped'?'Run cancelled.':'Run stopped; review its results.')):'<div class="iga-console-line" aria-hidden="true"><time></time><span class="iga-console-cursor">▌</span></div>';
    return `<section class="iga-console" aria-label="Live automation console"><div class="iga-console-head"><span class="iga-console-mark" aria-hidden="true">&gt;_</span><span>Live console</span><button type="button" id="igConsoleToggle" data-ig-console-toggle aria-controls="igRunConsole" aria-expanded="${!consoleUI.hidden}">${consoleUI.hidden?'Show':'Hide'}</button></div><div class="iga-console-term" id="igRunConsole" role="region" aria-label="Automation activity" tabindex="0" ${consoleUI.hidden?'hidden':''}>${lines}</div></section>`;
  }
  function runCharacter(phase,state){
    const stop=[12,37,63,88][Math.max(0,phase)]||12,pose=state==='working'?['run','check','submit','verify'][Math.max(0,phase)]:state==='finished'?'done':'pause';
    const person=`<g class="iga-person-shadow"><ellipse cx="42" cy="108" rx="24" ry="4" fill="#081724" opacity=".22"/></g><g class="iga-person-body iga-person-personal"><g class="iga-leg rear"><path d="M39 67 34 86 45 103"/><path class="shoe" d="m43 103 12 2"/></g><g class="iga-leg front"><path d="m47 67 9 17-8 19"/><path class="shoe" d="m47 103 10 1"/></g><g class="iga-arm rear"><path d="m32 40-11 15 12 9" stroke="#bd815b"/><path d="m32 40-6 8" stroke="#204a5c" stroke-width="12"/></g><path d="M29 36q14-8 28 0l4 11-6 4 2 18q-14 6-28-1l2-19-7-4Z" fill="#235469"/><path d="M37 33q7 7 15 0" fill="none" stroke="#163d50" stroke-width="3"/><path d="m32 49 2 12m19-11-2 14m-16-3 9 2" stroke="#3b6b7c" stroke-width="1.2" opacity=".45" fill="none"/><path d="M33 68h21" stroke="#242e30" stroke-width="3"/><rect x="42" y="66" width="5" height="4" rx="1" fill="#61665c"/><path d="M39 27v9q6 4 11-1v-8" fill="#b97e57"/><ellipse cx="44" cy="19" rx="13" ry="15" fill="#d59a6e"/><path d="M33 17q-2 12 8 15l7 1-9-6-2-12Z" fill="#bb815c" opacity=".55"/><path class="iga-person-stubble" d="m34 24 4 6 7 4 7-3 4-6-4 2-3 3h-5l-5-3Z" fill="#40362e" opacity=".68"/><path d="M32 23q-6-16 6-21 13-7 22 6l-4 10-5-6-6 1-7-4-3 15Z" fill="#181e21"/><g class="iga-person-curls" fill="#181e21"><circle cx="34" cy="8" r="4"/><circle cx="40" cy="4" r="4.6"/><circle cx="47" cy="4" r="4.5"/><circle cx="54" cy="6" r="4.5"/><circle cx="57" cy="11" r="3.8"/><circle cx="50" cy="11" r="3.8"/><circle cx="43" cy="10" r="3.5"/><circle cx="37" cy="12" r="3.4"/></g><path d="M37 6q1-3 4-2m5 1q2-3 5 0m-8 4q2-2 4 0" fill="none" stroke="#384043" stroke-width="1.2" opacity=".65"/><ellipse cx="32" cy="21" rx="3" ry="4.3" fill="#ce9269"/><path d="m38 19 5-1m6 0 5 1" stroke="#312a26" stroke-width="1.8" stroke-linecap="round"/><path d="M39 22q2-2 4 0m7 0q2-2 4 0" fill="none" stroke="#46362c" stroke-width="1.2"/><circle cx="42" cy="22" r=".9" fill="#252b2b"/><circle cx="52" cy="22" r=".9" fill="#252b2b"/><path d="m50 23 3 3-3 1m-7 2 6 .4" fill="none" stroke="#955f45" stroke-width="1.2" stroke-linecap="round"/><g class="iga-person-earbud" fill="#f1f3ef"><ellipse cx="32" cy="21" rx="1.7" ry="2.2"/><rect x="31.4" y="21" width="1.5" height="5.1" rx=".7"/></g><g class="iga-arm front"><path d="m53 40 12 13-13 11" stroke="#d3996f"/><path d="m53 40 6 7" stroke="#235469" stroke-width="12"/><g class="iga-person-watch" transform="rotate(38 55 60)"><rect x="51" y="56" width="7" height="10" rx="1.5" fill="#202b2f"/><rect x="51.6" y="58" width="5.8" height="5" rx="1" fill="#111b22" stroke="#7a8485" stroke-width=".65"/></g><circle cx="52" cy="64" r="4" fill="#d3996f"/></g></g>`;
    return `<div class="iga-journey pose-${pose} ${state}" data-pose="${pose}" data-stop="${stop}" style="--to-stop:${stop}%;--from-stop:${stop}%" aria-hidden="true"><div class="iga-journey-stars"></div><div class="iga-journey-city"><svg viewBox="0 0 400 70" preserveAspectRatio="none"><defs><pattern id="igaCityWin" width="7" height="9" patternUnits="userSpaceOnUse"><rect x="2" y="3" width="2.4" height="3.2" fill="#e9c97a" opacity=".45"/></pattern></defs><g fill="#0a1b26"><rect x="-2" y="34" width="34" height="36"/><rect x="38" y="16" width="26" height="54"/><rect x="70" y="28" width="20" height="42"/><rect x="96" y="8" width="30" height="62"/><rect x="132" y="24" width="22" height="46"/><rect x="160" y="36" width="30" height="34"/><rect x="196" y="18" width="24" height="52"/><rect x="226" y="30" width="18" height="40"/><rect x="250" y="10" width="28" height="60"/><rect x="284" y="26" width="22" height="44"/><rect x="312" y="16" width="26" height="54"/><rect x="344" y="32" width="20" height="38"/><rect x="370" y="22" width="32" height="48"/></g><g fill="url(#igaCityWin)"><rect x="-2" y="34" width="34" height="36"/><rect x="38" y="16" width="26" height="54"/><rect x="70" y="28" width="20" height="42"/><rect x="96" y="8" width="30" height="62"/><rect x="132" y="24" width="22" height="46"/><rect x="160" y="36" width="30" height="34"/><rect x="196" y="18" width="24" height="52"/><rect x="226" y="30" width="18" height="40"/><rect x="250" y="10" width="28" height="60"/><rect x="284" y="26" width="22" height="44"/><rect x="312" y="16" width="26" height="54"/><rect x="344" y="32" width="20" height="38"/><rect x="370" y="22" width="32" height="48"/></g></svg></div><div class="iga-journey-floor"></div><span class="iga-journey-caption">HOTEL<span>OPS</span> <i>LIVE OPERATIONS</i></span><div class="iga-journey-track"><i></i></div><div class="iga-journey-stations">${[0,1,2,3].map((n)=>'<span class="'+(n===phase?'active':'')+'"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.6">'+['<path d="M5 27V8l11-4 11 4v19ZM12 27v-7h8v7M11 10h2m6 0h2m-10 5h2m6 0h2"/>','<rect x="5" y="6" width="22" height="17" rx="3"/><path d="M2 27h28M10 12h12m-12 5h8"/>','<path d="M8 23a7 7 0 0 1-1-14 10 10 0 0 1 18 3 6 6 0 0 1-1 12M16 29V14m-5 5 5-5 5 5"/>','<path d="M16 3 27 8v8c0 7-11 13-11 13S5 23 5 16V8Z"/><path d="m10 15 4 4 8-9"/>'][n]+'</svg></span>').join('')}</div><div class="iga-person-travel"><div class="iga-person-bob"><svg class="iga-person" viewBox="0 0 90 116">${person}<g class="iga-person-prop"><rect x="54" y="48" width="23" height="31" rx="3" fill="#eff8f8" stroke="#749eab"/><rect x="60" y="46" width="10" height="5" rx="2" fill="#daaa52"/><path d="M59 57h13m-13 5h10m-10 6h8" stroke="#739ba7" stroke-width="2"/><path class="iga-person-tick" d="m59 71 4 4 9-10" fill="none" stroke="#2d9f87" stroke-width="2.5"/></g><g class="iga-person-lens"><circle cx="65" cy="58" r="10" fill="#c5edf4" fill-opacity=".5" stroke="#e7b153" stroke-width="3"/><path d="m72 66 8 10" stroke="#183343" stroke-width="5" stroke-linecap="round"/><path class="iga-person-glint" d="m60 51 11 11" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity=".2"/></g><g class="iga-person-spark" fill="#f3c96b"><path d="M18 4l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/><path d="M70 0l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6Z"/><circle cx="80" cy="24" r="2.2"/></g></svg></div><span class="iga-person-speed"></span><span class="iga-person-dust"></span></div><div class="iga-journey-scan"></div></div>`;
  }
  function runAnimation(j){
    const terminal=['done','error','stopped'].includes(j.state),a=j.activity||{},stopping=!terminal&&j.stopRequested,results=list(j.results),attention=results.some(r=>['held','uncertain'].includes(r.state)),stage=j.stage||'starting';
    const phases=[['Connect','starting open login account hotels'],['Read & check','products contributors records reporting goals preflight'],['Submit','apply submit'],['Verify','verify refresh']];
    const active=phases.findIndex(p=>p[1].split(' ').includes(stage)),state=stopping?'stopping':terminal?(j.state==='done'&&!attention?'finished':'attention'):'working',hasEntry=!!a.confirmation,verified=results.filter(r=>['applied','unchanged'].includes(r.state)).length;
    const amount=n=>Number.isSafeInteger(n)?E(a.currency||'')+' '+money(n):'—';
    return `<section class="iga-live-scene ${state}" aria-label="Live automation view"><div class="iga-scene-top"><span class="iga-scene-lamp" aria-hidden="true"></span><b>${terminal?'Run result':stopping?'Stopping safely':'Live IN-Gauge activity'}</b><small>${hasEntry?'Entry '+E(a.index)+' of '+E(a.total):'Cloud connection'}</small></div>${runCharacter(active,state)}<div class="iga-scene-browser"><div class="iga-scene-address"><span aria-hidden="true">● ● ●</span><span>app.fpg-ingauge.com</span><span class="iga-scene-orbit" aria-hidden="true">${terminal?(j.state==='done'&&!attention?'✓':'!'):'↻'}</span></div><div class="iga-scene-content"><small>${E(S.binding?.property||hotelName())}</small><h3>${terminal?(j.state==='done'&&!attention?'Run complete':'Review the result'):stopping?'Finishing the current safe step':stage==='refresh'?'Refreshing monthly totals':stage==='verify'?'Verifying saved values':stage==='submit'?'Submitting your reviewed change':hasEntry?E(({add:'Adding a sale',edit:'Editing an existing sale',approve:'Approving a request',deny:'Denying an entry',delete:'Removing an entry'})[a.action]||'Checking a sale'):E(j.note||'Connecting to IN-Gauge')}</h3>${hasEntry?'<p class="iga-scene-booking">Confirmation <b>'+E(a.confirmation)+'</b> · Room <b>'+E(a.room||'—')+'</b></p><div class="iga-scene-entry"><div><b>'+E(a.product)+'</b><span>'+E(a.seller)+'</span><small>Record '+E(a.recordId||'New sale')+'</small></div><div><small>Current</small><b>'+amount(a.beforeCents)+'</b></div><div><small>Reviewed</small><b>'+amount(a.requestedCents)+'</b></div></div>':'<div class="iga-scene-connection" aria-hidden="true"><span>HotelOps</span><i></i><span>IN-Gauge</span></div>'}<div class="iga-scene-telemetry" aria-label="Automation telemetry"><span><i></i><b>${terminal?'FINAL':stopping?'SAFE STOP':'LIVE'}</b></span><span><b>${E(String(stage).toUpperCase())}</b><small>worker stage</small></span><span><b>${verified}</b><small>saved</small></span><span><b>${results.filter(r=>r.state==='held'||r.state==='uncertain').length}</b><small>attention</small></span></div><p class="iga-scene-now" role="status"><span class="iga-scene-pulse" aria-hidden="true"></span>${E(stopping?'Cancellation requested; verifying any request already sent.':j.note||'Waiting for the cloud computer to report its first step.')}</p></div></div><ol class="iga-scene-phases" aria-label="Reported automation stages">${phases.map(([name],i)=>'<li class="'+(!terminal&&!stopping&&i===active?'active':'')+'"><span aria-hidden="true">'+(i+1)+'</span>'+name+'</li>').join('')}</ol><p class="iga-scene-foot">${terminal?E(j.note||'Open the results below for each entry.'):verified+' saved / already correct · '+results.filter(r=>r.state==='held').length+' held · '+results.filter(r=>r.state==='uncertain').length+' need verification'}<small>Animation follows worker updates. Amounts shown are the reviewed values; submission is confirmed by the saved result.</small></p></section>`;
  }
  let runClock=0;
  function updateRunClock(){
    const target=el('igRunElapsed'),j=S.job;if(!target||!j)return;const start=Number(j.reviewedAt)||Date.now(),end=['done','error','stopped'].includes(j.state)?Number(j.at)||start:Date.now(),seconds=Math.max(0,Math.floor((end-start)/1000));target.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
  }
  const runTitle=()=>S.job?.sellerTransfer?'Move upsells':S.runMode==='discover'?'Connect IN-Gauge':S.runMode==='snapshot'?'Fetch IN-Gauge records':S.job?.test?'Check selected changes':'Apply reviewed changes';
  function closeRun(closed=false){clearInterval(runClock);runClock=0;S.runShown=false;if(el('igRunWindow'))el('igRunWindow').hidden=true;W.hoRuns?.[closed?'closed':'minimized']?.('ingauge');}
  let cancellingTag='';
  async function cancelRun(){
    const tag=S.tag;if(!tag||!S.job||!['queued','running'].includes(S.job.state)||S.job.stopRequested||cancellingTag===tag)return;
    if(!allowed()||!db())throw Error('An owner or manager must cancel this automation.');
    cancellingTag=tag;S.autoAnalyse=false;S.findAfterFetch=false;renderRun();
    try{await db().child('ingauge/jobs/'+tag).update({stopRequested:true,stopRequestedAt:Date.now(),stopRequestedBy:W.firebase?.auth?.().currentUser?.uid||''});if(S.tag===tag){S.job={...S.job,stopRequested:true};renderRun();}}
    finally{if(cancellingTag===tag)cancellingTag='';renderRun();}
  }
  function openRun(){open();S.runShown=true;let modal=el('igRunWindow');if(!modal){modal=D.createElement('div');modal.id='igRunWindow';modal.className='iga-overlay';modal.hidden=true;D.body.appendChild(modal);modal.addEventListener('click',e=>{if(e.target===modal||e.target.closest('[data-ig-run-minimise]'))closeRun();else if(e.target.closest('[data-ig-run-close]'))closeRun(true);else if(e.target.closest('[data-ig-console-toggle]'))toggleConsole();else if(e.target.closest('[data-ig-stop]'))cancelRun().catch(error=>{notify(error.message,'err');S.error=error.message;renderControls();});else if(e.target.closest('[data-ig-run-next]')){closeRun();const target=S.runMode==='discover'?'igConfiguration':S.runMode==='snapshot'&&S.screen==='monthly'?'igMonthlyTally':S.runMode==='snapshot'&&!S.analysisDone?'igControls':'igProposals';el(target)?.scrollIntoView({behavior:'smooth',block:'start'});if(S.runMode==='discover'){if(el('igSetupDetails'))el('igSetupDetails').open=true;const details=el('igConfiguration')?.querySelector('details');if(details)details.open=true;el('igProperty')?.focus();}}});}modal.hidden=false;clearInterval(runClock);runClock=S.job&&['queued','running'].includes(S.job.state)?setInterval(updateRunClock,1000):0;renderRun();updateRunClock();}
  function sellerTransferProgress(j,results){
    let plan;try{plan=JSON.parse(j.planJson||'null');}catch(_){return '';}
    const p=W.InGaugeSellerTransfer?.progress(plan,results);if(!p)return '';
    const currency=S.snapshot?.settings.currency||'AED';
    return '<section class="iga-run-outcome-card"><span class="iga-eyebrow">SELLER TRANSFER</span><h3>'+p.moved+' / '+p.requested+' sales moved · '+E(currency)+' '+money(p.movedCents)+'</h3><p>Selected total: '+E(currency)+' '+money(p.requestedCents)+' · Already at destination: '+p.already+' · Held: '+p.held+' · Needs verification: '+(p.uncertain+p.unverified)+' · Remaining: '+p.remaining+'</p><small>Only saved changes verified in IN-Gauge count as moved.</small></section>';
  }
  function renderRun(){
    renderGuide();const box=el('igRunBox');if(!box)return;const j=S.job;const empty=el('igRunEmpty');if(empty)empty.hidden=!!j;if(!j){box.hidden=true;return;}box.hidden=false;box.dataset.state=j.state;
    const terminal=['done','error','stopped'].includes(j.state),results=list(j.results),attention=j.state==='done'&&results.some(r=>['held','uncertain'].includes(r.state)),success=j.state==='done'&&!attention;box.dataset.outcome=attention?'attention':j.state;
    const next=attention?'Some reviewed changes were not saved. Read the held result for each confirmation before reviewing or retrying it.':success?(S.runMode==='snapshot'&&S.screen==='monthly'?'Your comparison is ready. Check the totals and any report-scope warnings below.':S.runMode==='snapshot'&&S.analysisDone?'Your '+scopeLabel(S.scope)+' results are ready. Review the suggested changes below.':S.runMode==='discover'?'Choose the hotel and Front Desk department, then press Use selected hotel.':S.runMode==='snapshot'?'The records are loaded. Upload Opera reports, then Check Opera reports.':j.test?'This earlier check finished without changing financial records. Review your selection before applying.':'Review the results below, then refresh IN-Gauge before another audit.') : '';
    const stopping=!terminal&&(j.stopRequested||cancellingTag===S.tag),label=stopping?'Cancelling':attention?'Needs attention':success?'Completed':j.state==='error'?'Stopped with a problem':j.state==='stopped'?'Stopped':j.state==='queued'?'Starting cloud computer':'Working';
    const signature=JSON.stringify([S.tag,j.state,j.note,j.stage,j.activity,j.trace,j.results,j.stopRequested,cancellingTag===S.tag,next]);
    if(box.dataset.signature!==signature){box.dataset.signature=signature;box.innerHTML=`<header><div><span class="iga-eyebrow">IN-GAUGE CLOUD RUN</span><h3>${E(runTitle())} · ${E(label)}</h3></div><div class="iga-actions"><button class="btn" data-ig-open-run>${terminal?'View result':'Show progress'}</button>${!terminal?`<button type="button" class="btn" data-ig-stop ${stopping?'disabled':''}>${stopping?'Cancel requested':'Cancel automation'}</button>`:''}</div></header><p>${E(stopping?'Cancel requested. Stopping at the next safe point; an already sent request will be verified.':j.note||'Starting the cloud computer. Browser setup and sign-in can take a moment.')}</p>${next?`<p class="iga-next"><b>Next step</b> ${E(next)}</p>`:''}`;}
    const modal=el('igRunWindow');if(!modal||!S.runShown)return;
    if(modal.dataset.signature===signature)return;modal.dataset.signature=signature;
    const activityOpen=modal.dataset.jobTag===S.tag&&!!modal.querySelector('.iga-run-technical')?.open,previousTerm=el('igRunConsole'),previousJourney=modal.querySelector('.iga-journey'),previousBody=modal.querySelector('.iga-editor-body'),bodyScroll=previousBody?.scrollTop||0,restoreFocus=['igConsoleToggle','igRunConsole','igRunActivityToggle'].includes(D.activeElement?.id)?D.activeElement.id:'';
    if(modal.dataset.jobTag!==S.tag){consoleUI.scroll=0;consoleUI.follow=true;}else if(previousTerm&&!consoleUI.hidden){consoleUI.scroll=previousTerm.scrollTop;consoleUI.follow=previousTerm.scrollTop+previousTerm.clientHeight>=previousTerm.scrollHeight-40;}modal.dataset.jobTag=S.tag;
    const progress=terminal?100:Math.max(5,Math.min(95,({starting:8,open:15,login:25,account:40,hotels:55,products:65,contributors:75,records:85,preflight:60,apply:90,submit:92,verify:94,refresh:95})[j.stage]||5));
    modal.innerHTML=`<section class="iga-editor iga-run-window" role="dialog" aria-modal="true" aria-labelledby="igRunTitle"><header class="iga-run-header"><span class="iga-run-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 17h11a3.5 3.5 0 0 0 .5-7 5.5 5.5 0 0 0-10.6-.8A4 4 0 1 0 6.5 17Z"/></svg></span><div class="iga-run-heading"><span class="iga-eyebrow">${terminal?'FINISHED RUN':'LIVE CLOUD RUN'}</span><h2 id="igRunTitle">${E(runTitle())}</h2><p>${E(S.binding?.property||hotelName())} · <time id="igRunElapsed" aria-label="Elapsed run time">0:00</time></p><p>${E(label)} · ${j.test?'Read-only check':'Reviewed changes'}</p></div><button type="button" data-ig-run-minimise aria-label="Minimise progress" title="Minimise; the run keeps going">–</button><button type="button" data-ig-run-close aria-label="Close progress" title="Close window; reopen from Cloud runs">×</button></header><div class="iga-editor-body iga-run-columns"><section class="iga-run-primary" aria-label="Run progress"><div class="iga-neorcha-bar ${attention?'attention':success?'done':j.state==='error'?'error':j.state==='stopped'?'stopped':''}" role="progressbar" aria-label="Run stage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress}"><i style="width:${progress}%"></i></div>${runAnimation(j)}${runSteps(j)}${sellerTransferProgress(j,results)}${results.length?'<section class="iga-run-outcome-card"><span class="iga-eyebrow">RUN OUTCOMES</span>'+resultSummary(results)+'</section>':''}<div class="iga-run-status ${attention?'attention':success?'done':j.state==='error'?'error':j.state==='stopped'?'stopped':''}"><p role="status">${E(stopping?'Cancel requested. Stopping at the next safe point; an already sent request will be verified.':j.note||'Starting the cloud computer. Browser setup and sign-in can take a moment.')}</p></div>${next?`<div class="iga-next"><b>Next step</b><p>${E(next)}</p><button type="button" class="btn gold" data-ig-run-next>${S.runMode==='discover'?'Choose hotel':S.runMode==='snapshot'?(S.screen==='monthly'?'View monthly totals':S.analysisDone?'Review suggested changes':'Check Opera reports'):'Return to review list'}</button></div>`:''}
      </section><section class="iga-run-secondary" aria-label="Run activity and results"><details class="iga-run-technical" ${activityOpen?'open':''}><summary id="igRunActivityToggle">Activity log <span>Sign-in, checks and save receipts</span></summary>${liveConsole(j)}</details>
      ${results.length?`<div class="iga-run-results">${results.map(r=>`<div><b>${E(r.confirmation)}</b><button type="button" class="btn sm" data-ig-copy="${E(r.confirmation)}">Copy confirmation</button><span>${E(r.state)}</span><p>${E(actionLabel(r.action))} · ${E(r.note)}</p>${resultDetails(r)}${r.recordId?'<small>Record '+E(r.recordId)+'</small>':''}</div>`).join('')}</div>`:''}
      <p class="iga-hint">Close window keeps the automation running; reopen it from Cloud runs. Cancel automation stops before the next change. A request already sent is verified and kept in history. Seller moves can be restored or redirected through Move upsells → Past moves; other changes need their dedicated review.</p>${j.run?`<details><summary>Technical details</summary><p><a href="${E(j.run)}" target="_blank" rel="noopener">GitHub diagnostic log ↗</a></p></details>`:''}</section></div><footer><button type="button" class="btn" data-ig-run-close>${terminal?'Close':'Close window'}</button>${!terminal?`<button type="button" class="btn" data-ig-stop ${stopping?'disabled':''}>${stopping?'Cancel requested':'Cancel automation'}</button>`:''}</footer></section>`;
    const journey=modal.querySelector('.iga-journey');if(journey&&previousJourney&&previousJourney.dataset.pose===journey.dataset.pose&&previousJourney.dataset.stop===journey.dataset.stop)journey.replaceWith(previousJourney);else if(journey&&previousJourney&&journey.classList.contains('working')){journey.style.setProperty('--from-stop',previousJourney.dataset.stop+'%');journey.classList.add('arriving');}
    const term=el('igRunConsole');if(term&&!consoleUI.hidden)term.scrollTop=consoleUI.follow?term.scrollHeight:consoleUI.scroll;const body=modal.querySelector('.iga-editor-body');if(body)body.scrollTop=bodyScroll;if(restoreFocus)el(restoreFocus)?.focus({preventScroll:true});updateRunClock();if(terminal){clearInterval(runClock);runClock=0;}
  }
  function render(){renderGuide();renderHistory();renderScope();renderConfiguration();renderControls();renderProposals();renderRun();}
  function open(){const entering=el('igWorkspace')?.hidden!==false;mount();if(entering&&W.InGaugeSettings&&!S.busy&&!S.selected.size&&!S.editing){const p=preferences();S.screen=p.landing==='overview'&&W.InGaugeOverview?'overview':p.landing==='monthly'&&p.monthly?'monthly':'work';S.task=p.landing==='edit'&&p.find?'edit':'audit';S.view=S.task==='edit'?'records':'proposals';}restoreHotel().catch(error=>{S.error=error.message;renderControls();});if(W.showPanel)W.showPanel('package-audit');for(const id of ['pkgMainView','pkgRulesView','pkgMemoryView','pkgSettingsView','muView','manualUpsellView'])if(el(id))el(id).hidden=true;el('igWorkspace').hidden=false;D.querySelectorAll('#pkgTabs [data-v]').forEach(b=>{const on=b.dataset.v==='ingauge';b.classList.toggle('on',on);b.setAttribute('aria-selected',String(on));});render();}
  let restoredHotel='',restoring=false;
  async function restoreHotel(){
    if(!db()||!hotel()||restoring||restoredHotel===hotel())return;
    const hid=hotel(),ref=db();restoring=true;
    try {
      if(restoredHotel&&restoredHotel!==hid){closeEditor(false);if(S.unwatch)S.unwatch();S.binding=null;S.discovery=null;S.snapshot=null;S.uploading=false;S.switching=false;S.drafts.clear();S.selected.clear();S.job=null;S.busy=false;S.history=[];S.historyError='';S.historyLoaded=false;S.task='edit';S.screen='monthly';S.overviewSnapshot=null;S.overviewGoal=null;S.overviewMonth=today().slice(0,7);S.auditStep='reports';S.targetKey='';S.independent=false;S.targetContext={};S.reports={};S.reportFiles={};S.targetPdf={events:{},files:[]};S.reservationText='';S.targetIngauge=null;S.manualResult=null;S.autoResults=[];S.findAfterFetch=false;S.cycleAt=0;invalidate();}
      const [bindingValue,latestValue,jobValue,discoveryValue]=await Promise.all(['ingauge/binding','ingauge/latestSnapshot','ingauge/latestJob','ingauge/discovery'].map(key=>ref.child(key).once('value')));
      const binding=bindingValue.val(),latest=latestValue.val();let latestTag=jobValue.val();
      const [snapshotValue,runValue]=await Promise.all([latest?ref.child('ingauge/snapshots/'+latest).once('value'):null,latestTag?ref.child('ingauge/jobs/'+latestTag).once('value'):null]);
      const snapshot=snapshotValue?.val();let job=runValue?.val();const discovery=discoveryValue.val();
      if(hotel()!==hid)return;
      try{const mode=localStorage.getItem('ho_ingauge_scope_v1:'+hid);if(['manual','automatic','all'].includes(mode))S.scope=mode;}catch(_){}
      S.legacyBinding=await legacyContext(ref);if(hotel()!==hid)return;S.binding=binding;if(binding){const target=await prepareTarget(binding,ref);if(hotel()!==hid)return;S.targetKey=target.key;S.independent=target.independent;S.targetContext=target.context;}restorePeriod();await restoreUploads(ref,S.targetKey,hid,S.from.slice(0,7));if(hotel()!==hid)return;try{S.task=localStorage.getItem('ho_ingauge_task_v1:'+hid)==='audit'?'audit':'edit';}catch(_){}if(!S.drafts.size)S.view=S.task==='edit'?'records':'proposals';
      if(!job){const jobs=(await ref.child('ingauge/jobs').orderByChild('reviewedAt').limitToLast(1).once('value')).val();const last=Object.entries(jobs||{})[0];if(last){latestTag=last[0];job=last[1];}}
      if(hotel()!==hid)return;
      if(discovery)S.discovery=hydrateDiscovery(discovery);
      if(job){let plan;try{plan=JSON.parse(job.planJson);}catch(_){}if(plan?.hotelId===hid&&(plan.mode==='discover'||C.sameBinding(plan.binding,binding))){S.tag=latestTag;S.job=job;S.runMode=plan.mode;S.busy=['queued','running'].includes(job.state);if(plan.mode==='discover'&&job.state==='done'&&job.result)S.discovery=hydrateDiscovery(job.result);if(S.busy)watchJob(latestTag,plan);}}
      if(snapshot?.complete&&snapshot.hotelId===hid&&C.sameBinding(snapshot.binding,binding)){S.snapshot=hydrate(snapshot);importSnapshot();}if(S.screen==='overview')await loadOverview();
      restoredHotel=hid;render();if(el('igHistoryDetails')?.open||S.screen==='monthly'&&W.InGaugeMonthlyAssistant&&preferences().history)loadHistory();
    }finally{restoring=false;renderScope();renderConfiguration();renderControls();}
  }
  function mount(){
    const tabs=el('pkgTabs'),main=el('pkgMainView');if(!tabs||!main)return false;if(el('igWorkspace'))return true;
    const tab=D.createElement('button');tab.type='button';tab.dataset.v='ingauge';tab.setAttribute('role','tab');tab.textContent='IN-Gauge automation';tab.onclick=open;tabs.insertBefore(tab,tabs.querySelector('[data-v="rules"]'));
    tabs.addEventListener('click',e=>{const v=e.target.closest('[data-v]');if(v&&v.dataset.v!=='ingauge')el('igWorkspace').hidden=true;},true);
    const root=D.createElement('section');root.id='igWorkspace';root.className='iga';root.hidden=true;
    root.innerHTML=`<header class="iga-simple-header"><div><span class="iga-eyebrow">UPSELLS</span><h2>Package audit</h2><p data-ig-optional>Compare the month. Review each change. See the verified result.</p></div><div class="iga-header-tools"><button type="button" id="igSettingsButton" class="btn iga-settings-trigger" data-ig-settings aria-haspopup="dialog"><span aria-hidden="true">⚙</span> Settings</button><button type="button" class="btn" id="igReviewSelection" data-ig-review-selection hidden></button></div></header>
<nav class="iga-task-tabs" aria-label="Choose your task"><button type="button" data-ig-quick-review aria-pressed="false">Review list</button><button type="button" data-ig-overview aria-pressed="false">Team overview</button><button type="button" data-ig-monthly aria-pressed="true">Monthly close</button><button type="button" data-ig-task="audit" aria-pressed="false">Review packages</button><button type="button" data-ig-task="edit" aria-pressed="false">Find a sale</button></nav>
<details id="igSetupDetails" class="iga-setup"><summary id="igSetupSummary">Connect your IN-Gauge hotel</summary><section id="igStepHotel"><div id="igConfiguration" class="iga-panel"></div></section></details>
${W.HoAutomationHelp?.html('audit')||''}
<p id="igWorkspaceError" class="iga-error" role="alert" hidden></p><section id="igEasyActions" class="iga-easy-actions" hidden></section><section id="igOperaReportSource" class="iga-panel iga-opera-source" hidden></section><section id="igRunBox" class="iga-panel iga-run-activity" hidden></section>
<section id="igQuickReviewPanel" class="qr-panel" aria-label="Package review list" hidden></section>
<section id="igOverview" class="igo" aria-label="IN-Gauge daily team overview" hidden></section>
<section id="igMonthlyTally" class="mt-panel" aria-label="Monthly Opera and IN-Gauge totals"></section>
<div id="igWorkflowContext" class="iga-workflow-context" hidden></div>
<nav id="igStepNav" class="iga-step-nav" aria-label="Audit steps"></nav>
<section id="igStepReports" class="iga-flow-step"><header class="iga-step-heading"><b>1</b><div><h3 id="igFindTitle">Find a package</h3><p id="igFindIntro" data-ig-optional>Search your live data; no Opera report is required for a direct edit.</p></div></header><div id="igQuickFind" class="iga-quick-find"><label for="igQuickSearch">Confirmation, room, package or seller</label><div><input id="igQuickSearch" type="search" placeholder="Enter a confirmation or room…"><button type="button" id="igQuickFindButton" class="btn gold" data-ig-find>Find package</button></div></div><details id="igWorkOptions" class="iga-work-options"><summary id="igWorkOptionsLabel">Reports and dates</summary><section id="igStepScope"><div id="igScope"></div></section><div id="igReportFiles" hidden><p id="igReportHelp" class="iga-hint"></p><div class="iga-uploads">${[['journal','Opera journal','.txt,.tsv','Manual charges and original notes'],['reservations','Reservation Detail','.txt,.tsv','Confirmations, guests, rooms and dates'],['changes','Opera Changes Logs · both PDFs','.pdf,.PDF','New Reservation + Update Reservation · select both, or add one at a time']].map(([k,n,a,h])=>`<label class="iga-upload" data-ig-upload="${k}"><span>${n}</span><small>${h}</small><input type="file" data-ig-file="${k}" accept="${a}" ${k==='changes'?'multiple':''}><b id="igFile-${k}">Choose report</b></label>`).join('')}</div></div><div id="igControls"></div></details></section>
<section id="igStepReview" class="iga-flow-step"><header class="iga-step-heading"><b>2</b><div><h3 id="igReviewTitle">Sales to review</h3><p id="igReviewHint" data-ig-optional>Review the seller, amount and reason before saving each change.</p></div></header><div id="igProposals"></div></section>
<section id="igStepRun" class="iga-flow-step"><header class="iga-step-heading"><b>3</b><div><h3>Apply your saved changes</h3><p>Check the hotel and selected sales below. Apply starts the changes you approve.</p></div></header><button type="button" id="igBackToReview" class="iga-back" data-ig-back-selection>← Back to review</button><div id="igReviewActions"></div><p id="igRunEmpty" class="iga-hint">Run progress and close/cancel controls appear here.</p></section>
<div id="igSelectionBar" class="iga-selection-bar" hidden></div>
<details id="igHistoryDetails" class="iga-history-details"><summary>Past changes and full history</summary><section id="igStepHistory"><section id="igHistory" class="iga-panel iga-history"></section></section></details>`;
    main.parentNode.insertBefore(root,main.nextSibling);
    root.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const act=async()=>{S.error='';if(b.hasAttribute('data-ig-easy-review'))await W.InGaugeEasyUI.open(b);else if(b.hasAttribute('data-ig-opera-reports'))await W.OperaAuditBridge.collect();else if(b.hasAttribute('data-ig-opera-progress'))await W.OperaScan.open();else if(b.hasAttribute('data-ig-seller-history'))await W.InGaugeEasyUI.transfer(b,{historyTag:b.dataset.igSellerHistory});else if(b.hasAttribute('data-ig-seller-transfer'))await W.InGaugeEasyUI.transfer(b);else if(b.hasAttribute('data-ig-seller-rules'))await W.InGaugeEasyUI.rules(b);else if(b.hasAttribute('data-ig-quick-review'))showQuickReview();else if(b.hasAttribute('data-ig-back-selection'))returnToReview();else if(b.hasAttribute('data-ig-overview'))await showOverview();else if(b.dataset.igAuditStep)auditStep(b.dataset.igAuditStep);else if(b.hasAttribute('data-ig-settings'))openSettings(b);else if(b.hasAttribute('data-ig-monthly'))showMonthly();else if(b.hasAttribute('data-ig-review-selection'))showReviewSelection();else if(b.dataset.igTask)setTask(b.dataset.igTask);else if(b.hasAttribute('data-ig-current-month'))choosePeriod({from:today().slice(0,7)+'-01',to:today()});else if(b.hasAttribute('data-ig-find'))await findPackage();else if(b.hasAttribute('data-ig-more')){S.limit+=20;renderProposals(true);}else if(b.dataset.igStepTarget){el(b.dataset.igStepTarget)?.scrollIntoView({behavior:'smooth',block:'start'});}else if(b.hasAttribute('data-ig-history'))await loadHistory();else if(b.dataset.igScope)setScope(b.dataset.igScope);else if(b.hasAttribute('data-ig-select-ready')){S.selected.clear();for(const op of S.drafts.values())if(inScopeOperation(op)&&!op.completed&&!operationIssue(op))S.selected.add(op.key);invalidate();renderProposals();renderControls();}else if(b.hasAttribute('data-ig-open-run'))openRun();else if(b.hasAttribute('data-ig-discover'))await discover();else if(b.hasAttribute('data-ig-bind'))await saveBinding();else if(b.hasAttribute('data-ig-refresh-reference'))await fetchSnapshot(true);else if(b.hasAttribute('data-ig-fetch'))await fetchSnapshot();else if(b.hasAttribute('data-ig-check'))await checkReports();else if(b.hasAttribute('data-ig-apply'))await startApply();else if(b.dataset.igView){S.view=b.dataset.igView;S.limit=20;renderProposals();}else if(b.dataset.igUnselect)unselectChange(b.dataset.igUnselect);else if(b.dataset.igEdit)edit(b.dataset.igEdit,b);else if(b.dataset.igRecord)editRecord(b.dataset.igRecord,b.dataset.igAction,b);else if(b.hasAttribute('data-ig-stop'))await cancelRun();};act().catch(error=>{S.error=error.message;renderControls();notify(error.message,'err');});});
    root.addEventListener('change',e=>{
      if(e.target.dataset.igFile&&e.target.files[0])upload(e.target.dataset.igFile,Array.from(e.target.files)).catch(error=>{S.error=error.message;renderControls();}).finally(()=>{e.target.value='';});
      else if(e.target.id==='igProperty')renderDepartments();
      else if(e.target.id==='igReviewed'){S.reviewed=e.target.checked;renderControls();}
      else if(e.target.dataset.igSelect){if(e.target.checked&&operationIssue(S.drafts.get(e.target.dataset.igSelect))){e.target.checked=false;S.error='This change is not available. Review its settings and details.';renderControls();return;}e.target.checked?S.selected.add(e.target.dataset.igSelect):S.selected.delete(e.target.dataset.igSelect);invalidate();renderControls();renderProposals();}
      else if(['igFrom','igTo'].includes(e.target.id)){try{choosePeriod({...activePeriod(),[e.target.id==='igFrom'?'from':'to']:e.target.value});}catch(error){S.error=error.message;renderControls();notify(error.message,'err');}}
    });
    root.addEventListener('input',e=>{if(e.target.id==='igSearch'){S.query=e.target.value;S.limit=20;clearTimeout(searchTimer);const rows=el('igProposalRows');if(rows){rows.setAttribute('aria-busy','true');rows.querySelectorAll('button,input[type=checkbox]').forEach(control=>control.disabled=true);}searchTimer=setTimeout(()=>{searchTimer=0;renderProposals(true);},90);}else if(e.target.id==='igQuickSearch')S.query=e.target.value;});
    root.addEventListener('keydown',e=>{if(e.target.id==='igQuickSearch'&&e.key==='Enter'){e.preventDefault();findPackage().catch(error=>{S.error=error.message;renderControls();});}});
    el('igHistoryDetails').addEventListener('toggle',()=>{if(el('igHistoryDetails').open){if(!S.historyLoaded)loadHistory();else renderHistory();}});

    render();return true;
  }
  async function loadOverview(){
    if(!S.binding||!S.targetKey||!db())return;const ref=db(),key=S.targetKey,month=S.overviewMonth,binding=C.binding(S.binding);S.overviewLoading=true;
    try{const saved=(await ref.child('ingauge/targets/'+key+'/overview/'+month).once('value')).val();if(db()!==ref||S.targetKey!==key||S.overviewMonth!==month||!C.sameBinding(binding,S.binding))return;
      S.overviewGoal=saved?.goal||null;const cached=saved?.snapshotId?(await ref.child('ingauge/snapshots/'+saved.snapshotId).once('value')).val():null;
      if(db()!==ref||S.targetKey!==key||S.overviewMonth!==month||!C.sameBinding(binding,S.binding))return;
      if(cached?.hotelId===hotel()&&C.sameBinding(cached.binding,S.binding))S.overviewSnapshot=hydrate(cached);
      if(saved?.changedAt)for(const snapshot of [S.snapshot,S.overviewSnapshot])if(snapshot&&snapshot.fetchedAt<=saved.changedAt&&C.sameBinding(snapshot.binding,binding)){snapshot.complete=false;snapshot.invalidatedAt=saved.changedAt;}
    }finally{S.overviewLoading=false;if(S.screen==='overview')W.InGaugeOverview?.render(S,el('igOverview'));}
  }
  async function showOverview(){S.screen='overview';S.error='';render();el('igWorkspace')?.scrollIntoView({behavior:'instant',block:'start'});await loadOverview();}
  async function chooseOverviewMonth(month){
    if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run or upload.');const period=W.InGaugeOverview.period(month);if(period.future)throw Error('Choose the current month or an earlier month.');
    S.overviewMonth=month;S.overviewGoal=null;S.overviewSnapshot=null;S.error='';render();await loadOverview();
  }
  async function refreshOverview(){
    if(!S.binding)throw Error('Connect your IN-Gauge hotel first.');const p=W.InGaugeOverview.period(S.overviewMonth);if(p.future)throw Error('Choose the current month or an earlier month.');
    return job({schema:2,mode:'snapshot',purpose:'overview',includeGoals:true,hotelId:hotel(),binding:C.binding(S.binding),from:p.from,to:p.to},true);
  }
  async function saveOverviewGoal(value){
    if(!allowed()||!db()||!S.targetKey||!S.binding)throw Error('Connect as an owner or manager to save this hotel’s goal.');if(S.busy||S.switching||S.uploading||restoring)throw Error('Wait for the current run or upload.');
    const snapshot=W.InGaugeOverview.source(S),currency=snapshot?.settings?.currency,cents=C.cents(value);if(!currency)throw Error('Refresh IN-Gauge to verify the hotel currency.');if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Enter a positive monthly revenue goal with at most two decimals.');
    const ref=db(),key=S.targetKey,month=S.overviewMonth,goal={schema:1,source:'HotelOps manager goal',binding:C.binding(S.binding),month,currency,cents,savedAt:Date.now(),savedBy:W.firebase?.auth?.().currentUser?.uid||''};
    await ref.child('ingauge/targets/'+key+'/overview/'+month+'/goal').set(goal);if(db()!==ref||S.targetKey!==key||S.overviewMonth!==month)return;S.overviewGoal=goal;S.error='';renderControls();notify('Monthly goal saved for '+S.binding.property,'ok');
  }
  async function showOverviewPending(){
    if(S.selected.size)throw Error('Apply or unselect your saved changes before opening requests from another monthly read.');const source=W.InGaugeOverview.source(S),p=W.InGaugeOverview.period(S.overviewMonth);
    if(!W.InGaugeOverview.summarize(source,S.binding,S.overviewMonth).fresh)throw Error('Refresh this monthly read before reviewing pending requests.');
    choosePeriod({from:p.from,to:p.to});S.snapshot=source;importSnapshot();S.scope=enabledScope('all');S.screen='work';S.task='edit';S.view='pending';S.query='';S.limit=20;S.error='';render();el('igStepReview')?.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function overviewError(message){S.error=message;renderControls();notify(message,'err');}
  async function fetchMonth(p){if(!preferences().monthly)throw Error('Monthly totals is turned off in IN-Gauge settings.');if(S.busy)throw Error('Wait for the current run.');if(S.selected.size)throw Error('Apply or unselect your saved changes before refreshing the monthly comparison.');choosePeriod(p);return fetchSnapshot();}
  D.addEventListener('click',e=>{const b=e.target.closest?.('[data-ig-copy]');if(!b)return;const number=b.dataset.igCopy;(W.InGaugeMonthlyAssistant?W.InGaugeMonthlyAssistant.copy(number):navigator.clipboard.writeText(number)).then(()=>notify('Confirmation copied','ok')).catch(error=>notify(error.message,'err'));});
  W.InGaugeWorkspace={saveSellerAlias,sellerTransferHistory,previewSellerHistory,applySellerHistory,operaReportContext,operaReportIssue,renderOperaReports,previewSellerTransfer,applySellerTransfer,openSellerTransfer,suggestedFixes,acceptSuggestedFixes,readSellerRules,saveSellerRules,reviewListApprovalIssue,showQuickReview,refreshReviewList,changeReviewScope,reviewListRecord,reviewListDraft:edit,queueReviewApprovals,recordAccess,showOverview,chooseOverviewMonth,refreshOverview,saveOverviewGoal,showOverviewPending,overviewError,auditStep,settingsLocked:()=>restoring||!S.independent&&!!W.ManualUpsells?.state.busy,preferences,updateSettings,updateJournalCodes,reviewMoneyDifference,reviewMonthlyRecord,reviewPackageDenials,chooseMoneyBooking,matchBookings,deleteBookingLink,editSelectedChange,unselectChange,showReviewSelection,activePeriod,choosePeriod,restorePeriod,openSettings,openPackageChoices,openHotelSettings,sameTarget,showMonthly,fetchMonth,state:S,setTask,findPackage,setScope,checkReports,reportRequirements,loadHistory,renderHistory,verifiedHistoryResult,renderGuide,runSteps,runAnimation,liveConsole,open,openRun,closeRun,cancelRun,renderRun,fromAudit,upload,mount,tableRows,buildProposals,hydrate};
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',mount);else mount();
})(window);
