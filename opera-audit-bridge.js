// Package Audit → read-only Opera reports → verified source import → live comparison.
// The user still reviews and applies every financial change in the existing audit.
(function(W,D){
  'use strict';
  const state={pending:null,pendingError:'',busy:false,status:new Map(),working:new Set()};
  const uid=()=>W.firebase?.auth?.().currentUser?.uid||'';
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const same=(a,b)=>!!a&&!!b&&a.uid===b.uid&&a.hotel===b.hotel&&W.InGaugeAuditCore.sameBinding(a.binding,b.binding)&&W.InGaugeAuditCore.stable(a.period)===W.InGaugeAuditCore.stable(b.period);
  const node=(intent,tag)=>W.firebase.database().ref('hotels/'+intent.hotel+'/operaScanRuns/'+tag+'/auditImport');
  function refresh(){W.InGaugeWorkspace?.renderOperaReports?.();renderScan();}
  function wants(active){const i=active?.auditImport;return !!(i?.schema===1&&i.uid===uid()&&i.hotel===String(typeof HOTEL_ID!=='undefined'?HOTEL_ID:''));}
  function contextIssue(intent){return typeof W.InGaugeWorkspace?.operaReportIssue==='function'?W.InGaugeWorkspace.operaReportIssue(intent):'Refresh HotelOps to load the direct Opera report connection.';}
  function configure(intent,c){
    const issue=contextIssue(intent);if(issue)throw Error(issue);
    const normal=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    if(normal(c.auditHotelName||c.name)!==normal(intent.binding.property))throw Error('This Opera connection is for '+(c.auditHotelName||c.name)+'. Set the Opera link, property code and IN-Gauge hotel name for '+intent.binding.property+' in Connection settings, then continue.');
    return {...c,historyDays:0,reservationDays:0,period:{...intent.period},journalCodes:[...intent.codes],journalAmountBasis:intent.journalAmountBasis||'NET'};
  }
  async function collect({automationId=null}={}){
    if(state.busy)return;state.busy=true;
    try{
      const intent={...W.InGaugeWorkspace.operaReportContext({automatic:!!automationId}),...(automationId?{automationId}:{})};state.pending=intent;state.pendingError='';
      await W.OperaScan.open();refresh();await proceed();
    }catch(e){state.pendingError=e.message;throw e;}finally{state.busy=false;refresh();}
  }
  async function proceed(){
    const intent=state.pending;if(!intent)throw Error('Start Get reports from Opera in Package Audit.');
    const issue=contextIssue(intent);if(issue)throw Error(issue);
    const scan=W.OperaScan;if(scan.state.starting||scan.state.active&&W.OperaScanCore.active(scan.state.active)&&!['done','partial','failed','cancelled'].includes(scan.state.result?.state))throw Error('An Opera scan is already running. Follow its progress before starting another.');
    const from=D.getElementById('oscFrom'),to=D.getElementById('oscTo');if(from&&to&&from.value&&to.value&&(from.value!==intent.period.from||to.value!==intent.period.to)&&typeof showToast==='function')showToast('Get reports from Opera uses the Package Audit dates ('+intent.period.from+' to '+intent.period.to+'), not the dates typed in the Opera panel. Change the dates in Package Audit to scan a longer range.','err');if(from)from.value=intent.period.from;if(to)to.value=intent.period.to;
    try{await scan.start('audit',{auditImport:intent});}catch(e){state.pendingError=e.message;scan.setView('settings');refresh();throw e;}
    refresh();
  }
  function started(active){if(same(state.pending,active.auditImport))state.pending=null;refresh();}
  async function complete(result,active){
    if(!wants(active)||result?.tag!==active.tag||!['done','partial','failed','cancelled'].includes(result.state)||state.working.has(active.tag)||state.status.has(active.tag))return;
    // Hotel restoration may still be running when a saved scan is reopened.
    const audit=W.InGaugeWorkspace;if(!audit?.state.binding||audit.state.switching||audit.settingsLocked?.())return;
    const intent=active.auditImport,tag=active.tag;state.working.add(tag);let claimed=false;
    try{
      const ref=node(intent,tag),old=(await ref.once('value')).val();
      if(old?.state==='loaded'||old?.state==='held'){state.status.set(tag,old);return;}
      const issue=contextIssue(intent);if(issue)throw Error(issue);
      if(Date.now()-active.at>24*3600000)throw Error('This report request is more than a day old. Collect fresh Opera reports.');
      if(result.hotel!==intent.hotel||result.target?.property!==active.target.property||result.target?.url!==active.target.url)throw Error('The collected reports belong to a different Opera connection.');
      if(['failed','cancelled'].includes(result.state))throw Error(result.error||'Opera report collection stopped. Open its progress to check the reason, then collect again.');
      const ready=W.OperaScanCore.auditReadiness(result,{requiredCodes:intent.codes,amountBasis:intent.journalAmountBasis||'NET'});
      if(!ready.ready)throw Error(ready.checks.filter(c=>!c.ok).map(c=>c.why).join(' '));
      if(W.InGaugeAuditCore.stable(ready.period)!==W.InGaugeAuditCore.stable(intent.period))throw Error('The collected journal covers different dates. Collect the selected audit period again.');
      const lease=await ref.transaction(value=>value&&(['loaded','held'].includes(value.state)||value.state==='loading'&&Date.now()-value.at<300000)?undefined:{state:'loading',at:Date.now(),uid:intent.uid});
      if(!lease.committed)return;claimed=true;
      const changed=contextIssue(intent);if(changed)throw Error(changed);
      state.status.set(tag,{state:'loading',note:'Loading verified Opera reports into Package Audit…'});refresh();
      if(!intent.automationId)await W.OperaScan.useAudit({prepare:true,origin:intent});
      const done={state:'loaded',at:Date.now(),uid:intent.uid,note:intent.automationId?'Opera evidence collected. The cloud will read IN-Gauge, apply verified corrections and check the result.':'Opera reports loaded. The fresh IN-Gauge comparison is starting in Package Audit.'};
      await ref.set(done);state.status.set(tag,done);
    }catch(e){
      const held={state:'held',at:Date.now(),uid:intent.uid,note:e.message};state.status.set(tag,held);
      // Keep another device’s import receipt intact if we did not acquire its lease.
      if(claimed)await node(intent,tag).set(held).catch(()=>{});
    }finally{state.working.delete(tag);refresh();}
  }
  function status(){
    const scan=W.OperaScan?.state,active=scan?.active;if(!wants(active))return null;
    const S=W.InGaugeWorkspace?.state,i=active.auditImport;if(!S?.binding||!W.InGaugeAuditCore.sameBinding(S.binding,i.binding)||W.InGaugeAuditCore.stable(W.InGaugeWorkspace.activePeriod())!==W.InGaugeAuditCore.stable(i.period))return null;
    const saved=state.status.get(active.tag);if(saved)return saved;
    return{state:'running',note:scan.result?.error||scan.result?.note||'Collecting the selected Opera reports in the cloud…'};
  }
  function card(S,locked){
    const s=status(),running=s&&['running','loading'].includes(s.state);return '<div><b>Get Opera reports automatically</b><small>Journal · Reservation Detail · both activity logs. Uses this hotel and the dates selected in Package Audit.</small>'+(s?'<p role="status">'+esc(s.note)+'</p>':'')+'</div><div class="iga-actions"><button type="button" class="btn gold" '+(running?'data-ig-opera-progress':'data-ig-opera-reports')+' '+(locked||state.busy||!S.binding?'disabled':'')+'>'+(running?'View report progress':'Get reports from Opera')+'</button><button type="button" class="btn" data-ig-opera-progress>Opera progress / settings</button></div><small>Approve Microsoft sign-in if requested. Reports load directly into the comparison; manual uploads stay available.</small>';
  }
  function renderScan(){
    const root=D.getElementById('operaScanRoot');if(!root)return;let box=D.getElementById('oscAuditImport');
    const active=W.OperaScan?.state.active,intent=state.pending||(wants(active)?active.auditImport:null);
    if(!intent){box?.remove();return;}if(!box){box=D.createElement('section');box.id='oscAuditImport';box.className='osc-card osc-audit-import';root.prepend(box);}
    const s=state.status.get(active?.tag)||status();box.innerHTML='<h2>Reports for Package Audit</h2><p><b>'+esc(intent.binding.property)+'</b> · '+esc(intent.period.from)+' → '+esc(intent.period.to)+'</p><p>'+esc(state.pending?(state.pendingError||'Check this hotel’s Opera connection below, then continue.'):s?.note||'Collecting reports; they will load into Package Audit automatically.')+'</p><div class="osc-row">'+(state.pending?'<button type="button" class="btn gold" data-opera-audit-continue>Continue collecting reports</button>':'')+'<button type="button" class="btn" data-opera-audit-return>Back to Package Audit</button></div>';
  }
  D.addEventListener('click',event=>{if(event.target.closest('[data-opera-audit-return]'))W.InGaugeWorkspace?.open();if(event.target.closest('[data-opera-audit-continue]'))proceed().catch(e=>{state.pendingError=e.message;renderScan();});});
  W.OperaAuditBridge={collect,configure,started,complete,wants,status,card,renderScan,state};
})(window,document);
