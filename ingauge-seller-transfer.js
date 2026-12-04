// One reviewed move of existing credit. No additions, price edits or persistent rules.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ingauge-audit-core'):root.InGaugeAuditCore,typeof module==='object'&&module.exports?require('./ingauge-seller-rules'):root.InGaugeSellerRules);if(typeof module==='object'&&module.exports)module.exports=api;else root.InGaugeSellerTransfer=api;})(typeof window==='undefined'?globalThis:window,function(C,R){
  'use strict';
  const LIMIT=1000,terminal=new Set(['DENIED','PURGED','DELETED','DENIED_POST_LOCK']);
  const add=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error('The transfer total is outside the supported range.');return n;};
  function totals(records){const result={count:records.length,cents:0,approved:0,pending:0,other:0,unknown:0};for(const r of records){if(!Number.isSafeInteger(r.totalCents)){result.unknown++;continue;}result.cents=add(result.cents,r.totalCents);const key=C.isRevenueStatus(r.status)?'approved':r.status==='PENDING'?'pending':'other';result[key]=add(result[key],r.totalCents);}return result;}
  function selection(preview,keys){
    if(!Array.isArray(keys)||new Set(keys).size!==keys.length||keys.length>LIMIT)throw Error('Choose up to '+LIMIT+' sales for one move.');
    const wanted=new Set(keys),operations=preview.operations.filter(o=>wanted.has(o.key));if(operations.length!==keys.length)throw Error('A selected sale is unavailable. Preview the move again.');
    const selected=totals(operations.map(o=>({totalCents:o.values.totalCents,status:o.statusAfter}))),source={...preview.source},destination={...preview.destination};
    source.count-=selected.count;destination.count+=selected.count;
    for(const key of ['cents','approved','pending','other']){source[key]=add(source[key],-selected[key]);destination[key]=add(destination[key],selected[key]);}
    return {operations,selected,sourceAfter:source,destinationAfter:destination};
  }
  function sources(s){
    const people=R.sources(s).filter(p=>/^[1-9]\d*$/.test(String(p.id))),unknown=new Map();
    for(const r of s.records)if(r.propertyId===s.binding.propertyId&&r.departmentId===s.binding.departmentId&&['','0'].includes(r.contributorId)){
      const id='unassigned:'+encodeURIComponent(r.contributorId)+':'+encodeURIComponent(r.seller||'');
      if(!unknown.has(id))unknown.set(id,{id,name:r.seller||'Unknown seller (no name)',activeStatus:'UNASSIGNED',contributorId:r.contributorId,sourceName:r.seller||''});
    }
    return [...people,...unknown.values()];
  }
  function build({snapshot:s,input,pins={},validate=()=>'',productIds=null}){
    const period={from:String(input.from||''),to:String(input.to||'')},fromId=String(input.fromId||''),toId=String(input.toId||''),productId=String(input.productId||''),scope=input.scope||'all';
    if(!C.day(period.from)||!C.day(period.to)||period.from>period.to||!C.withinPeriod(period.from,s)||!C.withinPeriod(period.to,s))throw Error('Choose dates covered by the loaded IN-Gauge data. Compare a different range first if needed.');
    if(!['all','manual','automatic'].includes(scope))throw Error('Choose valid sale types.');
    if(typeof input.includePending!=='boolean')throw Error('Choose whether to include pending sales.');
    const from=sources(s).find(p=>String(p.id)===fromId),to=s.contributors.find(p=>String(p.id)===toId&&p.activeStatus==='NORMAL');
    if(!from||!to||fromId===toId)throw Error('Choose two different sellers from this hotel, with an active destination seller.');
    if(productId&&!s.products.some(p=>String(p.id)===productId))throw Error('Choose a package from this hotel.');
    const eligible=r=>r.propertyId===s.binding.propertyId&&r.departmentId===s.binding.departmentId&&C.withinPeriod(r.businessDate,period)&&!terminal.has(r.status)&&(input.includePending||r.status!=='PENDING')&&C.scopeAllows(scope,C.saleCategory(r))&&(!productId||String(r.productId)===productId);
    const unassigned=from.activeStatus==='UNASSIGNED',transfer={fromId:unassigned?from.contributorId:fromId,toId,...(unassigned?{unassigned:true,fromName:from.sourceName}:{})};
    const matched=s.records.filter(r=>eligible(r)&&r.contributorId===transfer.fromId&&(!unassigned||r.seller===transfer.fromName)),destination=s.records.filter(r=>eligible(r)&&r.contributorId===toId),operations=[],blocked=[],products=new Map();
    for(const r of matched){
      const product=s.products.find(p=>String(p.id)===r.productId),label=product?.name||r.product||'Unknown package',entry=products.get(r.productId)||{id:r.productId,name:label,matched:0,count:0,cents:0,blocked:0};entry.matched++;products.set(r.productId,entry);
      let issue=!['APPROVED','REVIEWED','PENDING'].includes(r.status)?'This status needs the dedicated IN-Gauge workflow.':productIds&&!productIds.includes(r.productId)?'Outside the packages included in Package Audit.':Object.values(pins).some(p=>p?.skip&&(!p.binding||C.sameBinding(p.binding,s.binding))&&String(p.confirmation)===r.confirmation&&String(p.productId)===r.productId)?'This booking/package has a saved Skip decision.':'';
      const op={key:'r-'+r.id,action:'edit',recordId:r.id,expected:C.fingerprint(r),confirmation:r.confirmation,productId:r.productId,contributorId:toId,values:C.values(r),statusAfter:r.status==='PENDING'?'PENDING':'APPROVED',reason:'One-time seller transfer: '+from.name+(unassigned?' (unassigned)':' (ID '+fromId+')')+' → '+to.name+' (ID '+toId+').',source:'Seller transfer',evidence:'Move existing credit for '+r.confirmation+' · '+r.businessDate+' · '+label+'. Amount, package, stay and Opera links are preserved.',sellerTransfer:{schema:1,...transfer}};
      issue=issue||validate(op);
      if(issue){blocked.push({id:r.id,confirmation:r.confirmation,product:label,status:r.status,cents:r.totalCents,reason:issue});entry.blocked++;}
      else{operations.push(op);entry.count++;entry.cents=add(entry.cents,r.totalCents);}
    }
    return {input:{fromId,toId,productId,scope,includePending:input.includePending,...period},transfer,from:{id:fromId,name:from.name,unassigned},to:{id:toId,name:to.name},binding:C.binding(s.binding),period,scope,currency:s.settings.currency,source:totals(matched),destination:totals(destination),operations,blocked,products:[...products.values()],limit:LIMIT,reviewedCount:operations.filter(o=>s.records.find(r=>r.id===o.recordId).status==='REVIEWED').length};
  }
  function historyProof(run,s){
    let plan;try{plan=JSON.parse(run.planJson);}catch(_){throw Error('This saved move has no readable review.');}
    if(run.test!==false||!['done','error','stopped'].includes(run.state)||plan.mode!=='apply'||plan.hotelId!==s.hotelId||!C.sameBinding(plan.binding,s.binding)||plan.sellerTransfer?.schema!==1||plan.sellerTransfer.reviewed!==true||!Array.isArray(plan.operations))throw Error('Choose a finished, applied seller move for this hotel.');
    const verified=new Map(),results=Array.isArray(run.results)?run.results:Object.values(run.results||{});
    for(const op of plan.operations){
      let before;try{before=JSON.parse(op.expected);before.seller=op.sellerTransfer?.fromName||'';}catch(_){continue;}
      if(!C.sellerTransferEdit(op,before)||op.sellerTransfer.fromId!==plan.sellerTransfer.fromId||op.sellerTransfer.toId!==plan.sellerTransfer.toId)continue;
      const hits=results.filter(r=>r.key===op.key);if(hits.length!==1)continue;const r=hits[0],a=r.after;
      if(['applied','unchanged'].includes(r.state)&&a?.id===op.recordId&&a.propertyId===plan.binding.propertyId&&a.departmentId===plan.binding.departmentId&&C.matches(op,a))verified.set(op.recordId,{op,after:a});
    }
    return {plan,verified};
  }
  function historyPreview({snapshot:s,run,input,pins={},validate=()=>'',productIds=null}){
    const {plan,verified}=historyProof(run,s),mode=input.mode||'restore';
    if(!['restore','redirect'].includes(mode))throw Error('Choose Restore original or Redirect.');
    const toId=mode==='restore'?plan.sellerTransfer.fromId:String(input.toId||'');
    if(mode==='restore'&&(plan.sellerTransfer.unassigned||!s.contributors.some(p=>p.id===toId&&p.activeStatus==='NORMAL')))throw Error('The original seller is unknown or inactive and cannot receive credit. Choose Redirect and an active seller.');
    const built=build({snapshot:s,input:{fromId:plan.sellerTransfer.toId,toId,from:input.from,to:input.to,scope:input.scope||'all',includePending:true},pins,validate,productIds}),ready=new Map(built.operations.map(o=>[o.recordId,o])),blocked=[],operations=[];
    for(const old of plan.operations){
      const proof=verified.get(old.recordId),current=s.records.find(r=>r.id===old.recordId);
      let reason=!proof?'The original run has no verified final result for this sale.':!current?'Not present in the loaded date range. Compare the original period first.':!C.withinPeriod(current.businessDate,built.period)?'Outside the selected posting period.':'';
      if(!reason&&C.fingerprint(current)!==C.fingerprint(proof.after))reason=current.contributorId===toId&&C.stable(C.values(current))===C.stable(C.values(proof.after))&&current.productId===proof.after.productId&&current.confirmation===proof.after.confirmation&&current.status===proof.after.status?'Already at this destination; no move needed.':'This sale changed after the saved move. Refresh and review it individually, or restore the latest move first.';
      if(!reason&&!ready.has(old.recordId))reason=built.blocked.find(h=>h.id===old.recordId)?.reason||'Not eligible under the current sale types, package settings or permissions.';
      if(reason){blocked.push({id:old.recordId,confirmation:old.confirmation,product:s.products.find(p=>p.id===old.productId)?.name||old.productId,cents:old.values?.totalCents,status:current?.status||'',reason});continue;}
      const op=ready.get(old.recordId);op.reason=(mode==='restore'?'Restore original seller':'Redirect saved seller move')+': '+op.reason;operations.push(op);
    }
    const products=built.products.map(p=>({...p,count:operations.filter(o=>o.productId===p.id).length,blocked:blocked.filter(h=>plan.operations.find(o=>o.recordId===h.id)?.productId===p.id).length}));
    return {...built,operations,blocked,products,historyInput:{...input,mode,toId},reviewedCount:operations.filter(o=>s.records.find(r=>r.id===o.recordId)?.status==='REVIEWED').length,historyMode:mode};
  }
  function historyOperationIssue(plan,op,run,s){
    try{const {plan:old,verified}=historyProof(run,s),proof=verified.get(op.recordId),h=plan.sellerTransfer?.history;
      if(!h||!['restore','redirect'].includes(h.mode)||!proof||plan.sellerTransfer.fromId!==old.sellerTransfer.toId||op.expected!==C.fingerprint(proof.after))return 'The saved move no longer proves this selected restoration. Preview it again.';
      if(h.mode==='restore'&&(old.sellerTransfer.unassigned||plan.sellerTransfer.toId!==old.sellerTransfer.fromId))return 'The original seller cannot receive this restoration. Choose an active destination.';
      if(C.stable(op.values)!==C.stable(C.values(proof.after))||op.productId!==proof.after.productId||op.confirmation!==proof.after.confirmation)return 'A history move must preserve the verified sale.';
      return '';
    }catch(e){return e.message;}
  }
  function progress(plan,results){
    if(plan?.sellerTransfer?.schema!==1||!Array.isArray(plan.operations))return null;
    const indexed=new Map(plan.operations.map(o=>[o.key,o])),done=new Set(),out={requested:plan.operations.length,requestedCents:0,moved:0,movedCents:0,already:0,alreadyCents:0,held:0,uncertain:0,unverified:0,remaining:plan.operations.length};
    for(const op of plan.operations)out.requestedCents=add(out.requestedCents,op.values.totalCents);
    for(const r of results||[]){const op=indexed.get(r.key);if(!op||done.has(r.key))continue;done.add(r.key);const verified=r.after&&r.after.id===op.recordId&&r.after.propertyId===plan.binding.propertyId&&r.after.departmentId===plan.binding.departmentId&&C.matches(op,r.after);
      if(['applied','unchanged'].includes(r.state)&&verified){const key=r.state==='applied'?'moved':'already';out[key]++;out[key+'Cents']=add(out[key+'Cents'],op.values.totalCents);}
      else if(r.state==='held')out.held++;else if(r.state==='uncertain')out.uncertain++;else out.unverified++;
    }
    out.remaining-=done.size;return out;
  }
  return {LIMIT,totals,selection,sources,build,historyProof,historyPreview,historyOperationIssue,progress};
});
