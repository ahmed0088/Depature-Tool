// Observed Oracle package cards and catalogue. Read-only DOM extraction; no Edit/Add/Save actions.
(function(){
'use strict';
const W=window,P=W.OperaPackageEvidence;
const vis=e=>!!e&&!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&!e.closest('[hidden],[aria-hidden=true],[data-hotelops]'),text=e=>String(e?.innerText||e?.textContent||'').replace(/\s+/g,' ').trim(),label=e=>e.getAttribute('aria-label')||e.title||text(e),controls=root=>[...root.querySelectorAll('a,button,[role=button],[role=tab]')].filter(vis);
function dialogs(){return [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter(vis);}
function packageDialog(){return dialogs().filter(e=>/Selected\s+Packages/i.test(e.innerText||'')).at(-1)||null;}
function boolean(value){return value==='true'?true:value==='false'?false:null;}
function flag(cell){if(!cell)return null;const values=[...cell.querySelectorAll('input[type=checkbox],[aria-checked],[_adfsbv]')].map(e=>e.matches('input')?!!e.checked:boolean(e.hasAttribute('aria-checked')?e.getAttribute('aria-checked'):e.getAttribute('_adfsbv')));return values.length&&new Set(values).size===1?values[0]:null;}
function tables(root){return [...root.querySelectorAll('table')].filter(vis).flatMap(table=>{
 const ownRows=[...table.querySelectorAll('tr')].filter(r=>vis(r)&&r.closest('table')===table),head=ownRows.find(r=>[...r.cells].some(c=>text(c)==='Code')&&[...r.cells].some(c=>text(c)==='Calculation Rule'));if(!head)return[];const headers=[...head.cells].map(text),split=/::ch::t$/.test(table.id||''),body=split?document.getElementById(table.id.replace(/::ch::t$/,'::db')):table;if(!body)return[];
 const rows=[...body.querySelectorAll('tr')].filter(r=>vis(r)&&r!==head&&!r.querySelector('tr')&&r.cells.length>=headers.length).map(r=>({cells:[...r.cells].map(text),flags:{inrate:flag(r.cells[headers.indexOf('In Rate')]),item:flag(r.cells[headers.indexOf('Item')])}}));return [{headers,rows}];
});}
function identity(conf,target){W.__hoOp?.scan();const state=W.__hoOp?.state?.(),header=W.__hoOp?.header?.();return !!state&&state.rows?.length===1&&String(state.rows[0].conf)===String(conf)&&W.__hoOperaScanDom?.property()===target.property&&header?.businessDate===target.businessDate;}
function open(){if(dialogs().length)return false;const hits=controls(document.body).filter(e=>/^Packages\s*\(\d+\)$/i.test(label(e))&&!e.disabled&&e.getAttribute('aria-disabled')!=='true');if(hits.length!==1)return false;hits[0].click();return true;}
function capture(conf,target){
 if(!P||!identity(conf,target))return {conf,state:'blocked',reason:'The reservation, property or business date changed before reading its packages.'};
 const root=packageDialog()||document.body,count=[...new Set(controls(document.body).map(e=>label(e).match(/^Packages\s*\((\d+)\)$/i)?.[1]).filter(v=>v!==undefined))];
 const result=P.analyse({text:root.innerText||'',tables:tables(root),expectedCount:count.length===1?Number(count[0]):null});return {...result,conf,property:target.property,businessDate:target.businessDate,at:Date.now()};
}
function close(){const root=packageDialog();if(!root)return false;const hits=controls(root).filter(e=>/^Close$/i.test(label(e))&&!e.disabled);if(hits.length!==1)return false;hits[0].click();return true;}
W.__hoOperaPackages={open,capture,close,identity};
})();
