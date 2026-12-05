// One explicit authorization starts the cloud audit. Progress and totals come from saved results.
(function(W,D){
  'use strict';
  const C=W.InGaugeAuditCore,WS=()=>W.InGaugeWorkspace;
  const uid=()=>W.firebase?.auth?.().currentUser?.uid||'',hotel=()=>typeof HOTEL_ID!=='undefined'?String(HOTEL_ID):'',db=()=>typeof _ref!=='undefined'?_ref:null;
  const active=s=>!!s&&!['done','attention','cancelled','failed','error'].includes(s.stage);
  let starting=false,context='',serial=0,refs=[],lastId='',adopted='';
  const state=()=>WS()?.state;
  const key=()=>{const s=state();return s?.binding&&s.targetKey&&db()&&uid()?C.stable([uid(),hotel(),s.targetKey,C.binding(s.binding),WS().activePeriod()]):'';};
  function paint(){const s=state(),root=D.getElementById('igMonthlyTally');if(s&&root&&s.screen==='monthly')W.MonthlyTally?.render(s,root);}
  function clear(){for(const r of refs)r.off?.();refs=[];lastId='';adopted='';serial++;}
  function status(){watch();return state()?.monthlyAutomation||null;}
  function watch(){
    const next=key();if(next===context)return;clear();context=next;const s=state();if(s)s.monthlyAutomation=null;if(!next)return;
    const root=db(),token=serial,binding=C.binding(s.binding),hid=hotel(),target=s.targetKey;
    const current=()=>token===serial&&key()===next&&db()===root&&hotel()===hid&&C.sameBinding(state()?.binding,binding);
    const pointer=root.child('ingauge/targets/'+target+'/monthlyAutomation/latest');refs.push(pointer);
    pointer.on('value',snap=>{if(!current())return;const value=snap.val(),id=typeof value==='string'?value:value?.id;if(!/^[a-z][a-z0-9-]{5,79}$/.test(id||'')||id===lastId)return;
      lastId=id;const node=root.child('ingauge/monthlyAutomation/'+id);refs.push(node);
      node.on('value',result=>{if(!current()||lastId!==id)return;const r=result.val();if(!r||r.hotel!==hid||!C.sameBinding(r.binding,binding))return;
        if(C.stable(r.period)!==C.stable(WS().activePeriod())){state().monthlyAutomation=null;paint();return;}
        state().monthlyAutomation=r;paint();if(!active(r)&&r.verifiedSnapshotId)adopt(r,current).catch(error=>{if(current()){state().error=error.message;paint();}});
      });
    });
  }
  async function adopt(r,current){
    const stamp=r.id+'|'+r.verifiedSnapshotId;if(adopted===stamp)return;adopted=stamp;
    const snapshot=(await db().child('ingauge/snapshots/'+r.verifiedSnapshotId).once('value')).val();
    if(!current())return;
    const s=state();if(!snapshot?.complete||snapshot.hotelId!==hotel()||!C.sameBinding(snapshot.binding,s.binding)||!C.withinPeriod(r.period.from,snapshot)||!C.withinPeriod(r.period.to,snapshot))throw Error('The cloud result needs a matching complete IN-Gauge read before updating these totals.');
    const fresh=WS().hydrate(snapshot);if(!fresh.complete)throw Error('The cloud result is missing verified record pages.');
    // Preserve old drafts as unselected evidence; they cannot be applied against the new record versions.
    s.selected.clear();s.snapshot=fresh;s.analysisDone=false;s.historyLoaded=false;s.screen='monthly';if(s.independent)s.targetIngauge=fresh.records.length?W.ManualUpsells?.parseIngauge(WS().tableRows(fresh)):{rows:[],warnings:[]};else W.ManualUpsells?.useLiveSnapshot(fresh,WS().tableRows(fresh));
    const scan=W.OperaScan?.state;
    if(scan?.active?.tag===r.sourceTag&&scan.result?.tag===r.sourceTag&&['done','partial'].includes(scan.result.state)){
      try{await W.OperaScan.useAudit({prepare:false,origin:scan.active.auditImport});}catch(error){if(current())s.error='Cloud results are saved. '+error.message;}
    }
    if(current()){s.screen='monthly';WS().showMonthly();paint();}
  }
  async function start(button){
    watch();const s=state();if(starting)return;
    if(active(s?.monthlyAutomation)){if(s.monthlyAutomation.stage==='collecting'&&s.monthlyAutomation.sourceTag)await W.OperaScan?.open();else{paint();D.getElementById('igMonthlyAutomation')?.scrollIntoView({block:'nearest'});}return;}
    if(!(function(){try{return localStorage.getItem('ho_auto_audit_optin')==='1';}catch(_){return false;}})())throw Error('Automatic audit is off. Turn it on first under the Monthly check, or collect Opera data and tap Apply yourself.');
    if(!['owner','manager'].includes(typeof currentProfile!=='undefined'?currentProfile?.role:''))throw Error('An owner or manager must authorize the automatic audit.');
    if(!s?.binding||!uid()||!db())throw Error('Connect the IN-Gauge hotel before running the automatic audit.');
    if(s.busy||s.switching||s.uploading||s.editing||WS().settingsLocked?.())throw Error('Finish the current run, upload or open editor first.');
    if(!W.OperaAuditBridge)throw Error('Reload HotelOps to load the cloud report connection.');
    const prefs=WS().preferences();if(prefs.automation===false)throw Error('Turn on automation in Package Audit settings.');
    const captured=key(),root=db(),intent=WS().operaReportContext({automatic:true}),target=s.targetKey,id='ma'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);
    const source=D.getElementById('igMonthlyTally')?._mtMoney;
    const settings={...(W.InGaugeSettings?.journal(s)||{}),scope:source?.scope||(prefs.manual&&prefs.automatic?'all':prefs.manual?'manual':'automatic'),lineRules:W.InGaugeSettings?.lineRules(s)||{},actions:{add:prefs.add,edit:prefs.edit,approve:prefs.approve,deny:false,remove:false}};
    const record={schema:1,id,uid:uid(),hotel:hotel(),binding:C.binding(s.binding),period:{...intent.period},codes:[...intent.codes],settings,policy:'verified-monthly-v1',approvalMode:'automatic-evidence',approveNew:prefs.approve!==false,authorizedAt:Date.now(),stage:'collecting',note:'Reading Opera for this hotel and posting period. Verified corrections will be applied automatically, then checked again.',stopRequested:false};
    starting=true;if(button)button.disabled=true;
    try{
      const pointer=root.child('ingauge/targets/'+target+'/monthlyAutomation/latest'),previous=(await pointer.once('value')).val();if(key()!==captured)throw Error('The hotel or account changed. Start the automatic audit for the selected hotel.');
      const prior=typeof previous==='string'?previous:previous?.id;
      if(prior){const old=(await root.child('ingauge/monthlyAutomation/'+prior).once('value')).val();if(active(old)&&Date.now()-Number(old.authorizedAt||0)<2*3600000)throw Error('An automatic audit is already running for this hotel. Open its progress.');}
      if(key()!==captured)throw Error('The hotel or account changed. Start again.');
      await root.child('ingauge/monthlyAutomation/'+id).set(record);
      const claimed=await pointer.transaction(value=>key()===captured&&C.stable(value)===C.stable(previous)?{id,at:record.authorizedAt,uid:record.uid}:undefined);
      if(!claimed.committed){await root.child('ingauge/monthlyAutomation/'+id).update({stage:'cancelled',note:'Another device already started this hotel’s automatic audit.'});throw Error('Another device already started this hotel’s audit. Open its progress.');}
      if(key()!==captured)throw Error('The hotel or account changed. The request was not dispatched.');
      s.monthlyAutomation=record;paint();await W.OperaAuditBridge.collect({automationId:id});
    }catch(error){if(key()===captured){await root.child('ingauge/monthlyAutomation/'+id).update({stage:'attention',note:error.message}).catch(()=>{});s.error=error.message;paint();}throw error;}
    finally{starting=false;if(button?.isConnected)button.disabled=false;}
  }
  async function attach(id,scan){
    const s=state(),root=db(),captured=key(),intent=scan?.auditImport;
    if(!/^[a-z][a-z0-9-]{5,79}$/.test(id||'')||intent?.automationId!==id)throw Error('The automatic audit request does not match this scan.');
    const node=root.child('ingauge/monthlyAutomation/'+id),r=(await node.once('value')).val();
    if(key()!==captured||!r||r.uid!==uid()||r.hotel!==hotel()||r.stopRequested||!C.sameBinding(r.binding,s.binding)||C.stable(r.period)!==C.stable(intent.period)||(r.settings?.journalAmountBasis||'NET')!==(intent.journalAmountBasis||'NET')||(r.settings?.journalAmountBasis||'NET')!==(scan.journalAmountBasis||'NET')||C.stable(r.codes)!==C.stable(intent.codes)||r.policy!=='verified-monthly-v1')throw Error('The automatic audit authorization changed. Start again for this hotel and month.');
    await node.update({sourceTag:scan.tag,sourceTarget:{url:scan.target.url,property:scan.target.property},note:'Opening Opera and collecting the selected month’s evidence.'});
  }
  async function stop(){watch();const r=state()?.monthlyAutomation;if(!active(r)||!db())return;if(!['owner','manager'].includes(typeof currentProfile!=='undefined'?currentProfile?.role:''))throw Error('Your role cannot stop this audit.');
    await db().child('ingauge/monthlyAutomation/'+r.id).update({stopRequested:true,note:'Stop requested. A submitted change will be verified before the cloud run stops.'});
    if(r.sourceTag&&['collecting','queued'].includes(r.stage))await db().child('operaScanCancel/'+r.sourceTag).set({at:Date.now()});
  }
  W.InGaugeMonthlyAutomation={start,attach,stop,status,watch};
  if(WS()){WS().automateMonthly=start;WS().attachMonthlyScan=attach;WS().monthlyAutomationStatus=status;WS().stopMonthlyAutomation=stop;}
  D.addEventListener('click',e=>{if(e.target.closest?.('[data-monthly-auto-stop]'))stop().catch(error=>W.showToast?.(error.message,'err'));});
  setInterval(watch,1500);
})(window,document);
