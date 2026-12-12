'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8');
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});try{
for(const width of [320,390,1280]){
 const page=await browser.newPage({viewport:{width,height:870},reducedMotion:'reduce'}),requests=[],errors=[];page.setDefaultTimeout(3200);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{requests.push(r.request().url());return r.abort();});
 await page.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width, initial-scale=1"><body><div id="appWrapper"><div class="layout"><nav class="sidenav"></nav><main class="main"><section class="panel active" id="panel-opera-scan"><div id="operaScanRoot"></div></section><section class="panel" id="panel-mail"><div id="olmRoot"></div></section><section class="panel" id="panel-roster-build"><div id="rbRoot" class="ro-wrap"></div></section></main></div></div></body></html>');
 for(const f of ['styles.css','pro.css','opera-scan.css','outlook-mail.css','themes.css','themes-pro.css','design-system.css'])await page.addStyleTag({content:read(f)});
 await page.evaluate(()=>{
  const at=Date.now()-300000,tag='mock-scan',target={name:'Example Hotel',property:'AB123',url:'https://example.oraclecloud.com/operacloud/OperaCloud'}, day='2026-12-12';
  const row={room:'0408',name:'Example guest',conf:'123456789',arrival:day,departure:'2026-12-13',balance:110};
  const result={tag,hotel:'example',target,state:'partial',at,finishedAt:at+10000,note:'Two lists read. Arrivals need a coverage check.',scopes:['departures','arrivals','inhouse'],screens:[
   {kind:'departures',state:'complete',snapshot:{kind:'departures',prop:'AB123',date:day,businessDate:day,countKnown:true,total:1,rows:[row]}},
   {kind:'inhouse',state:'complete',snapshot:{kind:'inhouse',prop:'AB123',date:day,businessDate:day,countKnown:true,total:1,rows:[row]}},
   {kind:'arrivals',state:'partial',reason:'Only 1 of 2 rows was read.'}],reports:[{kind:'journal',state:'unavailable',reason:'No verified journal file was saved.'}]};
  const msgs={a:{sender:'Example Front Desk',subject:'Handover notes for tomorrow',preview:'Fictional inbox review example.',convid:'mock-1',unread:true,at:at+1200},b:{sender:'Example Operations',subject:'Weekly checklist update',preview:'Synthetic report available.',convid:'mock-2',at:at+1000}};
  const records={'operaScanSettings':{...target,scopes:result.scopes,reports:[],sync:false,useSelectionV:1,useKinds:[]},operaScanActive:{tag,at,target},['operaScanRuns/'+tag+'/result']:result,'outlookMail/msgs':msgs,'outlookMail/last':{state:'done',finishedAt:at}};
  window.HOTEL_ID='example';window.currentProfile={active:true,role:'owner',name:'Example staff'};window.testWrites=[];window.jobCalls=[];
  const pick=path=>{const k=path.replace(/^(hotels|ownerPrivate)\/[^/]+\//,'');if(Object.hasOwn(records,k))return records[k];const a=k.split('/');const last=a.pop();return records[a.join('/')]?.[last]??null;};
  const ref=path=>({on:(e,cb)=>cb({val:()=>pick(path)}),off(){},once:async()=>({val:()=>pick(path)}),child:p=>ref(path+'/'+p),set:async()=>testWrites.push('set:'+path),update:async()=>testWrites.push('update:'+path)});
  window.firebase={database:()=>({ref}),auth:()=>({currentUser:null})};window.hoOpera={ready:()=>false,prop:()=>target.property,operaUrl:()=>target.url,last:()=>null};
  const mem=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)}});
  window.fetch=async(u,opts)=>{jobCalls.push(opts?.method||'GET');throw Error('No network in layout fixture');};
  window.HoCloudKey={get:()=>'mock-only'};window.myRoleDef=()=>({canEditShifts:true});
 });
 for(const f of ['utils.js','opera-auto-core.js','opera-scan-core.js','opera-scan.js','outlook-mail.js','roster.js','roster-build.js'])await page.addScriptTag({content:read(f)});
 await page.evaluate(()=>OperaScan.bind());await page.waitForFunction(()=>OperaScan.state.evidenceLevel==='full');
 const coverage=page.locator('#oscCoverage');assert.match(await coverage.innerText(),/Only 1 of 2 rows was read/);assert(await page.locator('#oscStop').isHidden());
 if(process.env.PREVIEW&&width!==320){await coverage.scrollIntoViewIfNeeded();await page.screenshot({path:`/downloads/hotelops-batch3-opera-${width}.png`});}
 await page.locator('#oscTab-lists').click();assert.match(await page.locator('#oscRecords section:visible').innerText(),/0408/);
 await page.evaluate(()=>showPanel('mail',{autoScan:false}));const mail=page.locator('#olmRoot');assert.match(await mail.innerText(),/Handover notes for tomorrow/);assert.match(await mail.locator('#olmNote').innerText(),/manual read on this page/);
 await mail.locator('#olmQ').fill('checklist');assert.match(await mail.locator('#olmList').innerText(),/Weekly checklist update/);assert(!/Handover notes/.test(await mail.locator('#olmList').innerText()));await mail.locator('#olmQ').fill('');
 if(process.env.PREVIEW&&width!==320){await mail.locator('#olmList').scrollIntoViewIfNeeded();await page.screenshot({path:`/downloads/hotelops-batch3-mail-${width}.png`});}
 await page.evaluate(()=>{roStaff={s1:{name:'Example Morgan',group:'Example Hotel',order:1},s2:{name:'Example Alexandria',group:'Example Hotel',order:2}};rbWeek='2026-12-14';rbReqs[rbWeek]={r1:{key:'s1',type:'off',from:'2026-12-14',to:'2026-12-14',note:'Example request'}};showPanel('roster-build');document.querySelector('main').scrollTop=0;});
 const roster=page.locator('#rbRoot');assert.match(await roster.innerText(),/Example Morgan/);assert.equal(await roster.locator('.rb-stepper button').count(),4);
 await roster.locator('.rb-stepper button').filter({hasText:'Requests'}).click();assert.match(await roster.innerText(),/Example Morgan/);
 if(process.env.PREVIEW&&width!==320)await page.screenshot({path:`/downloads/hotelops-batch3-roster-${width}.png`});
 // generated week: run the real solver on the synthetic team and render the Build stage
 await page.evaluate(()=>{const I=rbInput(1),res=rbSolve(I);rbDrafts[rbWeek]={cells:res.cells,at:Date.now(),by:'fixture',sig:rbRulesSig(),ver:''};rbTab='build';rbTabWeek=rbWeek;rbRender();});
 const out=page.locator('#rbOut');assert.match(await out.innerText(),/Example Morgan/);
 const filled=await page.evaluate(()=>Object.values(rbDrafts[rbWeek].cells).map(d=>Object.keys(d).length));
 assert(filled.length===2&&filled.every(n=>n===7),'solver fills a 7-day cell for each of the two synthetic staff: '+JSON.stringify(filled));
 await out.locator('#rbTable').scrollIntoViewIfNeeded();
 if(process.env.PREVIEW&&width!==320)await page.screenshot({path:`/downloads/hotelops-batch4-roster-build-${width}.png`});
 const clipped=await page.evaluate(()=>{const bad=[];document.querySelectorAll('#rbOut button,#rbOut input,#rbOut select,#rbOut .ro-cell').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&r.right>innerWidth+1)bad.push((e.textContent||e.className).trim().slice(0,30)+'@'+Math.round(r.right));});return bad;});
 assert.deepEqual(clipped,[],'no clipped grid controls at '+width+': '+clipped.join(','));
 assert(await roster.evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1));
 assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);assert.deepEqual(await page.evaluate(()=>testWrites),[]);assert(!await page.evaluate(()=>jobCalls.some(x=>x!=='GET')));await page.close();
}
console.log('Actual Opera Scan, Outlook and Roster Builder modules rendered with synthetic populated state on phone and desktop. No network or writes.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
