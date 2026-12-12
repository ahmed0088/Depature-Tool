(() => {
 const groups=[
  ['Guest operations',[
   ['neorcha','Collect from Neorcha','Read registration cards for a selected property and dates.','Read only'],
   ['pipeline','Guest Enrolment','Review consenting guests and open enrolment.','Consent required'],
   ['immig','Immigration Fixer','Review immigration work and its existing safeguards.','Review first']]],
  ['Reports & audits',[
   ['opera-scan','Opera Scan','Read Opera lists, reports and balances.','Read only'],
   ['fnb-handover','F&B Handover','Open the handover and its Opera report tools.','Read only'],
   ['ingauge','IN-Gauge & Monthly Audit','Read records, compare reports and review a change plan.','Review first'],
   ['manual','Manual Sales','Review reconciled sales before using the automation.','Review first']]],
  ['Inbox', [['mail','Outlook Mail Assistant','Open the inbox review tools.','Inbox review']]],
  ['On-device helpers',[
   ['purpose','Purpose of Stay','Use the existing guest matching and review page.','Review first'],
   ['rent','Rented Beds','Calculate and review counts from imported reports.','Calculation'],
   ['td-audit','Tourism Dirham Checks','Compare Opera evidence with the DTCM export.','Review first'],
   ['arrivals-proc','Arrivals Processor','Match columns and review arrival imports.','Review first'],
   ['roster-build','Roster Builder','Generate a draft schedule before reviewing or publishing.','Review first']]]
 ];
 const panelKey=k=>k==='ingauge'||k==='manual'?'package-audit':k==='fnb-handover'?'opera-scan':k;
 const signedIn=()=>typeof currentProfile!=='undefined'&&!!currentProfile;
 const allowed=k=>signedIn()&&window.hoPanelAllowed?.(panelKey(k))===true&&(k!=='roster-build'||window.roCanEdit?.()===true)&&(k!=='fnb-handover'||(['owner','manager','supervisor'].includes(currentProfile.role)&&(window.hoRoleRules?.can?window.hoRoleRules.can('canExport')===true:true)));
 const target=k=>({ 'opera-scan':()=>window.OperaScan?.open(), 'fnb-handover':()=>window.OperaScan?.openFnbTool(), mail:()=>window.showPanel('mail',{autoScan:false}), ingauge:()=>{window.showPanel('package-audit');window.pkgShowView?.('ingauge');}, manual:()=>{window.pkgShowView?.('manual');} }[k]||(()=>window.showPanel(k)));
 function render(){const root=document.getElementById('automationHub');if(!root)return;const body=root.querySelector('.ah-groups');body.replaceChildren();let count=0;
 for(const [name,items] of groups){const visible=items.filter(([k])=>allowed(k));if(!visible.length)continue;count+=visible.length;const s=document.createElement('section');s.className='ah-group';const heading=document.createElement('h2');heading.textContent=name;s.append(heading);const grid=document.createElement('div');grid.className='ah-tools';for(const [id,title,detail,guard] of visible){const b=document.createElement('button');b.type='button';b.className='ah-tool';b.dataset.tool=id;const text=document.createElement('span');const t=document.createElement('strong');t.textContent=title;const d=document.createElement('small');d.textContent=detail;text.append(t,d);const side=document.createElement('span');side.className='ah-side';const label=document.createElement('span');label.className='ah-tag';label.textContent=guard;const arrow=document.createElement('span');arrow.textContent='›';arrow.setAttribute('aria-hidden','true');side.append(label,arrow);b.append(text,side);b.onclick=()=>{if(allowed(id))target(id)();};grid.append(b);}s.append(grid);body.append(s);}
 root.querySelector('.ah-total').textContent=count+' tools';const history=root.querySelector('.ah-history');const canHistory=()=>['neorcha','pipeline','ingauge','manual'].every(allowed);history.hidden=!window.hoRuns?.list||!canHistory();root.querySelector('.ah-coverage').hidden=history.hidden;history.onclick=()=>{if(canHistory())window.hoRuns?.list();};
 }
 function open(){if(!signedIn())return;window.closeMobMore?.();window.showPanel('automations');}
 window.HotelOpsAutomationHub={open,render};
})();
