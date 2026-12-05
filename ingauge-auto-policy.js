// Deterministic financial corrections for an explicitly requested automatic audit.
// The caller must verify the Opera source bundle before setting sourceVerified.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ingauge-audit-core'):root.InGaugeAuditCore,typeof module==='object'&&module.exports?require('./ingauge-reconciliation'):root.InGaugeReconciliation);if(typeof module==='object'&&module.exports)module.exports=api;else root.InGaugeAutoPolicy=api;})(typeof window==='undefined'?globalThis:window,function(C,R){
  'use strict';
  const VERSION='verified-financial-v1',room=v=>String(v||'').trim().replace(/^0+(?=\d)/,''),clone=v=>JSON.parse(JSON.stringify(v));
  const allowed=new Set(['amount','pending','missing']);
  function prepare(input,options={}){
    const result={ready:false,reason:'',policy:VERSION,operations:[],held:[],approvedDelta:0,projectedGap:Number.isSafeInteger(input?.gapCents)?input.gapCents:null};
    if(options.sourceVerified!==true){result.reason='Collect and verify the Opera reports for this exact hotel and posting period first.';return result;}
    const s=input?.snapshot,aliases=options.aliases||[],validate=options.validate||(()=>'' );
    if(!s||!Number.isFinite(s.fetchedAt)||s.fetchedAt>Date.now()+60000){result.reason='Refresh the current IN-Gauge snapshot before running automatic corrections.';return result;}
    const analysis=R.analyse(input);
    if(!analysis.ready){result.reason=analysis.reason;return result;}
    result.recent=analysis.recent||[];
    const seenRecords=new Set(),seenTransactions=new Set();
    const hold=(item,reason)=>result.held.push({key:item.key,label:(item.confirmation||'Booking needed')+' · '+item.product,kind:item.kind,reason,gapCents:item.gapCents,confirmation:item.confirmation,recordIds:item.records.map(r=>r.id),journalIds:item.posts.map(p=>p.id),posts:item.posts.slice(0,6).map(p=>({id:p.id,code:p.code,day:p.day,room:p.room,guest:p.guest,cents:p.cents,cashier:p.cashier||p.login||'',note:String(p.note||'').slice(0,120)}))});
    for(const item of analysis.cases){
      if(item.gapCents===0&&!item.pendingCents)continue;
      if(!item.canReview){hold(item,item.reason||item.how);continue;}
      if(!allowed.has(item.kind)){hold(item,'This needs stronger booking, billing or source evidence before automatic correction. '+(item.how||''));continue;}
      if(item.posts.length!==1){hold(item,'Multiple postings need their individual billing and seller identities verified together.');continue;}
      const post=item.posts[0],current=item.records.length===1?s.records.find(r=>r.id===item.records[0].id):null;
      if(!post.conf||post.conf!==item.confirmation||C.isPmRoom(post.room)||post.pmHolding||post.cents<=0||post.currency!==String(s.settings.currency).toUpperCase()||!C.withinPeriod(post.day,input.period)||!post.sourceSignature){hold(item,'The source posting has no unique current guest booking, positive net amount or verifiable source row.');continue;}
      let raw;try{raw=JSON.parse(post.sourceSignature);}catch(_){hold(item,'The original Opera posting is unreadable.');continue;}
      if(C.stable(raw)!==post.sourceSignature||String(raw.TRX_NO)!==post.id){hold(item,'The source posting identity changed.');continue;}
      const credit=R.seller(post,s,aliases),namedPattern=/\*{1,2}\s*[A-Za-z]|\b(?:sold|upsold)\s+by\s+[A-Za-z]/i.test(post.note||'');
      if(namedPattern&&credit.basis!=='Opera note'){hold(item,'A named posting note does not identify one active seller.');continue;}
      if(current){
        if(item.records.length!==1||current.confirmation!==post.conf||current.businessDate!==post.day||room(current.room)!==room(post.room)||!['APPROVED','REVIEWED','PENDING'].includes(current.status)){hold(item,'The existing sale does not have the exact booking, guest room, posting date and editable status.');continue;}
        if(credit.basis==='Opera note'&&credit.person?.id!==current.contributorId){hold(item,'The seller named in Opera conflicts with the existing credited seller.');continue;}
      }else if(item.kind!=='missing'||post.automatic||credit.basis!=='Opera note'||!credit.person||credit.person.activeStatus!=='NORMAL'){
        hold(item,'A new manual sale needs a uniquely matched booking and an explicit active seller named in the Opera note. Posting-user identity alone is insufficient.');continue;
      }
      let op;try{op=clone(R.proposal(item,s,input.period,{},aliases));}catch(error){hold(item,error.message);continue;}
      if(current){
        if(op.recordId!==current.id||op.expected!==C.fingerprint(current)||op.productId!==current.productId||op.contributorId!==current.contributorId){hold(item,'Automatic correction must preserve the current record, product and credited seller.');continue;}
        const old=C.values(current),next=op.values;
        if(C.stable({...old,unitCents:0,totalCents:0})!==C.stable({...next,unitCents:0,totalCents:0})){hold(item,'A stay, date, room, note or quantity change requires separate source verification.');continue;}
      }else{
        const related=s.records.filter(r=>r.confirmation===op.confirmation&&r.productId===op.productId&&!['DENIED','PURGED','DELETED'].includes(r.status));
        if(related.length){hold(item,'Another date already has this booking and package. Verify that the existing request does not cover this charge before adding a new sale.');continue;}
        if(options.approveNew!==false&&s.permissions.canApprove)op.statusAfter='APPROVED';
        else{hold(item,'This account or automation cannot approve a new sale; a Pending request would not resolve the approved-revenue difference.');continue;}
        op.assignmentReviewed=true;op.assignmentContributorId=op.contributorId;
      }
      // A pending amount correction can be saved through Edit → Approved only when the
      // authorisation and the connected account permit approval. Existing approved credit stays approved.
      if(current?.status==='PENDING'&&op.action==='edit'){
        if(!s.permissions.canApprove){hold(item,'This correction would stay Pending and cannot resolve the approved-revenue difference.');continue;}
        op.statusAfter='APPROVED';
      }
      if(op.reconciliation)op.reconciliation.reviewed=true;
      const issue=C.operationError(op,s,input.period)||validate(op);if(issue){hold(item,issue);continue;}
      const delta=R.approvedDelta(op,s);
      if(!Number.isSafeInteger(delta)||delta===0){hold(item,'This change does not alter approved revenue; no automatic financial correction is needed.');continue;}
      const transactions=op.reconciliation?.journalIds||[];
      if((op.recordId&&seenRecords.has(op.recordId))||transactions.some(id=>seenTransactions.has(id))){hold(item,'Another selected correction uses the same sale or Opera posting.');continue;}
      if(result.operations.length>=100){hold(item,'This batch contains 100 corrections. A fresh read will check the remaining differences.');continue;}
      op.automaticReview={schema:1,policy:VERSION,caseKey:item.key,caseKind:item.kind,journalIds:[...transactions],expected:op.expected||'',approvedDelta:delta};
      result.operations.push(op);if(op.recordId)seenRecords.add(op.recordId);for(const id of transactions)seenTransactions.add(id);result.approvedDelta+=delta;
      if(!Number.isSafeInteger(result.approvedDelta))throw Error('The proposed approved-revenue total exceeds the supported range.');
    }
    if(result.operations.length)C.validatePlan({schema:2,mode:'apply',hotelId:s.hotelId,binding:s.binding,snapshotId:s.id,scope:input.scope||'all',period:{...input.period},operations:result.operations},s);
    result.ready=true;if(Number.isSafeInteger(result.projectedGap))result.projectedGap-=result.approvedDelta;
    result.reason=result.operations.length?'Verified financial corrections are ready.':result.held.length?'The remaining differences need additional verified source evidence.':'No financial correction is needed in the verified data.';
    return result;
  }
  return {VERSION,prepare};
});
