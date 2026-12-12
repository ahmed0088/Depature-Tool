'use strict';
// Glass Desk: the optional frosted-glass Home. Same real Home data as the
// tile grid; the ring, stats and KPIs show only what is actually loaded.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8');
const shell=read('index.html');
const sheets=[...shell.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/?\s*>/g)].map(m=>m[1]);
const mock=()=>{
 let app=document.getElementById('appWrapper');app.style.display='flex';
 document.getElementById('hotelName').textContent='Demo Hotel';
 document.getElementById('topbarDate').textContent='SATURDAY 12 DECEMBER 2026';
 document.getElementById('topbarTime').textContent='12:10'; document.getElementById('appVersionPill').textContent='Preview';
 document.getElementById('fbLabel').textContent='Demo';document.getElementById('mobFbLabel').textContent='Demo';
 document.getElementById('mobVersionLabel').textContent='Preview';
 window.hoPref=k=>k==='greetName'?true:k==='tileOrder'?['departures','arrivals','shifts','purpose','checklist']:k==='hiddenTiles'?['package-audit']:null;
 window.depRooms=[{status:'out'},{status:'out'},{status:'due'},{status:'late'},{status:'due'}];window.depCounts=()=>({due:2,late:1});
 window.arrGuests=[{email:'sample@example.test',nat:'Example'},{email:''},{nat:'Example'}];
 window.purposeGuests=[{email:'sample@example.test',originOfTravel:'Example'},{email:'',originOfTravel:'Example'}];
 window.dtcRecon={actions:[{},{},{}],gap:{monthEnd:{equal:false}}}; window.dtcOpenCount=()=>2;
 window.CL_STEPS=[{id:'example-1'},{id:'example-2'},{id:'example-3'},{id:'example-4'}]; window.clState={done:new Set(['example-1','example-2','example-3']),skipped:new Set()};
 window.hoShiftNow=()=>({key:'afternoon'});window.SHIFTS={afternoon:{label:'Afternoon shift',done:[1,2,3],tasks:[1,2,3,4,5]}};
 window.gpLog={};
};
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{for(const [width,height] of [[320,640],[390,844],[1280,900]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,reducedMotion:'reduce',serviceWorkers:'block'}),network=[],errors=[];
  page.setDefaultTimeout(4000);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{network.push(r.request().url());return r.abort();});
  await page.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width, initial-scale=1"><body></body></html>');
  await page.evaluate(source=>{
   const d=new DOMParser().parseFromString(source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),'text/html');
   const root=document.createElement('div');root.id='appWrapper';
   ['.topbar','.layout','#mobNav','#mobMoreOverlay','#mobMoreDrawer','#gsModal','#kbModal'].forEach(sel=>root.append(d.querySelector(sel)));
   root.querySelectorAll('[src],[srcset],iframe').forEach(e=>e.remove());
   document.body.append(root);
  },shell);
  for(const f of sheets)await page.addStyleTag({content:read(f)});
  await page.evaluate(()=>{window.HOTEL_ID='demo-fixture';window.clCloseLightbox=()=>{};const m=new Map([['ibis_settings',JSON.stringify({hotelName:'Demo Hotel'})]]);Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}});});
  await page.evaluate(mock);
  for(const f of ['utils.js','home.js','brand.js','global-search.js'])await page.addScriptTag({content:read(f)});
  await page.addScriptTag({content:read('auth.js').split('// ── Init')[0]+'\ncurrentProfile={role:"owner",active:true,name:"Demo"};'});
  const auth=read('auth.js');await page.addScriptTag({content:auth.slice(auth.indexOf('function applyRole(role)'),auth.indexOf('// ── Show / hide login'))});
  await page.addScriptTag({content:read('nav-finder.js')});
  await page.evaluate(()=>{hoBrand();hoNavFinder.refresh();applyRole('owner');homeRender();document.documentElement.dataset.theme='opera';});
  const plainTiles=await page.locator('#homeTiles .home-tile').allTextContents();
  assert(plainTiles.length>5,'fixture tiles render');
  assert(await page.locator('#glassDeskHome').isHidden(),'default: glass hidden');

  if(width===1280){await page.locator('#hoThemeBtn').click();const option=page.getByRole('menuitemradio',{name:'Glass Desk'});await option.scrollIntoViewIfNeeded();await option.click();}
  else await page.evaluate(()=>setTheme('glass-desk'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('ho_theme_v1')),'glass-desk');
  assert.equal(await page.locator('html').getAttribute('data-skin'),'glass-desk');
  assert(await page.locator('#glassDeskHome').isVisible());

  // Hero: real shift label, honest summary, real ring and stats.
  assert.match(await page.locator('#gdKick').innerText(),/· AFTERNOON SHIFT/);
  assert.match(await page.locator('#gdHeroTitle').innerText(),/6 boards need attention/);
  assert.match(await page.locator('#gdHeroSub').innerText(),/Departures, Arrivals, Shift Tasks/);
  assert(await page.locator('#gdRing').isVisible());
  assert.equal(await page.locator('#gdRingPct').innerText(),'40%');
  assert.match(await page.locator('#gdRing').evaluate(e=>e.style.background),/conic-gradient/);
  assert.match(await page.locator('#gdStat1').innerText(),/2\/5\s*checked out/);
  assert.match(await page.locator('#gdStat2').innerText(),/1\s*late check-outs/);
  assert.match(await page.locator('#gdStat3').innerText(),/1\s*arrivals missing nationality/);
  // Week strip: seven days, today marked.
  assert.equal(await page.locator('#gdWeek .gd-day').count(),7);
  assert.equal(await page.locator('#gdWeek [aria-current]').count(),1);
  // KPI cards mirror the boards exactly.
  const kpis=await page.locator('.gd-kpi').allTextContents();
  assert.equal(kpis.length,4,'four KPI cards: '+JSON.stringify(kpis));
  assert(kpis[0].includes('2')&&/Arrivals/.test(kpis[0]));
  assert(kpis[1].includes('3')&&/Departures/.test(kpis[1]));
  assert(/3\/5/.test(kpis[2])&&/Shift Tasks/.test(kpis[2]));
  assert(/75%/.test(kpis[3])&&/Night Checklist/.test(kpis[3]));
  // A KPI opens its board; tiles below are unchanged.
  assert.deepEqual(await page.locator('#homeTiles .home-tile').allTextContents(),plainTiles);
  await page.locator('.gd-kpi').first().click();
  assert(await page.locator('#panel-arrivals').evaluate(e=>e.classList.contains('active')));
  await page.evaluate(()=>showPanel('home'));

  const positioned=await page.locator('#panel-home').evaluate(panel=>[...panel.querySelectorAll('.gd-coral,.gd-cal,.gd-kpi,.gd-ring,.gd-hstat,.home-tile,.home-welcome .btn')].filter(e=>e.getClientRects().length).map(e=>[e.className,e.getBoundingClientRect().left,e.getBoundingClientRect().right,e.scrollWidth-e.clientWidth]));
  for(const [name,left,right,overflow] of positioned){assert(left>=-1&&right<=width+1,`${name} outside ${width}px: ${left} to ${right}`);assert(overflow<=2,`${name} clips ${overflow}px at ${width}px`);}

  await page.evaluate(()=>hoSetDark(true));assert.equal(await page.locator('html').getAttribute('data-dark'),'1');
  assert(await page.locator('.gd-coral').isVisible(),'hero still visible in dark mode');
  await page.evaluate(()=>hoSetDark(false));

  await page.evaluate(()=>{currentProfile={role:'readonly',active:true,name:'Demo'};applyRole('readonly');});
  assert.equal(await page.locator('.gd-kpi').count(),4,'readonly sees the same KPIs');
  await page.evaluate(()=>{currentProfile={role:'owner',active:true,name:'Demo'};applyRole('owner');});

  // No data loaded: ring and stats hide, the summary stays honest.
  await page.evaluate(()=>{depRooms=[];arrGuests=[];purposeGuests=[];dtcRecon=null;SHIFTS={};clState.done=new Set(['example-1','example-2','example-3','example-4']);homeRender();});
  assert(await page.locator('#gdRing').isHidden(),'no departures, no ring');
  assert(await page.locator('#gdStat1').isHidden(),'no stats without data');
  assert.match(await page.locator('#gdHeroTitle').innerText(),/Nothing needs attention/);
  assert.deepEqual(await page.locator('.gd-kpi b').allTextContents(),['—','—','100%'],'KPI cards fall back to a dash');

  if(process.env.GD_PREVIEW){
   await page.evaluate(mock);await page.evaluate(()=>{applyRole('owner');homeRender();});
   await page.locator('main.main').evaluate(e=>e.scrollTop=0);await page.evaluate(()=>window.scrollTo(0,0));
   await page.screenshot({path:`/downloads/hotelops-glass-desk-${width}.png`,animations:'disabled'});
   if(width===390){await page.locator('main.main').evaluate(e=>e.scrollTop=e.scrollHeight*0.45);await page.screenshot({path:'/downloads/hotelops-glass-desk-390-mid.png',animations:'disabled'});}
  }

  await page.evaluate(()=>setTheme('opera'));
  assert(await page.locator('#glassDeskHome').isHidden());
  assert.deepEqual(errors,[],'page errors');assert.deepEqual(network,[],'network requests');
  await page.close();
 }
 console.log('glass-desk OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
