// Prepare a reviewed batch using the existing operation validator and cloud runner.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ingauge-audit-core'):root.InGaugeAuditCore);if(typeof module==='object'&&module.exports)module.exports=api;else root.InGaugeEasyAudit=api;})(typeof window==='undefined'?globalThis:window,function(C){
  'use strict';
  const clone=v=>JSON.parse(JSON.stringify(v)),transactions=o=>[...new Set([o.transaction,...(o.reconciliation?.journalIds||[]),...C.journalIds(o.values?.memo)].filter(Boolean).map(String))];
  function collect({candidates,existing=[],snapshot,period,scope,validate}){
    const ready=[],held=[],seen=new Map(),selected=new Map(existing.map(o=>[o.key,o]));
    for(const raw of candidates){
      if(!raw.op){held.push({label:raw.label||'Difference',reason:raw.issue||'Review this entry individually.'});continue;}
      const op=clone(raw.op),label=raw.label||op.confirmation||op.key;
      if(selected.has(op.key))continue;
      if(seen.has(op.key)){
        const prior=seen.get(op.key);
        if(C.stable(prior.op)!==C.stable(op)){prior.conflict=true;held.push({label,reason:'More than one suggestion changes this sale. Review it individually.'});}
        continue;
      }
      const entry={op,label,conflict:false};seen.set(op.key,entry);
    }
    for(const entry of seen.values()){
      if(entry.conflict)continue;
      const {op,label}=entry,before=snapshot.records.find(r=>r.id===op.recordId);
      if(op.action==='edit'&&before&&C.matches(op,before))continue;
      if(op.reconciliation&&['booking','duplicate','ingauge-only','reversed','split-missing','denied'].includes(op.reconciliation.kind)){held.push({label,reason:'This needs a booking, billing or denial decision in the original worklist.'});continue;}
      if(op.requireAssignment&&!op.assignmentReviewed){
        if((op.sellerCredit?.basis==='Opera note'||op.sellerCredit?.aliasConfirmed===true)&&!op.sellerCredit.warning&&String(op.sellerCredit.recommendedContributorId)===String(op.contributorId)){op.assignmentReviewed=true;op.assignmentContributorId=op.contributorId;}
        else{held.push({label,reason:'The actual seller needs checking. Open this sale or save an exact seller rule.',sellerLogin:String(op.sellerCredit?.postingLogin||op.sellerCredit?.postedBy||op.operaLogin||'').trim(),amountCents:op.values?.totalCents});continue;}
      }
      // These flags are staged only after the user checks the batch review confirmation.
      if(op.reconciliation)op.reconciliation.reviewed=true;
      if(op.recordReview)op.recordReview.reviewed=true;
      const issue=validate(op);if(issue){held.push({label,reason:issue});continue;}
      if(!C.scopeAllows(scope,C.operationCategory(op,snapshot))||C.operationPeriodError(op,snapshot,period)){held.push({label,reason:'Outside the selected sale types or posting dates.'});continue;}
      ready.push({op,label});
    }
    const all=[...existing,...ready.map(r=>r.op)],conflicts=new Set(),byRecord=new Map(),byTransaction=new Map(),readyKeys=new Set(ready.map(r=>r.op.key));
    for(const op of all){if(op.recordId)byRecord.set(op.recordId,op.key);for(const tx of transactions(op)){if(!byTransaction.has(tx))byTransaction.set(tx,[]);byTransaction.get(tx).push(op.key);}}
    for(const {op} of ready){
      const others=new Set((op.recordReview?.related||[]).map(r=>byRecord.get(r.id)).filter(Boolean));
      for(const tx of transactions(op))for(const key of byTransaction.get(tx)||[])others.add(key);
      others.delete(op.key);if(!others.size)continue;conflicts.add(op.key);for(const key of others)if(readyKeys.has(key))conflicts.add(key);
    }
    const operations=[];
    for(const {op,label} of ready){
      if(conflicts.has(op.key)){held.push({label,reason:'Related entries or Opera charges would change in the same run. Review these together individually.'});continue;}
      if(existing.length+operations.length>=100){held.push({label,reason:'The next reviewed run can contain up to 100 changes. Refresh after applying this batch.'});continue;}
      operations.push(op);
    }
    return {operations,held,existingCount:existing.length};
  }
  return {collect};
});
