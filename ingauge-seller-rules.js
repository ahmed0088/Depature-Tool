// Exact, hotel-bound contributor replacements. A rule proposes edits; it never sends them.
(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./ingauge-audit-core'):root.InGaugeAuditCore);if(typeof module==='object'&&module.exports)module.exports=api;else root.InGaugeSellerRules=api;})(typeof window==='undefined'?globalThis:window,function(C){
  'use strict';
  const list=v=>Array.isArray(v)?v:Object.values(v||{}),text=v=>String(v??'').trim();
  function document(value,binding){
    const b=C.binding(binding);
    if(value==null)return {schema:1,binding:b,rules:[]};
    if(value.schema!==1||!C.sameBinding(value.binding,b))throw Error('These seller rules belong to another hotel. Reload this hotel’s rules.');
    const rules=list(value.rules);
    if(rules.length>50)throw Error('Keep at most 50 seller rules for one hotel.');
    const ids=new Set();
    for(const r of rules){
      if(!/^[a-zA-Z0-9_-]{1,80}$/.test(r.id||'')||ids.has(r.id)||!/^\d+$/.test(r.fromId||'')||!/^\d+$/.test(r.toId||'')||r.fromId===r.toId||typeof r.enabled!=='boolean'||(r.productId!==''&&!/^\d+$/.test(r.productId||'')))throw Error('A seller rule is incomplete. Edit or remove it before continuing.');
      ids.add(r.id);
    }
    const overlap=(a,b)=>!a.productId||!b.productId||a.productId===b.productId,active=rules.filter(r=>r.enabled);
    for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){
      const a=active[i],z=active[j];if(!overlap(a,z))continue;
      if(a.fromId===z.fromId)throw Error('Two enabled rules match the same seller and package. Disable one first.');
      if(a.toId===z.fromId||z.toId===a.fromId)throw Error('These rules would move a sale again on the next run. Choose the final seller directly.');
    }
    return {schema:1,binding:b,rules:rules.map(r=>({...r}))};
  }
  function sources(snapshot){const people=new Map(snapshot.contributors.map(p=>[String(p.id),p]));for(const r of snapshot.records)if(r.propertyId===snapshot.binding.propertyId&&r.departmentId===snapshot.binding.departmentId&&/^\d+$/.test(String(r.contributorId))&&!people.has(String(r.contributorId)))people.set(String(r.contributorId),{id:String(r.contributorId),name:/^unknown(\s+user)?$/i.test(String(r.seller||'').trim())?'Unknown seller (ID '+r.contributorId+')':r.seller||'Seller '+r.contributorId,activeStatus:'UNLISTED'});return [...people.values()];}
  function create(input,snapshot,existing){
    const doc=document(existing,snapshot.binding),fromId=text(input.fromId),toId=text(input.toId),productId=text(input.productId),people=snapshot.contributors;
    const from=sources(snapshot).find(p=>String(p.id)===fromId),to=people.find(p=>String(p.id)===toId);
    if(!from||!to||to.activeStatus!=='NORMAL')throw Error('Choose the existing seller and an active replacement from this hotel.');
    if(fromId===toId)throw Error('Choose a different replacement seller.');
    if(productId&&!snapshot.products.some(p=>String(p.id)===productId&&p.activeStatus==='NORMAL'))throw Error('Choose an active package from this hotel.');
    const previous=input.id&&doc.rules.find(r=>r.id===input.id);
    if(input.id&&!previous)throw Error('This rule changed. Reload the seller rules.');
    const rule={id:previous?.id||'sr_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,10),fromId,toId,fromName:from.name,toName:to.name,productId,enabled:input.enabled===undefined?(previous?.enabled??true):input.enabled,by:text(input.by).slice(0,100),at:new Date().toISOString()};
    return document({...doc,rules:[...doc.rules.filter(r=>r.id!==rule.id),rule]},snapshot.binding);
  }
  function compile(snapshot,value){
    const doc=document(value,snapshot.binding),bySeller=new Map(),people=new Map(snapshot.contributors.map(p=>[String(p.id),p]));
    for(const r of doc.rules)if(r.enabled){if(!bySeller.has(r.fromId))bySeller.set(r.fromId,[]);bySeller.get(r.fromId).push(r);}
    return {document:doc,match(record){
      const rule=(bySeller.get(String(record.contributorId))||[]).find(r=>!r.productId||r.productId===String(record.productId));if(!rule)return null;
      const to=people.get(rule.toId);if(!to||to.activeStatus!=='NORMAL')return {rule,issue:'The replacement seller is no longer active in this hotel.'};
      return {rule,to,reason:'Saved seller rule: '+(record.seller||rule.fromName)+' → '+to.name+' (IDs '+rule.fromId+' → '+rule.toId+').'};
    }};
  }
  function match(record,snapshot,value){return compile(snapshot,value).match(record);}

  return {document,create,match,sources,compile};
});
