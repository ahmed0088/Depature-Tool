'use strict';
// Synthetic Firebase and GitHub only. Does not sign in to Opera or change live data.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
(async()=>{const browser=await chromium.launch({executablePath:[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),headless:true,args:['--no-sandbox']});try{
 for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:950}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--card:#171e28;--bg:#0b1018;--text:#edf0f8;--text2:#b1bed0;--text3:#9aa9bb;--border:#354052;--accent:#b184ff;--green:#23c698}body{margin:0;padding:16px;background:var(--bg);color:var(--text);font:14px Arial}.btn{border:1px solid var(--border);background:var(--card);color:var(--text);padding:10px 16px;border-radius:12px;cursor:pointer}.gold{background:#9462e5;color:white}button:disabled{opacity:.5}</style><span id="hotelName">Synthetic Hotel</span><main id="panel-opera-scan"><div id="operaScanRoot"></div></main><div id="panel-departures"></div><div id="panel-opera"></div>'}));await page.goto('https://hotelops.mock.test/');
  await page.evaluate(()=>{
   window.HOTEL_ID='h1';window.currentProfile=null;window.events=[];window.requests=[];window.imports=[];window.auditLoads=[];window.store={};window.listeners={};window.writes=[];
   window.emit=(p,v)=>{store[p]=v;(listeners[p]||[]).forEach(fn=>fn({val:()=>v}));};
   window.firebase={database:()=>({ref:path=>({once:async()=>({val:()=>store[path]??null}),set:async v=>{writes.push({path,v});emit(path,v);},remove:async()=>emit(path,null),on:(event,fn)=>{(listeners[path]||=[]).push(fn);fn({val:()=>store[path]??null});},off:()=>{listeners[path]=[];},transaction:async fn=>{const v=fn(store[path]??null);if(v===undefined)return {committed:false};writes.push({path,v});emit(path,v);return {committed:true,snapshot:{val:()=>v}};}})})};
   const url='https://example.oraclecloud.com/operacloud/OperaCloud';
   window.hoOpera={ready:()=>true,prop:()=>HOTEL_ID==='h1'?'AB123':'CD456',operaUrl:()=>url,last:()=>null,receive:(s,h)=>{imports.push({s,h});return 'read and checked';}};
   window.showPanel=p=>events.push(p);window.closeMobMore=()=>{};localStorage.setItem('ho_gh_start_key_v1','synthetic-key');
   window.fetch=async(url,opts={})=>{requests.push({url,opts});await new Promise(r=>setTimeout(r,15));return {ok:true,status:opts.method==='POST'?204:200,json:async()=>({workflow_runs:[]})};};
   window.depRooms=[{roomStr:'0102',conf:'123456789',name:'Guest, Test',status:'due'}];
   window.InGaugeWorkspace={state:{binding:{property:'Synthetic Hotel'},selected:new Set(),busy:false},open:()=>events.push('audit'),upload:async(k,file)=>auditLoads.push({kind:k,name:file.name,text:await file.text()}),choosePeriod:period=>events.push(period)};
   window.dtcHandleFiles=files=>events.push({td:files.map(f=>f.name)});window.tdaLoadOperaFile=input=>events.push({tax:input.files[0].name});
  });
  await page.addStyleTag({content:read('opera-scan.css')});for(const f of ['opera-auto-core.js','opera-scan-core.js','opera-scan.js'])await page.addScriptTag({content:read(f)});
  assert.equal(await page.evaluate(()=>OperaScan.state.hotel),'','no database scan binding before sign-in');await page.evaluate(async()=>{currentProfile={role:'owner'};await OperaScan.bind();});
  await page.waitForFunction(()=>document.getElementById('oscProperty').value==='AB123');
  // Start is one cloud dispatch even if tapped twice. All details remain private DB state.
  await page.evaluate(()=>{OperaScan.start();OperaScan.start();});await page.waitForFunction(()=>requests.some(r=>r.opts.method==='POST'));
  let data=await page.evaluate(()=>({writes,requests,active:OperaScan.state.active}));const tag=data.active.tag;await page.evaluate(()=>OperaScan.stop());assert.equal(await page.evaluate(tag=>!!store['hotels/h1/operaScanCancel/'+tag],tag),true,'stop request stays private');
  assert.equal(data.requests.filter(x=>x.opts.method==='POST').length,1);const req=data.writes.find(w=>w.path.endsWith('/request')).v;assert.equal(req.target.property,'AB123');assert.equal(req.reports.length,4);assert(!('pin' in req));
  const dispatch=JSON.parse(data.requests.find(r=>r.opts.method==='POST').opts.body);assert.deepEqual(Object.keys(dispatch.inputs).sort(),['hotel','tag']);assert.equal(dispatch.inputs.tag,tag);assert.equal(await page.evaluate(()=>imports.length),0);
  await page.evaluate(tag=>emit('hotels/h1/operaCloudWant',{state:'waiting',tag:'other',at:Date.now(),expiresAt:Date.now()+300000}),tag);assert.equal(await page.locator('#oscCodeBox').isVisible(),false);
  await page.evaluate(tag=>emit('hotels/h1/operaCloudWant',{state:'waiting',tag,at:Date.now(),expiresAt:Date.now()+300000}),tag);assert.equal(await page.locator('#oscCodeBox').isVisible(),true);
  await page.locator('#oscCode').fill('123456');await page.locator('#oscCodeSend').click();assert.equal(await page.evaluate(()=>writes.filter(w=>w.path.endsWith('/operaCloudCode')).length),1);assert.equal(await page.locator('#oscCode').inputValue(),'');
  await page.evaluate(tag=>{
   const target=OperaScan.state.active.target,day='2026-11-29',row={room:'0102',name:'Guest, Test',conf:'123456789',arrival:day,departure:day,balance:10};
   hoOpera.ready=()=>false;window.finished={tag,hotel:'h1',target,state:'partial',at:Date.now(),finishedAt:Date.now(),note:'2 lists read; report controls need review.',screens:[{kind:'departures',state:'complete',snapshot:{kind:'departures',prop:target.property,date:day,businessDate:day,countKnown:true,total:1,filtered:false,rows:[row]}},{kind:'inhouse',state:'complete',snapshot:{kind:'inhouse',prop:target.property,date:day,businessDate:day,countKnown:true,total:1,filtered:false,rows:[{...row,departure:'2026-12-01'}]}},{kind:'arrivals',state:'partial',reason:'Only 1 of 2 rows was read.'}],reports:[{kind:'journal',state:'unavailable',reason:'The report format is not verified.'}]};emit('hotels/h1/operaScanRuns/'+tag+'/result',finished);
  },tag);
  assert.equal(await page.evaluate(()=>imports.length),0,'not imported before the board is ready');await page.evaluate(()=>hoOpera.ready=()=>true);await page.waitForFunction(()=>imports.length===2);await page.evaluate(async()=>{OperaScan.state.hotel='';await OperaScan.bind();});await page.waitForFunction(()=>OperaScan.state.result?.state==='partial');assert.equal(await page.evaluate(()=>imports.length),2,'reopening follows the saved scan without duplicate updates');assert.equal(await page.locator('#oscResults').isVisible(),true);assert.match(await page.locator('#oscCoverage').innerText(),/Only 1 of 2/);assert.match(await page.locator('#oscReports').innerText(),/format is not verified/);assert.match(await page.locator('#oscFindings').innerText(),/same confirmation/);
  await page.locator('#oscSearch').fill('123456789');assert.equal(await page.evaluate(()=>document.activeElement.id),'oscSearch');await page.locator('#oscUpdate').click();assert.equal(await page.evaluate(()=>imports.length),2,'saved scan is not reapplied');
  // Collected evidence goes through the original upload entry point and date selection.
  await page.evaluate(tag=>{const period={from:'2026-11-01',to:'2026-11-29'};finished={...finished,reports:['journal','reservations','changes','tax'].map(kind=>({kind,state:'collected',period,name:(kind==='tax'?'finjrnlbytax':kind)+'.'+(kind==='changes'?'pdf':'txt'),type:'text/plain',base64:btoa('synthetic report'),bytes:16}))};emit('hotels/h1/operaScanRuns/'+tag+'/result',finished);},tag);
  await page.locator('[data-osc-action=audit]').click();await page.waitForFunction(()=>auditLoads.length===3);assert.deepEqual(await page.evaluate(()=>auditLoads.map(x=>x.kind)),['journal','reservations','changes']);assert(await page.evaluate(()=>events.some(e=>e.from==='2026-11-01'&&e.to==='2026-11-29')));
  await page.locator('[data-osc-action=td]').click();assert(await page.evaluate(()=>events.some(e=>e.tax==='finjrnlbytax.txt')));
  await page.evaluate(()=>InGaugeWorkspace.state.binding={property:'Different Hotel'});await page.locator('[data-osc-action=audit]').click();assert.match(await page.locator('#oscError').innerText(),/Match it/);assert.equal(await page.evaluate(()=>auditLoads.length),3);
  // A stale result cannot overwrite a newer read; a refreshed app follows its saved active tag.
  await page.evaluate(tag=>{emit('hotels/h1/operaScanRuns/'+tag+'/result',{...finished,finishedAt:Date.now()-31*60000});},tag);assert.equal(await page.locator('#oscUpdate').isDisabled(),true);
  if(process.env.OPERA_SCAN_SHOTS){fs.mkdirSync(process.env.OPERA_SCAN_SHOTS,{recursive:true});await page.screenshot({path:process.env.OPERA_SCAN_SHOTS+'/results-'+width+'.png',fullPage:true});}
  // Hotel switching removes old listeners and never writes old codes to the new hotel.
  await page.evaluate(async()=>{HOTEL_ID='h2';await OperaScan.bind();});assert.equal(await page.evaluate(()=>listeners['hotels/h1/operaCloudWant'].length),0);assert.equal(await page.locator('#oscCode').inputValue(),'');assert.equal(await page.locator('#oscProperty').inputValue(),'CD456');
  await page.evaluate(()=>currentProfile={role:'readonly'});await assert.rejects(()=>page.evaluate(()=>OperaScan.start()),/role/);assert.equal(await page.evaluate(()=>requests.filter(x=>x.opts.method==='POST').length),1);
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,'no page overflow');
  if(process.env.OPERA_SCAN_SHOTS){fs.mkdirSync(process.env.OPERA_SCAN_SHOTS,{recursive:true});await page.screenshot({path:process.env.OPERA_SCAN_SHOTS+'/scan-'+width+'.png',fullPage:true});}
  await page.close();console.log(width+'px Opera scan UI passed: private single dispatch, linked complete lists, partial coverage, exact code challenge, audit/TD source handoff, wrong-hotel and stale guards, retained selections, phone layout and role restrictions.');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
