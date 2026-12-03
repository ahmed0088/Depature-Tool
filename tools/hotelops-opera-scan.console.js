// Strict navigation adapter for the cloud scan. Only list navigation, Search and pagination.
(function(){
'use strict';
const W=window,labels={departures:'Departures',inhouse:'In House',arrivals:'Arrivals'};
const vis=e=>!!e&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden=true],[data-hotelops]');
const text=e=>String(e?.getAttribute('aria-label')||e?.getAttribute('title')||e?.innerText||'').replace(/\s+/g,' ').trim();
const nodes=()=>[...document.querySelectorAll('a,button,[role=button],[role=menuitem],[role=link],[role=option],[role=tab]')].filter(vis);
const exact=t=>{const found=nodes().filter(e=>text(e).toLowerCase()===t.toLowerCase()),leaf=found.filter(e=>!found.some(x=>x!==e&&e.contains(x)));return leaf;};
const enabled=e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&!/p_AFDisabled|disabled/.test(e.className||'');
function click(e,allowed){if(!e||!enabled(e)||!allowed.test(text(e)))return false;e.click();return true;}
function navigate(kind){
 const name=labels[kind];if(!name)throw Error('Unsupported scan list.');
 const hits=exact(name);if(hits.length===1)return click(hits[0],new RegExp('^'+name+'$','i'))?'list':'blocked';
 const site=exact('Site Map');if(site.length===1)return click(site[0],/^site map$/i)?'site':'blocked';
 const ham=nodes().filter(e=>/^(show menu|navigation menu|open menu|menu)$/i.test(text(e))||/ode_pg_sdbr/.test(e.id||''));
 if(ham.length===1){ham[0].click();return 'menu';}
 const front=exact('Front Desk');if(front.length===1)return click(front[0],/^front desk$/i)?'front':'blocked';
 return 'unavailable';
}
function fieldLabel(e){if(e.getAttribute('aria-label'))return e.getAttribute('aria-label').trim().replace(/:$/,'');return [...e.labels||[]].map(l=>{const n=l.cloneNode(true);n.querySelectorAll('input,select,textarea,button').forEach(x=>x.remove());return n.textContent;}).join(' ').replace(/\s+/g,' ').trim().replace(/:$/,'');}
function filters(){return [...document.querySelectorAll('input,select')].filter(vis).some(e=>{
 if(/checkbox|radio|hidden|button|submit/.test(e.type||''))return false;
 const label=fieldLabel(e);
 return /^(room( number| no)?|confirmation( number| no)?|name|first name|last name|room type|company|travel agent|rate code|source|group|block code)$/i.test(label)&&!!String(e.value||'').trim()&&!/^(all|any|select|choose|[-–—*]+)$/i.test(e.value);
});}
function search(){const x=exact('Search');return x.length===1&&click(x[0],/^search$/i);}
function property(){
 const found=new Set(),add=value=>{const m=String(value||'').trim().match(/^([A-Z0-9]{3,8})(?:\s|$|\s*[-–])/);if(m&&/[A-Z]/.test(m[1])&&/\d/.test(m[1]))found.add(m[1]);},walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node,n=0;
 const header=W.__hoOp?.header?.();if(header?.property)add(header.property);
 for(const e of document.querySelectorAll('input,select,[role=combobox]'))if(vis(e)&&/^property\s*:?$/i.test(e.getAttribute('aria-label')||e.title||'')){
  if(e.matches('input,select'))add(e.value);else {const c=[...e.querySelectorAll('input,select')].filter(vis);if(c.length===1)add(c[0].value);}
 }
 while((node=walker.nextNode())&&n++<40000){if(!vis(node.parentElement))continue;const inline=node.nodeValue.match(/^\s*property\s*:\s*([A-Z0-9]{3,8})(?:\s*[-–].*)?\s*$/i);if(inline){add(inline[1]);continue;}if(!/^\s*property\s*:?\s*$/i.test(node.nodeValue))continue;
  const e=node.parentElement,label=e.closest('label'),bound=label?.htmlFor?document.getElementById(label.htmlFor):null;for(const candidate of [bound,e.nextElementSibling,e.parentElement?.nextElementSibling,e.parentElement?.parentElement?.nextElementSibling]){
   if(!candidate||!vis(candidate))continue;const inp=candidate.matches?.('input,select')?candidate:[...candidate.querySelectorAll?.('input,select')||[]].find(vis),value=String(inp&&vis(inp)?inp.value:candidate.textContent||'').trim();add(value);
  }
 }
 return found.size===1?[...found][0]:'';
}
function propertyName(){
 const code=property(),found=new Set();if(!code)return '';const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let node,n=0;
 while((node=walk.nextNode())&&n++<40000){const value=String(node.nodeValue||'').replace(/\s+/g,' ').trim(),match=value.match(new RegExp('^'+code+'\\s+[-–]\\s+(.{2,110})$'));if(!match)continue;const e=node.parentElement;if(!e||!e.closest('[id^="pt1:oc_pg_pt"]')||e.closest('main,[role=main],[id*="mainRegion"],table,[role=grid],[role=dialog],[role=alertdialog],[data-hotelops],[hidden],[aria-hidden=true],input,select,textarea')||!vis(e))continue;const r=e.getBoundingClientRect();if(r.width&&r.height&&r.top>=0&&r.bottom<=180)found.add(match[1]);}return found.size===1?[...found][0]:'';
}

function dateFilter(biz){return [...document.querySelectorAll('input')].filter(vis).some(e=>{const label=fieldLabel(e);if(!e.value||!(/date/i.test(label)||e.type==='date'))return false;if(e.readOnly&&/business date/i.test(label))return false;return (W.__hoOp?.dateValue?.(String(e.value))||String(e.value))!==biz;});}
function snapshot(){
 if(!W.__hoOp)return null;W.__hoOp.scan();
 const state=W.__hoOp.state();
 if(!labels[state.kind])return null;
 return {kind:state.kind,date:state.date||state.businessDate,businessDate:state.businessDate,title:state.title,total:state.total,countKnown:state.countKnown,prop:property(),rows:state.rows,filtered:!!state.filtered||filters()||dateFilter(state.businessDate)};
}
function advance(){
 const x=nodes().filter(e=>/^(next( page)?|go to next page)$/i.test(text(e))&&enabled(e));
 if(x.length===1&&click(x[0],/^(next( page)?|go to next page)$/i))return 'page';
 const containers=[...document.querySelectorAll('[role=grid],div[class*=scroller],div[id$="::scroller"],div[style*=overflow]')].filter(e=>vis(e)&&e.scrollHeight>e.clientHeight+10&&e.clientHeight>80&&e.querySelector('tr,[role=row]'));
 containers.sort((a,b)=>a.querySelectorAll('tr,[role=row]').length-b.querySelectorAll('tr,[role=row]').length);
 const sc=containers[0];if(sc&&sc.scrollTop+sc.clientHeight<sc.scrollHeight-3){sc.scrollTop+=Math.max(80,sc.clientHeight-35);sc.dispatchEvent(new Event('scroll',{bubbles:true}));return 'scroll';}
 return '';
}
function previous(){const x=nodes().filter(e=>/^(previous( page)?|go to previous page)$/i.test(text(e))&&enabled(e));if(x.length===1&&click(x[0],/^(previous( page)?|go to previous page)$/i))return 'page';const sc=[...document.querySelectorAll('[role=grid],div[class*=scroller],div[id$="::scroller"],div[style*=overflow]')].filter(e=>vis(e)&&e.scrollTop>0&&e.clientHeight>80&&e.querySelector('tr,[role=row]')).sort((a,b)=>a.querySelectorAll('tr,[role=row]').length-b.querySelectorAll('tr,[role=row]').length)[0];if(sc){sc.scrollTop=0;sc.dispatchEvent(new Event('scroll',{bubbles:true}));return 'scroll';}return '';}
W.__hoOperaScanDom={property,propertyName,previous,pageKey:()=>[...new Set(nodes().map(text).filter(t=>/^\d{6,40}$/.test(t)))].sort().join('|'),openReservation:conf=>{const x=exact(String(conf));return x.length===1&&click(x[0],/^\d+$/);},openBilling:()=>{for(const name of ['Billing','Manage Billing']){const x=exact(name);if(x.length===1&&click(x[0],/^(Billing|Manage Billing)$/i))return true;}return false;},navigate,search,snapshot,advance,filters,busy:()=>{try{const adf=W.AdfPage?.PAGE;if(typeof adf?.isSynchronizedWithServer==='function'&&!adf.isSynchronizedWithServer())return true;}catch(_){}return [...document.querySelectorAll('[aria-busy=true],[role=progressbar],[class*=BusyIndicator]')].some(vis);}};
})();
