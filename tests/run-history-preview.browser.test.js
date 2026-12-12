'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const base=process.env.BASELINE;
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});try{
for(const [width,height] of [[320,640],[390,844],[740,360],[844,390],[1280,900]])for(const source of (base?[[base,'before'],['.','after']]:[['.','after']])){
 const [dir,state]=source,page=await browser.newPage({viewport:{width,height},isMobile:height<=390,hasTouch:height<=390,reducedMotion:'reduce'}),requests=[];page.on('request',r=>requests.push(r.url()));
 await page.route('**/*',r=>r.abort());
 await page.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width,initial-scale=1"><body><main class="main"><button id="opener">Cloud run history</button><section id="panel-pipeline"></section><section id="panel-neorcha"></section></main></body></html>');
 for(const f of ['styles.css','pro.css','themes.css','themes-pro.css','design-system.css'])await page.addStyleTag({content:fs.readFileSync(dir+'/'+f,'utf8')});
 await page.evaluate(()=>{window._ref={};window.listeners={};window.routes=[];window.writes=0;window.launches=0;window.allow=true;window.hoPanelAllowed=()=>window.allow;window.showPanel=(...a)=>routes.push(a);window.hoNxRunOpen=()=>launches++;window.fbListen=(k,fn)=>listeners[k]=fn;window.fbSet=window.fbUpdate=()=>writes++;});
 await page.evaluate(()=>Object.defineProperty(window,"localStorage",{value:{getItem:()=>null,setItem:()=>{}}}));
 await page.addScriptTag({content:fs.readFileSync(dir+'/run-dock.js','utf8')});
 await page.waitForFunction(()=>typeof listeners.cloudRuns==="function",null,{timeout:2300});
 await page.evaluate(()=>{const now=Date.now();listeners.cloudRuns({alpha:{kind:'enrol',state:'done',no:19,hotel:'Example City Hotel',started:now-7200000,at:now-6900000,tally:{enrolled:12,already:3,skipped:2,errors:0}},beta:{kind:'neorcha',state:'run',no:18,hotel:'Example Marina Hotel',started:now-8000000,at:now-7900000,note:'Waiting for a report'},gamma:{kind:'ingauge',state:'error',no:17,hotel:'Example Marina Hotel',mode:'snapshot',note:'Could not finish the report read',started:now-96000000,at:now-95600000}});document.querySelector('#opener').focus();hoRuns.list();});
 assert.equal(await page.locator('.hrl-run').count(),3);
 assert(await page.locator('.hrl-card').evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1));
 if(process.env.PREVIEW&&width!==320)await page.screenshot({path:`/downloads/hotelops-wide-history-${state}-${width}.png`});
 if(state==='after') {
   assert.equal(await page.locator('.hrl-section').count(),2);
   assert.match(await page.locator('.hrl-run.unconfirmed').innerText(),/Example Marina Hotel/);
   const first=page.locator('[data-hrl-tool]').first();await page.evaluate(()=>window.allow=false);await first.click();assert.deepEqual(await page.evaluate(()=>routes),[]);
   await page.evaluate(()=>window.allow=true);await first.click();assert.deepEqual(await page.evaluate(()=>routes),[['pipeline']]);
 }
 assert.deepEqual(await page.evaluate(()=>[writes,launches]),[0,0]);assert.deepEqual(requests,[]);await page.close();
}
 console.log('Run History preview checks on portrait phone, landscape phone and desktop: statuses and hotel labels preserved; permission rechecked; no launches, writes, or external requests.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
