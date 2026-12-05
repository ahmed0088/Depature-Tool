// Read-only seller suggestions for sales credited to an unknown contributor.
// Matches each sale to an Opera journal charge by business date, room and amount,
// then reads the seller name written in the charge text. Never writes anything.
(function(root){
  'use strict';
  const C=()=>root.InGaugeAuditCore,M=()=>root.ManualUpsells;
  const trim=v=>String(v??'').trim();
  const normRoom=v=>{const t=trim(v);return /^\d+$/.test(t)?String(Number(t)):t.toUpperCase();};
  const noteOf=j=>[...new Set([j.REFERENCE,j.REMARK].map(trim).filter(Boolean))].join(' | ');
  const dayOf=j=>M()?.date?M().date(j.BUSINESS_DATE):'';
  const netCents=j=>{const A=M()?.amount;if(!A)return null;const d=A(j.CASHIER_DEBIT),c=A(j.CASHIER_CREDIT);return d===null||c===null?null:d-c;};
  // Words that are never a seller name in a charge note.
  const STOP=new Set(('EARLY LATE CHECK IN OUT C/IN C/OUT CHECK-IN CHECK-OUT UPSELL UPSELLS SELL BREAKFAST BB B/B NIGHT NIGHTS NITE PAX PAXS ROOM ROOMS UPGRADE FEE FEES ARRIVAL DEPARTURE PACKAGE PACKAGES INCLUDED INCLUSIVE FOR THE STAY CORNER CHARGE CHARGES AED DHS DIRHAM DIRHAMS NO OF PER TILL UNTIL PM AM DAY DAYS GUEST EXTRA ADULT ADULTS CHILD CHILDREN KIDS BUFFET DINNER LUNCH EVENING MORNING RATE PLAN COMP COMPLIMENTARY FREE PAID CASH CARD CITY KING TWIN DOUBLE SINGLE BED BEDS PERSON PERSONS PEOPLE NOS QTY FULL HALF').split(' '));
  const cleanCand=v=>String(v||'').replace(/\s+/g,' ').trim().replace(/^[ .,'\-*]+|[ .,'\-*]+$/g,'');
  function candidates(note){
    const out=[],seen=new Set(),push=v=>{v=cleanCand(v);const k=v.toLowerCase();if(v&&v.length>=3&&!seen.has(k)){seen.add(k);out.push(v);}};
    const usable=v=>{const ws=v.split(' ').filter(Boolean);return ws.length&&ws.length<=4&&!ws.every(w=>STOP.has(w.toUpperCase()))&&!/\d/.test(v);};
    for(const m of note.matchAll(/\*{1,2}\s*([A-Za-z][A-Za-z .'-]*?)(?=\s+-\s+\d|\*{1,2}|\||$)/g))if(usable(m[1]))push(m[1]);
    for(const m of note.matchAll(/[-–]\s*([A-Za-z][A-Za-z .'-]*?)\s*(?=\||$)/g))if(usable(m[1]))push(m[1]);
    const words=note.split(/\s+/).map(w=>cleanCand(w)).filter(w=>w&&/[A-Za-z]/.test(w)&&!/^\d/.test(w)&&!STOP.has(w.toUpperCase()));
    for(let n=Math.min(3,words.length);n>=1;n--){const tail=words.slice(words.length-n).join(' ');if(usable(tail))push(tail);}
    return out;
  }
  function resolve(note,sellers){
    const people=new Map();
    for(const cand of candidates(note)){
      let who;try{who=C()?.resolveSeller?.(cand,sellers);}catch(_){continue;}
      if(who?.state==='matched'&&who.person)people.set(String(who.person.id),{person:who.person,raw:cand});
    }
    return people.size===1?[...people.values()][0]:null;
  }
  // The name explicitly written after ** or a dash, for display when it is not on the seller list.
  function rawName(note){
    for(const m of note.matchAll(/\*{1,2}\s*([A-Za-z][A-Za-z .'-]*?)(?=\s+-\s+\d|\*{1,2}|\||$)/g)){const v=cleanCand(m[1]);if(v)return v;}
    for(const m of note.matchAll(/[-–]\s*([A-Za-z][A-Za-z .'-]*?)\s*(?=\||$)/g)){const ws=m[1].split(/\s+/).filter(w=>w&&!/^\d/.test(w)&&!STOP.has(w.toUpperCase()));if(ws.length)return cleanCand(ws.join(' '));}
    const tail=candidates(note);return tail.length?tail[tail.length-1]:'';
  }
  function journalRows(S){const d=S?.independent?S.reports:root.ManualUpsells?.state?.data;const rows=d?.journal?.rows;return Array.isArray(rows)?rows:[];}
  function index(S,snapshot){
    const rows=journalRows(S),byKey=new Map();
    for(const j of rows){const day=dayOf(j),cents=netCents(j);if(!day||cents===null)continue;const k=day+'|'+normRoom(j.ROOM)+'|'+cents;if(!byKey.has(k))byKey.set(k,[]);byKey.get(k).push(j);}
    return {rows,byKey,sellers:snapshot?.contributors||[]};
  }
  let cache={rows:null,sellers:null,value:null};
  function cached(S,snapshot){const rows=journalRows(S),sellers=snapshot?.contributors||[];if(cache.rows===rows&&cache.sellers===sellers)return cache.value;const value=index(S,snapshot);cache={rows,sellers,value};return value;}
  function lookup(idx,rr){
    if(!rr?.businessDate||!Number.isSafeInteger(rr?.totalCents))return [];
    const day=rr.businessDate,room=normRoom(rr.room),out=[];
    for(let d=-2;d<=2;d++){const hit=idx.byKey.get(day+'|'+room+'|'+(rr.totalCents+d));if(hit)out.push(...hit);}
    return out;
  }
  function forRecord(idx,rr){
    if(!idx||!idx.rows.length)return {state:'no-journal',note:''};
    const hits=lookup(idx,rr);
    if(!hits.length)return {state:'no-match',note:''};
    const note=[...new Set(hits.map(noteOf).filter(Boolean))].join(' | ');
    const people=new Map();
    for(const j of hits){const res=resolve(noteOf(j),idx.sellers);if(res)people.set(String(res.person.id),res);}
    if(people.size===1){const res=[...people.values()][0];return {state:'matched',person:res.person,rawName:res.raw,note,rows:hits};}
    if(people.size>1)return {state:'conflict',note,rows:hits};
    const raw=[...new Set(hits.map(j=>rawName(noteOf(j))).filter(Boolean))][0]||'';
    return {state:raw?'unlisted':'unclear',rawName:raw,note,rows:hits};
  }
  function forPerson(idx,records){
    const perRecord=new Map(),people=new Map();let noted=0,matched=0;
    for(const rr of records||[]){const s=forRecord(idx,rr);perRecord.set(String(rr.id),s);if(s.note)noted++;if(s.state==='matched'){matched++;people.set(String(s.person.id),s.person);}}
    return {perRecord,noted,matched,best:people.size===1?[...people.values()][0]:null,anyJournal:!!(idx&&idx.rows.length)};
  }
  const api={journalRows,index,cached,forRecord,forPerson,candidates};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.InGaugeSellerSuggest=api;
})(typeof window!=='undefined'?window:globalThis);
