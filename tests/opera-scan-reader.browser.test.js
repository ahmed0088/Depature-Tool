'use strict';
// Real reader and navigation/report adapters on synthetic Opera pages. No live accounts.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const {install,readList}=require('../scripts/opera-scan-cloud'),{collectReport}=require('../scripts/opera-scan-reports');
const C=require('../opera-scan-core'),ROOT=__dirname+'/../';
(async()=>{
 const browser=await chromium.launch({executablePath:[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({acceptDownloads:true}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>OPERA Cloud</title><main id="screen"></main>'}));await page.goto('https://example.oraclecloud.com/OperaCloud');
  const target={property:'AB123',url:page.url()};
  const row=(conf,room)=>`<tr><td>${conf}</td><td>${room}</td><td>Guest, Test</td><td>28-Nov-2026</td><td>29-Nov-2026</td><td>10.00</td></tr>`;
  const html=(body,count=2)=>`<label>Property</label><span>AB123 - Synthetic Hotel</span><span>Business Date: 29-Nov-2026</span><h1>Departures</h1><div><span role="status">${count} results</span><table><tr><th>Confirmation Number</th><th>Room</th><th>Name</th><th>Arrival</th><th>Departure</th><th>Balance</th></tr>${body}</table></div>`;
  await page.evaluate(html=>document.getElementById('screen').innerHTML=html,html(row('123456789','0102')+row('123456790','0103')));await install(page);
  let s=await readList(page,'departures',target);assert.equal(s.state,'complete',JSON.stringify(s));assert.equal(s.snapshot.total,2);assert.equal(s.snapshot.prop,'AB123');
  await page.evaluate(()=>{const i=document.createElement('input');i.setAttribute('aria-label','Room');i.value='102';document.getElementById('screen').append(i);});
  s=await readList(page,'departures',target);assert.equal(s.state,'partial');assert.match(s.reason,/filters/);
  await page.evaluate(html=>document.getElementById('screen').innerHTML=html,html(row('123456789','0102')));await install(page);
  s=await readList(page,'departures',target);assert.equal(s.state,'partial','1 of 2 cannot be a complete list');
  // The Next page adapter sees two pages but never presses an arbitrary transaction button.
  await page.evaluate(({h,r})=>{document.getElementById('screen').innerHTML=h;const next=document.createElement('button');next.textContent='Next page';next.onclick=()=>{document.querySelector('table').innerHTML='<tr><th>Confirmation Number</th><th>Room</th><th>Name</th><th>Arrival</th><th>Departure</th><th>Balance</th></tr>'+r;next.disabled=true;};document.getElementById('screen').append(next);},{h:html(row('123456789','0102')),r:row('123456790','0103')});await install(page);
  s=await readList(page,'departures',target);assert.equal(s.state,'complete',JSON.stringify(s));assert.equal(s.snapshot.rows.length,2);
  await page.evaluate(html=>document.getElementById('screen').innerHTML=html,html('',0));await install(page);s=await readList(page,'departures',target);assert.equal(s.state,'complete',JSON.stringify(s));assert.equal(s.snapshot.total,0);
  s=await readList(page,'departures',{...target,property:'XX999'});assert.equal(s.state,'blocked');
  await assert.rejects(()=>readList(page,'departures',target,{cancel:async()=>true}),/SCAN_CANCELLED/);
  // ADF may briefly disable a just-rendered navigation link. It is retried, never bypassed.
  {const arrivals=html(row('123456789','0102'),1).replace('<h1>Departures</h1>','<h1>Arrivals</h1>').replace('28-Nov-2026','29-Nov-2026');await page.evaluate(next=>{document.getElementById('screen').innerHTML='<h1>Site Map</h1><a id="arrivalsNav" aria-disabled="true">Arrivals</a>';const a=document.getElementById('arrivalsNav');a.onclick=()=>document.getElementById('screen').innerHTML=next;setTimeout(()=>a.setAttribute('aria-disabled','false'),150);},arrivals);await install(page);const got=await readList(page,'arrivals',target);assert.equal(got.state,'complete',JSON.stringify(got));}
  // Report title, date and format evidence required. Unknown nonempty parameters are blocked.
  await page.addScriptTag({content:fs.readFileSync(ROOT+'tools/hotelops-opera-reports.console.js','utf8')});
  await page.evaluate(()=>{document.getElementById('screen').innerHTML='<h1>Journal by Transaction Code</h1><label>From Date<input type="date"></label><label>Through Date<input type="date"></label><label>Format<select><option>PDF</option><option>Text</option></select></label>';});
  let prepared=await page.evaluate(()=>__hoOperaReports.prepare('journal','2026-11-01','2026-11-29'));assert.equal(prepared.ok,true,JSON.stringify(prepared));assert.equal(await page.locator('input').first().inputValue(),'2026-11-01');
  await page.evaluate(()=>{document.getElementById('screen').insertAdjacentHTML('beforeend','<label>Cashier<input value="One cashier"></label>');});
  prepared=await page.evaluate(()=>__hoOperaReports.prepare('journal','2026-11-01','2026-11-29'));assert.match(prepared.issue,/parameters/);
  await page.evaluate(()=>{window.mutating=0;document.getElementById('screen').innerHTML='<button onclick="mutating++">Post Charge</button><button onclick="mutating++">Settle</button>';});
  assert.equal(await page.evaluate(()=>__hoOperaReports.download()),false);assert.equal(await page.evaluate(()=>mutating),0);
  // Oracle may render Property in a direct input/select or a control bound by a label.
  for(const field of ['<label>Property</label><input readonly aria-label="Property" value="AB123">','<input readonly aria-label="Property" value="AB123">','<span>Property: AB123 - Synthetic Hotel</span>','<label>Property</label><select aria-label="Property"><option value="AB123">AB123 - Synthetic Hotel</option></select>','<label for="actualProperty">Property</label><div>Other header control</div><input id="actualProperty" readonly value="AB123">']){
   const source=html(row('123456789','0102')+row('123456790','0103')).replace('<label>Property</label><span>AB123 - Synthetic Hotel</span>',field);await page.evaluate(html=>document.getElementById('screen').innerHTML=html,source);await install(page);const found=await readList(page,'departures',target);assert.equal(found.state,'complete',JSON.stringify(found));assert.equal(found.snapshot.prop,'AB123');
  }
  // The live Oracle application header has no Property/Business Date labels.
  {const source=html(row('123456789','0102')+row('123456790','0103')).replace('<label>Property</label><span>AB123 - Synthetic Hotel</span><span>Business Date: 29-Nov-2026</span>','<div id="pt1:oc_pg_pt:globalHeader"><span>Sunday, 29 Nov, 2026</span><span>AB123 - Synthetic Hotel</span></div>');await page.evaluate(html=>{document.getElementById('screen').innerHTML=html;document.body.prepend(document.getElementById('pt1:oc_pg_pt:globalHeader'));},source);await install(page);const found=await readList(page,'departures',target);assert.equal(found.state,'complete',JSON.stringify(found));assert.equal(found.snapshot.businessDate,'2026-11-29');assert.equal(found.snapshot.prop,'AB123');assert.equal(await page.evaluate(()=>__hoOperaScanDom.propertyName()),'Synthetic Hotel');
   await page.evaluate(()=>document.getElementById('screen').insertAdjacentHTML('beforeend','<input aria-label="Departure Date" value="29-11-2026">'));assert.equal(await page.evaluate(()=>__hoOperaScanDom.snapshot().filtered),false,'same business date in Opera display format is not a foreign-day filter');await page.locator('input[aria-label="Departure Date"]').fill('28-11-2026');assert.equal(await page.evaluate(()=>__hoOperaScanDom.snapshot().filtered),true,'a different date still blocks full daily coverage');await page.locator('input[aria-label="Departure Date"]').evaluate(e=>e.remove());
   await page.evaluate(()=>{document.getElementById('pt1:oc_pg_pt:globalHeader').insertAdjacentHTML('beforeend','<span style="display:none">XX999 - Hidden Hotel</span>');document.getElementById('screen').insertAdjacentHTML('beforeend','<main id="pt1:oc_pg_pt:mainRegion:fake"><span>XX999 - Page Hotel</span><span>Monday, 30 Nov, 2026</span></main>');});assert.deepEqual(await page.evaluate(()=>__hoOp.header()),{property:'AB123',businessDate:'2026-11-29'},'page content and hidden stale headers cannot select a hotel or business date');
   await page.evaluate(()=>document.getElementById('screen').insertAdjacentHTML('beforeend','<span>Business Date: 28-Nov-2026</span>'));await install(page);assert.equal(await page.evaluate(()=>{__hoOp.scan();return __hoOp.state().businessDate;}),'','conflicting labelled and global dates must block');await page.evaluate(()=>document.getElementById('pt1:oc_pg_pt:globalHeader').remove());
  }
  // Native download is read back by the existing journal parser, not assumed from a button click.
  const journal=fs.readFileSync(ROOT+'tests/fixtures/oct1-4.opera.txt','utf8');
  await page.evaluate(journal=>{
   document.getElementById('screen').innerHTML='<label>Property</label><span>AB123 - Synthetic Hotel</span><span>Business Date: 29-Nov-2026</span><button id="openReport">Journal by Transaction Code</button><div id="report"></div>';
   document.getElementById('openReport').onclick=()=>{document.getElementById('report').innerHTML='<h1>Journal by Transaction Code</h1><label>From Date<input type="date"></label><label>Through Date<input type="date"></label><label>Format<select><option>PDF</option><option>Text</option></select></label><button id="downloadReport">Download</button>';document.getElementById('downloadReport').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([journal],{type:'text/plain'}));a.download='finjrnlbytrans.txt';a.click();};};
  },journal);
  const report=await collectReport(page,'journal',target,{from:'2026-10-01',to:'2026-10-04'});
  assert.equal(report.state,'collected',JSON.stringify(report));assert(report.rows>0);assert.equal(Buffer.from(report.base64,'base64').toString(),journal);assert.match(report.name,/finjrnlbytrans/);
  // ADF wraps a menu anchor in another button role; this is one action, not two choices.
  await page.evaluate(()=>{window.reportNav=0;document.getElementById('screen').innerHTML='<div role="button" aria-label="Reports"><a id="reportsNav">Reports</a></div><div id="catalog"></div>';document.getElementById('reportsNav').onclick=()=>{reportNav++;document.getElementById('catalog').innerHTML='<a id="manageReports">Manage Reports</a>';document.getElementById('manageReports').onclick=()=>reportNav++;};});await page.addScriptTag({content:fs.readFileSync(ROOT+'tools/hotelops-opera-reports.console.js','utf8')});assert.equal(await page.evaluate(()=>__hoOperaReports.open('journal')),'reports');assert.equal(await page.evaluate(()=>__hoOperaReports.open('journal')),'catalog');assert.equal(await page.evaluate(()=>reportNav),2);
  await page.evaluate(()=>{window.ambiguousNav=0;document.getElementById('screen').innerHTML='<button onclick="ambiguousNav++">Reports</button><button onclick="ambiguousNav++">Reports</button>';});assert.equal(await page.evaluate(()=>__hoOperaReports.open('journal')),'unavailable');assert.equal(await page.evaluate(()=>ambiguousNav),0,'independent duplicate controls still require review');
  // Cashier access cannot turn into transaction actions, and a failed PIN is never automatically retried.
  const {readBill}=require('../scripts/opera-scan-bills');
  await page.evaluate(()=>{
   document.getElementById('screen').innerHTML='<h1>Reservation</h1><div id="cashier"></div>';
   window.cashierClicks=0;window.pinSubmits=0;
   window.__hoOp.stop(true);window.__hoOp={scan:()=>{},state:()=>({kind:'details',prop:'AB123',businessDate:'2026-11-29',rows:[{conf:'123456789',room:'0102',name:'Guest, Test'}]})};
   window.__hoOperaScanDom={property:()=> 'AB123',openReservation:()=>true,openBilling:()=>{cashierClicks++;document.getElementById('cashier').innerHTML='<label>Cashier PIN<input type="password"></label><button id="cashierLogin">Cashier Login</button>';document.getElementById('cashierLogin').onclick=()=>{pinSubmits++;};return true;}};
  });
  let bill=await readBill(page,{conf:'123456789'},target);assert.equal(bill.state,'unavailable');assert.match(bill.reason,/OPERA_CASHIER_PIN/);assert.equal(await page.evaluate(()=>pinSubmits),0);
  const cashier={attempted:true};bill=await readBill(page,{conf:'123456789'},target,{pin:'synthetic-pin',cashier});assert.equal(bill.stopBilling,true);assert.equal(await page.evaluate(()=>pinSubmits),0,'already attempted PIN is not submitted again');
  bill=await readBill(page,{conf:'999999999'},target);assert.match(bill.reason,/identity/);assert.equal(await page.evaluate(()=>cashierClicks),2,'wrong confirmation never opens Billing');
  assert.deepEqual(errors,[]);console.log('Opera scan reader passed: actual extraction, property/date/count checks, pagination, zero results, filter/partial blocks, cancellation, report controls and no financial buttons.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
