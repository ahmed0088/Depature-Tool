'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8'),markup=read('index.html');
const sheets=[...markup.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/?\s*>/g)].map(m=>m[1]);
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});try{
for(const [width,height] of [[320,640],[390,844],[740,360],[844,390],[1280,900]]){
 const p=await browser.newPage({viewport:{width,height},isMobile:height<=390,hasTouch:height<=390,reducedMotion:'reduce',serviceWorkers:'block'}),requests=[],errs=[];p.on('request',r=>requests.push(r.url()));p.on('pageerror',e=>errs.push(e.message));p.setDefaultTimeout(2500);
 await p.route('**/*',r=>r.abort());await p.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width, initial-scale=1"><body></body></html>');
 await p.evaluate(source=>{
  const d=new DOMParser().parseFromString(source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),'text/html');
  const shell=document.createElement('div');shell.id='appWrapper';shell.innerHTML='<div class="layout"><main class="main"></main></div>'; document.body.append(shell);
  for(const id of ['arrivals','purpose','arrivals-proc','td-audit','fnb-handover','guestmem']) shell.querySelector('main').append(d.getElementById('panel-'+id));
  shell.querySelectorAll('[src],[srcset],iframe').forEach(e=>e.remove());
  window._testCalls=[];window.logActivity=()=>{};window.showToast=()=>{};
  Object.defineProperty(window,'localStorage',{value:{getItem:()=>null,setItem:()=>{}}});
 },markup);
 for(const f of sheets)await p.addStyleTag({content:read(f)});
 for(const f of ['state.js','utils.js','arrivals-purpose.js','arrivals-proc.js','td-audit.js','manual-upsells.js','opera-fnb.js','guest-memory.js'])await p.addScriptTag({content:read(f)});
 await p.evaluate(()=>{
   const sample=[{room:'0408',conf:'DEMO1001',name:'EXAMPLE, ALEXANDRIA LONG DISPLAY NAME',purpose:'Business',nights:4,nat:'',email:'',source:'Walk-in',remarks:'Example note'}, {room:'0516',conf:'DEMO1002',name:'EXAMPLE, MORGAN',purpose:'Leisure',nights:2,nat:'Example',email:'demo@example.test',source:'ALL App',remarks:''}];
   arrGuests=sample.map(g=>({...g}));purposeGuests=sample.map(g=>({...g,originOfTravel:''}));
   arrRender();purposeRender();
   window.debounceSavePurpose=()=>{};
   gmOnEdit=()=>window._testCalls.push('guest-memory-write');
   _gmStore={'EXAMPLE, ALEXANDRIA':{nat:'Example',email:'example@example.test',purpose:'Business',originOfTravel:'Example city',lastSeen:'2026-12-12'}};
   _gmRenderTable();
   document.getElementById('gmPanelContent').style.display='block';
   document.getElementById('gmLockOverlay').style.display='none';
   apDays=[['12-12-2026',{rms:7,upsell:3,adl:11,fbWith:8,fbWithout:3,fo:2}],['13-12-2026',{rms:4,upsell:1,adl:8,fbWith:4,fbWithout:4,fo:1}]];
   document.getElementById('ap-out').style.display='block';apRenderCards();apRenderTable();
   const d=new Date('2026-11-04T12:00:00Z');const room={room:'0408',dtcmName:'EXAMPLE NAME',operaName:'EXAMPLE DIFFERENT',dtcmNights:30,dtcmFees:300,capDate:d,checkIn:new Date('2026-10-05T12:00:00Z'),inHouse:true,nameMatch:false,excessNights:2,excessAmount:20,hasOperaData:true};
   tdaResults=[room,{...room,room:'0516',nameMatch:true,excessNights:0,excessAmount:0,zeroNights:2}];document.getElementById('tdaResultsWrap').style.display='block';tdaRenderKpis();tdaRender();
   let f=document.getElementById('panel-fnb-handover');f.innerHTML='<div class="osc-card" id="oscFnb"></div>';
   const cols=['TRX_NO','TRX_CODE','TRX_DESC','BUSINESS_DATE','ROOM','CASHIER_DEBIT','CASHIER_CREDIT','CURRENCY1','GUEST_FULL_NAME','REMARK'];
   const row=(num,code,desc,room)=>[num,code,desc,'12-DEC-26',room,'50','','AED','This name must not render','This note must not render'];
   const txt=[cols,row(1,'9831','Dinner buffet','0408'),row(2,'9832','Breakfast and coffee','0516'),row(3,'9832','Breakfast and coffee','0408')].map(l=>l.join('\t')).join('\n');
   const src=OperaFnb.prepare(txt,{kind:'journal',state:'collected',period:{from:'2026-12-12',to:'2026-12-12'},codeScope:'selected',codes:['9831','9832']});
   OperaFnb.mount(f.firstElementChild,src,'Example hotel',()=>{throw Error('Export is not tested in this fixture');},{now:new Date('2026-12-12T12:00:00Z'),initialDates:['2026-12-12','']});
 });
 for(const id of ['arrivals','purpose','arrivals-proc','td-audit','fnb-handover','guestmem']){
   await p.evaluate(id=>{showPanel(id);document.querySelector('main').scrollTop=0;},id);
   const panel=p.locator('#panel-'+id);assert(await panel.evaluate(e=>e.getBoundingClientRect().right<=innerWidth));
   if(id==='arrivals'||id==='purpose'||id==='arrivals-proc') {
     const more=panel.locator('.ho-work-more > summary');await more.click();const buttons=panel.locator('.ho-work-secondary button');assert(await buttons.count()>=3);
     assert(await buttons.evaluateAll(a=>a.every(b=>b.getBoundingClientRect().right<=innerWidth+1)));await more.click();
   }
   if(id==='arrivals'||id==='purpose') {
    await panel.locator(id==='arrivals'?'#arrSearch':'#purposeSearch').fill('alexandria');
    assert.equal(await panel.locator('.pc-row').count(),1);
    if(width<769){const row=panel.locator('.pc-line');await row.click();assert.equal(await row.getAttribute('aria-expanded'),'true');assert(await panel.locator('.pc-more').isVisible());await row.press('Space');assert.equal(await row.getAttribute('aria-expanded'),'false');const view=panel.locator('.ho-mobile-view');await view.click();assert(await panel.locator('.ho-data-table').isVisible());await view.click();assert(await row.isVisible());}
    await panel.locator(id==='arrivals'?'#arrSearch':'#purposeSearch').fill('');
    if(width<769)await panel.locator('.pc-line').first().scrollIntoViewIfNeeded();
   }
   if(id==='purpose'||id==='guestmem'){
    if(id==='purpose'&&width<769)await panel.locator('.ho-mobile-view').click();
    const table=panel.locator('.ho-scroll-table');
    const size=await table.evaluate(e=>({scroll:e.scrollWidth,client:e.clientWidth,right:e.getBoundingClientRect().right}));
    assert(size.client>0&&size.right<=width+1,`${id} clipped outside scroll container at ${width}`);
    const editable=await table.locator('tbody tr').first().locator('input,select,button').all();
    for(const field of editable){
     const range=await field.evaluate(e=>{const b=e.closest('.ho-scroll-table'),r=e.getBoundingClientRect(),t=b.getBoundingClientRect(),room=b.querySelector('tbody td:nth-child(3)');
      const pinned=room&&getComputedStyle(room).position==='sticky'&&!room.contains(e); const inset=pinned?room.offsetWidth:0;
      const start=r.left-t.left+b.scrollLeft,end=start+r.width,max=b.scrollWidth-b.clientWidth;
      return {left:Math.max(0,end-b.clientWidth),right:Math.min(max,start-inset),kind:e.tagName};
     });
     assert(range.left<=range.right+2,`${id} cannot fully show ${range.kind} at ${width}: ${JSON.stringify(range)}`);
    }
    const action=table.locator('tbody tr').first().locator('td:last-child button');
    await action.focus(); await action.scrollIntoViewIfNeeded();
    const controls=await action.evaluate(e=>{const box=e.closest('.ho-scroll-table'),r=e.getBoundingClientRect(),t=box.getBoundingClientRect();return {visible:r.left>=t.left-1&&r.right<=t.right+1, width:r.width, scroll:box.scrollLeft};});
    assert(controls.visible,`${id} final action unreachable at ${width}`);
    if(width<769)assert(controls.width>=44,`${id} target too small at ${width}`);
    if(size.scroll>size.client+2)assert(controls.scroll>0,`${id} final action not reached by scrolling`);
    if(process.env.PREVIEW&&width!==320)await p.screenshot({path:`/downloads/hotelops-table-${id}-${width}.png`});
    await table.focus();
    if(size.scroll>size.client+2){await table.evaluate(el=>el.scrollLeft=0);await p.keyboard.press('ArrowRight');await p.waitForFunction(n=>document.querySelector(`#panel-${n} .ho-scroll-table`).scrollLeft>0,id);}
    if(id==='purpose'&&width<769)await panel.locator('.ho-mobile-view').click();
   }
   if(id==='arrivals-proc'){assert.equal(await panel.locator('#ap-tbody tr').count(),2);await panel.locator('#ap-out').scrollIntoViewIfNeeded();}
   if(id==='td-audit'){await panel.locator('#tdaResultsWrap').scrollIntoViewIfNeeded();assert.equal(await panel.locator('#tdaTable tr').count(),2);if(width<769){assert(await panel.locator('.tda-wide').isHidden());const card=panel.locator('.tda-result-card.flagged');assert.match(await card.innerText(),/Room 0408.*2 excess nights · AED 20/s);await card.locator('summary').click();assert.match(await card.innerText(),/EXAMPLE DIFFERENT/);}}
   if(id==='fnb-handover'){await p.getByText('Breakfast and coffee').click();assert.match(await p.locator('[data-fnb-status]').innerText(),/2 selected/);assert(!/This name|This note/.test(await panel.innerText()));}
   if(process.env.PREVIEW&&width!==320)await p.screenshot({path:`/downloads/hotelops-batch2-${id}-${width}.png`});
 }
 assert.deepEqual(errs,[]);assert.deepEqual(requests,[]);await p.close();
}
console.log('Populated Arrivals, Purpose of Stay, Arrivals Processor, TD audit, Guest Memory and F&B component layouts verified on portrait phone, landscape phone and desktop; no network.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
