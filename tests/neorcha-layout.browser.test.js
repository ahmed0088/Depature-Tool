'use strict';
const {readFileSync,existsSync}=require('node:fs'),{chromium}=require('playwright-core'),assert=require('node:assert/strict');
(async()=>{
 const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
 const browser=await chromium.launch({headless:true,executablePath,args:['--no-sandbox']});
 try{for(const [width,height] of [[1280,800],[900,620],[390,844],[320,640]]){
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,reducedMotion:'reduce'});
  const requests=[];await page.route('**/*',r=>{requests.push(r.request().url());return r.abort();});
  await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--card:#fffaf3;--bg:#f6ece3;--bg2:#efe8df;--text:#21262e;--text2:#444c58;--text3:#535d69;--border:#dbd3cb;--border2:#64748b}*{box-sizing:border-box}body{margin:0;font:14px system-ui;background:var(--bg);color:var(--text)}nav{height:50px;background:#8f2829;color:white;padding:16px 24px;font-weight:700}.main{margin:32px auto;width:min(100% - 24px, 900px)}.btn{font:inherit;padding:8px 11px;border:1px solid var(--border);border-radius:9px;background:var(--card);color:var(--text)}[hidden]{display:none!important}</style></head><body><nav class="sidenav">HotelOps</nav><main class="main"></main></body></html>`);
  await page.evaluate(()=>{window.HOTEL_ID='example';window.currentUser=null;window.currentProfile=null;window._meHotel=()=> 'Demo property';window.showToast=()=>{};});
  await page.addScriptTag({content:readFileSync('neorcha.js','utf8')});
  await page.evaluate(()=>{const t=Date.now()-172000;window.hoRuns={label:()=> 'Preview run · Demo property',closed:()=>window.closedCalled=true,minimized:()=>window.minCalled=true};const tag='previewonly';const lines=[['SYS','Starting a read-only preview for the selected dates.'],['NET','GitHub accepted the run.'],['GH','Runner ready · browser launched.'],['BOT','Neorcha opened successfully.'],['AUTH','Signed in.'],['SCAN','Loaded the arrival date filter.'],['PAGE','Results loaded · page 1.'],['CARD','Reading registration cards · 28 collected.'],['CARD','Reading registration cards · 39 collected.']];Object.assign(hoNeorcha._run.RUN,{tag,at:t,hotelId:'example',live:{tag,started:t,at:Date.now(),from:'2026-12-01',to:'2026-12-07',state:'run',step:'read',n:39,prog:51,note:'Reading registration cards for the selected dates.',run:'https://example.test/run',con:lines.map(([g,m],i)=>({g,m,t:t+i*20000}))}});hoNxRunOpen();});
  const card=page.locator('.nxr-card'),progress=page.locator('#nxr-main'),con=page.locator('.nxr-con'),pr=await progress.boundingBox(),co=await con.boundingBox(),ca=await card.boundingBox();
  assert(ca.x>=-1&&ca.x+ca.width<=width+1);assert(await card.evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  if(width>=900){assert(co.x>=pr.x+pr.width&&Math.abs(pr.y-co.y)<2);if(width===1280)assert(ca.width>ca.height*1.65&&await card.evaluate(e=>e.scrollHeight<=e.clientHeight+1));}
  else assert(co.y>=pr.y+pr.height&&Math.abs(pr.x-co.x)<2);
  if(process.env.PREVIEW&&[1280,390].includes(width))await page.screenshot({path:`/downloads/neorcha-${width===1280?'desktop':'phone'}-preview.png`,animations:'disabled'});
  if(width>600){await page.locator('#nxr-con-t').click();}assert.equal(await page.locator('#nxr-con-t').innerText(),'Show log');assert(!(await page.locator('#nxr-term').isVisible()));await page.locator('#nxr-con-t').click();assert(await page.locator('#nxr-term').isVisible());
  if(process.env.PREVIEW&&width===390){await page.locator('.nxr-con').scrollIntoViewIfNeeded();await page.screenshot({path:'/downloads/neorcha-phone-log-preview.png',animations:'disabled'});}
  await page.getByRole('button',{name:'Minimise'}).click();assert(await page.evaluate(()=>minCalled));await page.evaluate(()=>hoNxRunOpen());assert(await page.locator('#nxr-refresh').isVisible());await page.getByRole('button',{name:'Close',exact:true}).click();assert(await page.evaluate(()=>closedCalled));assert.deepEqual(requests,[]);await page.close();
 }console.log('Responsive Neorcha layout and controls passed at 1280, 900, 390 and 320 pixels, with no network requests.');}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
