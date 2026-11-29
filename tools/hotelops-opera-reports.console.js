// Supported report controls only. Unknown layouts/filters are reported for review.
(function(){
'use strict';
const names={journal:['Journal by Transaction Code','Financial Journal by Transaction Code','Financial Transactions by Transaction Code','finjrnlbytrans'],reservations:['Reservation Detail','Reservation Details','res_detail'],changes:['User Activity Log'],tax:['Financial Transactions by Tax Type','Financial Journal by Tax Type','finjrnlbytax']};
const vis=e=>!!e&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden=true],[data-hotelops]');
const label=e=>String(e.getAttribute('aria-label')||e.title||e.innerText||'').replace(/\s+/g,' ').trim();
const controls=()=>[...document.querySelectorAll('a,button,[role=button],[role=link],[role=menuitem],[role=option]')].filter(vis);
const enabled=e=>!e.disabled&&e.getAttribute('aria-disabled')!=='true';
const exact=t=>controls().filter(e=>label(e).toLowerCase()===t.toLowerCase()&&enabled(e));
const click=t=>{const xs=exact(t);if(xs.length!==1)return false;xs[0].click();return true;};
function fieldLabel(e){if(e.getAttribute('aria-label'))return e.getAttribute('aria-label').trim().replace(/:$/,'');return [...e.labels||[]].map(l=>{const n=l.cloneNode(true);n.querySelectorAll('input,select,textarea,button').forEach(x=>x.remove());return n.textContent;}).join(' ').replace(/\s+/g,' ').trim().replace(/:$/,'');}
const fields=()=>[...document.querySelectorAll('input,select')].filter(vis).map(e=>({e,label:fieldLabel(e)}));
function inventory(){return [...new Set(controls().map(label).filter(t=>/journal|reservation detail|activity log|tax type|immigration|in.house|arrival|departure/i.test(t)&&t.length<110))].slice(0,100);}
function open(kind){
 if(!names[kind])return 'unsupported';
 for(const t of names[kind])if(click(t))return 'report';
 if(click('Reports'))return 'reports';
 if(click('Site Map'))return 'site';
 if(click('Show Menu'))return 'menu';
 return 'unavailable';
}
function set(e,value){const d=Object.getOwnPropertyDescriptor(e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value');d.set.call(e,value);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}
function prepare(kind,from,to){
 if(!names[kind])return {issue:'Unsupported report.'};
 const titles=[...document.querySelectorAll('h1,h2,[role=heading]')].filter(vis).map(e=>String(e.innerText||'').trim().toLowerCase());
 if(!names[kind].some(n=>titles.includes(n.toLowerCase())))return {issue:'The exact report title could not be verified.'};
 const all=fields(),first=all.filter(x=>/^(from( date)?|start date|begin date|business date from)$/i.test(x.label)),last=all.filter(x=>/^(to( date)?|through( date)?|end date|business date to)$/i.test(x.label));
 if(first.length!==1||last.length!==1)return {issue:'The report date controls need a saved navigation adapter. No report was requested.'};
 const fmt=all.filter(x=>/^(file format|report format|output format|format)$/i.test(x.label)&&x.e.tagName==='SELECT');
 if(fmt.length!==1)return {issue:'The report export format could not be verified.'};
 const pattern=kind==='changes'?/^(pdf|portable document format)$/i:/^(txt|text|tab.delimited|delimited data|delimited text)$/i;
 const options=[...fmt[0].e.options].filter(o=>pattern.test(o.text.trim()));
 if(options.length!==1)return {issue:'The supported '+(kind==='changes'?'PDF':'delimited text')+' export option is unavailable.'};
 // Restrictive: never silently collect a report restricted to a room, cashier or user.
 const dateEls=[first[0].e,last[0].e],safe=new Set([...dateEls,fmt[0].e]);
 const filtered=all.some(x=>!safe.has(x.e)&&!/hidden|checkbox|radio|button|submit/.test(x.e.type||'')&&String(x.e.value||'').trim()&&!/^(all|any|select|choose|[-–—*]+)$/i.test(String(x.e.value).trim()));
 if(filtered)return {issue:'This report has other populated parameters. Its saved report settings need review before automatic collection.'};
 for(const [f,v] of [[first[0],from],[last[0],to]]){
  if(f.e.readOnly||f.e.disabled)return {issue:'The report dates cannot be edited in this layout.'};
  if(f.e.type==='date')set(f.e,v);
  else if(/yyyy([/. -])mm\1dd/i.test(f.e.placeholder||'')){const sep=f.e.placeholder.match(/yyyy([/. -])mm\1dd/i)[1];set(f.e,v.split('-').join(sep));}
  else if(/dd([/. -])mm\1yyyy/i.test(f.e.placeholder||'')){const sep=f.e.placeholder.match(/dd([/. -])mm\1yyyy/i)[1];set(f.e,[v.slice(8),v.slice(5,7),v.slice(0,4)].join(sep));}
  else return {issue:'The report date format is not verified. No report was requested.'};
 }
 set(fmt[0].e,options[0].value);
 return {ok:true,format:kind==='changes'?'pdf':'txt',values:[first[0].e.value,last[0].e.value,fmt[0].e.value],labels:[first[0].label,last[0].label,fmt[0].label]};
}
function verify(prep){const all=fields();return prep.labels.every((label,i)=>{const found=all.filter(x=>x.label===label);return found.length===1&&found[0].e.value===prep.values[i];});}
function download(){for(const name of ['Download','Generate Report','Run Report'])if(click(name))return true;return false;}
window.__hoOperaReports={inventory,open,prepare,verify,download};
})();
