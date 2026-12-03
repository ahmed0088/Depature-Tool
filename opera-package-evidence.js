// Read-only package evidence. Catalogue prices are never journal revenue or seller credit.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.OperaPackageEvidence=api;})(typeof window!=='undefined'?window:globalThis,function(){
'use strict';
const text=v=>String(v??'').replace(/\s+/g,' ').trim(),norm=v=>text(v).toLowerCase().replace(/[^a-z0-9]/g,'');
function price(value){const m=text(value).match(/^(?:([A-Z]{3})\s+)?(-?\d[\d,]*\.\d{2})(?:\s+([A-Z]{3}))?$/);if(!m||!m[1]&&!m[3]||m[1]&&m[3]&&m[1]!==m[3])return null;const number=m[2].replace(/,/g,''),cents=Number(number.replace('.',''));return Number.isSafeInteger(cents)?{cents,currency:m[1]||m[3]}:null;}
function catalogue(tables=[]){
 const byCode=new Map(),conflicts=new Set();
 for(const table of tables){const head=(table.headers||[]).map(norm),index=Object.fromEntries(['code','description','calculationrule','rhythm','price','allowance','inrate','item'].map(k=>[k,head.indexOf(k)]));if(['code','description','calculationrule','rhythm','price'].some(k=>index[k]<0))continue;
  for(const source of table.rows||[]){const row=Array.isArray(source)?source:source.cells||[],code=text(row[index.code]).toUpperCase(),description=text(row[index.description]);if(!/^[A-Z][A-Z0-9_.-]{1,39}$/.test(code)||!description||norm(description)==='description')continue;const amount=price(row[index.price]);if(!amount)continue;
   const flags=source.flags||{},entry={code,description,calculationRule:text(row[index.calculationrule]),rhythm:text(row[index.rhythm]),basePrice:amount,allowance:price(row[index.allowance]),inRate:typeof flags.inrate==='boolean'?flags.inrate:null,itemAttached:typeof flags.item==='boolean'?flags.item:null,retiredHint:/\bdo not use\b|\binactive\b/i.test(description)};
   const old=byCode.get(code);if(old&&JSON.stringify(old)!==JSON.stringify(entry))conflicts.add(code);else byCode.set(code,entry);
  }
 }
 return {scope:'available_definitions',items:[...byCode.values()],conflicts:[...conflicts]};
}
function selected(body,definitions){
 const source=String(body||''),matches=[...source.matchAll(/\bSelected\s+Packages\b/gi)];if(!matches.length)return {found:false,items:[],unknown:true};let section=source.slice(matches.at(-1).index+matches.at(-1)[0].length);const stop=section.search(/\n\s*(?:Payment Instructions|Fixed Charges|Routing Instructions|Deposit\/Cancellation)\s*\n/i);if(stop>=0)section=section.slice(0,stop);
 const lines=section.split(/\r?\n/).map(text).filter(x=>x&&!/^Close$/i.test(x)),codes=[...definitions].sort((a,b)=>b.code.length-a.code.length),starts=[];
 lines.forEach((line,i)=>{const d=codes.find(d=>line.toUpperCase().startsWith(d.code)&&(!line.slice(d.code.length).trim()||norm(d.description).startsWith(norm(line.slice(d.code.length)))));if(d)starts.push({i,d});});
 const items=starts.map(({i,d},n)=>{const block=lines.slice(i,starts[n+1]?.i??lines.length),value=label=>{const at=block.findIndex(v=>norm(v)===norm(label));return at>=0?block[at+1]??'':null;},quantity=label=>{const v=value(label);return v!==null&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;};return {code:d.code,description:d.description,unitPrice:price(value('Price')),quantity:quantity('Quantity'),calculatedQuantity:quantity('Calculated Quantity'),excludedQuantity:quantity('Excluded Quantity'),calculationRule:d.calculationRule,rhythm:d.rhythm,catalogueInRate:d.inRate,retiredHint:d.retiredHint,source:'reservation_selected'};});
 return {found:true,items,unknown:!items.length&&lines.length>0&&!lines.every(x=>/^(no (?:data|packages|results|records)(?: to display)?|none|add package items)$/i.test(x))};
}
function analyse({text:body,tables=[],expectedCount=null}={}){
 const available=catalogue(tables),picked=selected(body,available.items),issues=[];
 if(!picked.found)issues.push('The Selected Packages section is not visible.');
 if(!Number.isInteger(expectedCount)||expectedCount<0)issues.push('The linked package count could not be verified.');
 else if(picked.items.length!==expectedCount)issues.push('The read package items do not match the reservation’s package count.');
 if(picked.unknown)issues.push('The selected package text could not be uniquely identified.');
 if(available.conflicts.some(code=>picked.items.some(p=>p.code===code)))issues.push('Conflicting catalogue definitions require review.');
 return {state:issues.length?'partial':'read',scope:'reservation_selected',expectedCount,items:picked.items,catalogue:available,issues,amountBasis:'Package prices only; posted revenue comes from the financial journal.',sellerBasis:'The person who added a package must be verified in the activity history.'};
}
return {price,catalogue,selected,analyse};
});
