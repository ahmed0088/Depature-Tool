'use strict';
// Large synthetic report, mocked database: verify background work never downloads the report file.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),args:['--no-sandbox']});try{
 for(const applied of [true,false]){
  const p=await browser.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<span id="hotelName">Synthetic Hotel</span><div id="panel-opera-scan" style="display:none"><div id="operaScanRoot"></div></div>'}));await p.goto('https://background.hotelops.test/');
  await p.evaluate(applied=>{
   window.HOTEL_ID='h1';window.currentProfile={role:'owner'};window.depRooms=[];window.reads=[];window.subscriptions=[];window.imports=[];window.listeners={};window.strings=0;
   const tag='oscsyntheticbackground',target={property:'AB123',name:'Synthetic Hotel',url:'https://example.oraclecloud.com/OperaCloud'},now=Date.now();window.tag=tag;
   const result={v:1,tag,hotel:'h1',target,at:now,state:'done',stage:'finished',note:'One list collected',finishedAt:now,updatedAt:now,scopes:['departures'],screens:[{kind:'departures',state:'complete',snapshot:{kind:'departures',date:'2026-11-29',businessDate:'2026-11-29',prop:'AB123',countKnown:true,total:1,filtered:false,rows:[{conf:'123456789',name:'Synthetic Guest',room:'0102',arrival:'2026-11-28',departure:'2026-11-29'}]}}],bills:[],reports:[{kind:'journal',state:'collected',bytes:750000,name:'synthetic.txt',base64:'A'.repeat(1000000)}]};
   Object.defineProperty(result,'toJSON',{value:()=>{strings++;return {};}});
   window.store={'hotels/h1/operaScanSettings':{...target,scopes:['departures'],reports:['journal'],sync:true,useSelectionV:1,useKinds:['departures']},'hotels/h1/operaScanActive':{tag,at:now,target},['hotels/h1/operaScanRuns/'+tag+'/result']:result};
   const get=path=>{if(Object.hasOwn(store,path))return store[path];const parts=path.split('/');for(let n=parts.length-1;n>0;n--){const prefix=parts.slice(0,n).join('/');if(Object.hasOwn(store,prefix))return parts.slice(n).reduce((v,k)=>v?.[k],store[prefix])??null;}return null;};
   window.emit=(path,v)=>{store[path]=v;(listeners[path]||[]).forEach(fn=>fn({val:()=>v}));};
   window.firebase={database:()=>({ref:path=>({once:async()=>{reads.push(path);return {val:()=>get(path)};},on:(_event,fn)=>{subscriptions.push(path);(listeners[path]||=[]).push(fn);fn({val:()=>get(path)});},off:()=>{listeners[path]=[];},set:async v=>{store[path]=v;}})})};
   window.hoOpera={ready:()=>true,prop:()=>target.property,operaUrl:()=>target.url,last:()=>null,receive:(s,h)=>{imports.push(h);return 'read and checked';}};
   window.showPanel=id=>{document.getElementById('panel-'+id).style.display='block';};localStorage.setItem('ho_gh_start_key_v1','synthetic-key');if(applied)localStorage.setItem('ho_opera_scan_applied_h1',tag);
   window.fetch=async()=>({ok:true,status:200,json:async()=>({workflow_runs:[]})});
  },applied);
  for(const file of ['opera-auto-core.js','opera-scan-core.js','opera-scan.js'])await p.addScriptTag({content:fs.readFileSync(file,'utf8')});
  await p.waitForFunction(()=>OperaScan.state.result?.state==='done');if(!applied)await p.waitForFunction(()=>imports.length===1);
  const background=await p.evaluate(()=>({reads,subscriptions,strings}));assert(!background.subscriptions.some(s=>s.endsWith('/result')),'no heavy parent subscription');assert(!background.reads.some(s=>s.endsWith('/result')||s.endsWith('/reports')),'no report file download during background updates');assert.equal(background.strings,0);
  await p.evaluate(()=>OperaScan.open());await p.waitForFunction(()=>OperaScan.state.evidenceLevel==='full');assert.equal(await p.evaluate(()=>reads.filter(s=>s.endsWith('/result')).length),1,'opening results fetches the full record once');
  await p.evaluate(()=>{const details=document.querySelector('.osc-records');details.open=true;window.originalRecords=document.getElementById('oscRecords');emit('hotels/h1/operaCloudWant',null);emit('hotels/h1/operaCloudWant',null);});
  assert(await p.evaluate(()=>originalRecords===document.getElementById('oscRecords')&&document.querySelector('.osc-records').open),'unchanged status keeps the open records and controls');assert.equal(await p.evaluate(()=>strings),0,'status paints never serialize the report blob');assert.deepEqual(errors,[]);await p.close();
 }
 console.log('Opera scan background checks passed: compact subscriptions, no report downloads on other pages, daily sync without report blobs, one full read on open and stable controls.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
