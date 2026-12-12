'use strict';
// Shift First: the optional queue-first Home. Same real Home data as the tile
// grid, same role-gated routes; the default look must be untouched.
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

  // Default look: Shift First is off, the fold cannot collapse, boards show.
  assert(await page.locator('#shiftFirstHome').isHidden());
  assert(await page.locator('#sfHeroBtn').isHidden());
  assert.equal(await page.locator('#homeBoardsFold > summary').evaluate(e=>e.tabIndex),-1);
  await page.locator('#homeBoardsFold > summary').click({force:true}).catch(()=>{});
  assert.equal(await page.locator('#homeBoardsFold').evaluate(e=>e.open),true,'default theme: boards must stay open');
  assert(await page.locator('#homeTiles').isVisible());

  // Pick Shift First from the Appearance menu on desktop, directly elsewhere.
  if(width===1280){await page.locator('#hoThemeBtn').click();const option=page.getByRole('menuitemradio',{name:'Shift First'});await option.scrollIntoViewIfNeeded();await option.click();}
  else await page.evaluate(()=>setTheme('shift-first'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('ho_theme_v1')),'shift-first');
  assert.equal(await page.locator('html').getAttribute('data-skin'),'shift-first');

  // The queue leads with exactly the boards that need attention, real counts.
  assert(await page.locator('#shiftFirstHome').isVisible());
  const rows=await page.locator('#sfQueueList .sf-row').allTextContents();
  assert.equal(rows.length,6,'six boards need attention: '+JSON.stringify(rows));
  assert.match(rows[0],/Departures/);assert.match(rows[0],/1 late/);
  assert.match(rows[1],/Arrivals/);assert.match(rows[1],/1 without nationality/);
  assert(rows.some(r=>/Shift Tasks/.test(r)),'shift tasks row present');
  assert(rows.some(r=>/DTCM Recon/.test(r)),'dtcm row present');
  assert.equal(await page.locator('#sfQueueCount').innerText(),'6 open');
  // Every number in the queue comes from the same data as the tiles below.
  assert.deepEqual(await page.locator('#homeTiles .home-tile').allTextContents(),plainTiles);
  // Metrics mirror three real boards.
  const metrics=await page.locator('.sf-metric').allTextContents();
  assert.equal(metrics.length,3);
  assert(metrics[0].includes('2')&&/Arrivals/.test(metrics[0]),'arrivals metric: '+metrics[0]);
  assert(metrics[1].includes('3')&&/Departures/.test(metrics[1]),'departures metric: '+metrics[1]);
  assert(/3\/5/.test(metrics[2])&&/Shift Tasks/.test(metrics[2]),'shift tasks metric: '+metrics[2]);

  // One obvious action: Review shift queue focuses the queue.
  const hero=page.locator('#sfHeroBtn');assert(await hero.isVisible());
  await hero.click();assert.equal(await page.evaluate(()=>document.activeElement.id),'sfQueueTitle');
  // A queue row opens its board, same as its tile.
  await page.locator('#sfQueueList .sf-row').first().click();
  assert(await page.locator('#panel-departures').evaluate(e=>e.classList.contains('active')));
  await page.evaluate(()=>showPanel('home'));

  // Boards fold away under Shift First and come back.
  assert.equal(await page.locator('#homeBoardsFold > summary').evaluate(e=>e.tabIndex),0);
  await page.locator('#homeBoardsFold > summary').click();assert(await page.locator('#homeTiles').isHidden());
  await page.locator('#homeBoardsFold > summary').click();assert(await page.locator('#homeTiles').isVisible());

  // Nothing on the home panel overflows or clips.
  const positioned=await page.locator('#panel-home').evaluate(panel=>[...panel.querySelectorAll('.sf-row,.sf-metric,.sf-queue,.home-tile,.home-welcome .btn')].filter(e=>e.getClientRects().length).map(e=>[e.className,e.getBoundingClientRect().left,e.getBoundingClientRect().right,e.scrollWidth-e.clientWidth]));
  for(const [name,left,right,overflow] of positioned){assert(left>=-1&&right<=width+1,`${name} outside ${width}px: ${left} to ${right}`);assert(overflow<=2,`${name} clips ${overflow}px at ${width}px`);}

  // Dark mode: Shift First follows the dark cards, not the light overrides.
  await page.evaluate(()=>hoSetDark(true));
  const tileBg=await page.locator('#homeTiles .home-tile').first().evaluate(e=>getComputedStyle(e).backgroundColor);
  const metricBg=await page.locator('.sf-metric').first().evaluate(e=>getComputedStyle(e).backgroundColor);
  assert.equal(metricBg,tileBg,'dark: metric cards match board cards');
  await page.evaluate(()=>hoSetDark(false));

  // A read-only login sees the same queue; nothing needs extra rights.
  await page.evaluate(()=>{currentProfile={role:'readonly',active:true,name:'Demo'};applyRole('readonly');});
  assert.equal(await page.locator('#sfQueueList .sf-row').count(),6);
  await page.evaluate(()=>{currentProfile={role:'owner',active:true,name:'Demo'};applyRole('owner');});

  // Clearing the mock data gives the calm empty state, no invented figures.
  await page.evaluate(()=>{depRooms=[];arrGuests=[];purposeGuests=[];dtcRecon=null;SHIFTS={};clState.done=new Set(['example-1','example-2','example-3','example-4']);homeRender();});
  assert.equal(await page.locator('#sfQueueList .sf-row').count(),0);
  assert.match(await page.locator('.sf-clear').innerText(),/Nothing needs attention/);
  assert(await page.locator('#sfHeroBtn').isHidden());
  assert.equal(await page.locator('#sfQueueCount').isHidden(),true);
  const empty=await page.locator('.sf-metric b').allTextContents();
  assert.deepEqual(empty,['—','—','—'],'metrics fall back to a dash: '+JSON.stringify(empty));

  if(process.env.SF_PREVIEW)await page.evaluate(mock),await page.evaluate(()=>{applyRole('owner');homeRender();}),await page.screenshot({path:`/downloads/hotelops-shift-first-${width}.png`,fullPage:width<700,animations:'disabled'});

  // Back to the default look: everything returns, nothing stays behind.
  await page.evaluate(()=>setTheme('opera'));
  assert(await page.locator('#shiftFirstHome').isHidden());
  assert(await page.locator('#homeTiles').isVisible());
  assert.equal(await page.locator('html').getAttribute('data-skin'),null);
  assert.deepEqual(errors,[],'page errors');assert.deepEqual(network,[],'network requests');
  await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
