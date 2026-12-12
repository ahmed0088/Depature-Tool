'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8');
const shell=read('index.html');
const nav=shell.slice(shell.indexOf('function mobNavSwitch('),shell.indexOf('// Sync sidebar badges'));
const esc=shell.slice(shell.indexOf("    if (e.key === 'Escape') {\n      const more"),shell.indexOf('      // Cancel selection mode first',shell.indexOf("    if (e.key === 'Escape') {\n      const more")));
const kb=shell.slice(shell.indexOf('// ── Keyboard shortcuts ──'),shell.indexOf('</script>',shell.indexOf('// ── Keyboard shortcuts ──')));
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
 try{for(const [width,height] of [[320,640],[390,844],[740,360],[844,390],[768,780],[1280,900]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:height<=390,hasTouch:height<=390,reducedMotion:'reduce',serviceWorkers:'block'}),network=[],errors=[];
  page.setDefaultTimeout(2500);page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>{network.push(r.request().url());return r.abort();});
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
  assert(esc,'expected handler fragment');await page.addScriptTag({content:nav+'\ndocument.addEventListener("keydown",e=>{'+esc+'}});'});
  await page.addScriptTag({content:read('auth.js').split('// ── Init')[0]+'\ncurrentProfile={role:"owner",active:true,name:"Demo"};'});
  // applyRole is pulled separately so no account initialization executes.
  const auth=read('auth.js');await page.addScriptTag({content:auth.slice(auth.indexOf('function applyRole(role)'),auth.indexOf('// ── Show / hide login'))});
  await page.addScriptTag({content:read('nav-finder.js')});
  await page.addScriptTag({content:kb});
  await page.evaluate(()=>{hoBrand();hoNavFinder.refresh();applyRole('owner');homeRender();document.documentElement.dataset.theme='opera';});
  assert.match(await page.locator('#homeTiles .home-tile').first().innerText(),/Departures/);
  assert.equal(await page.locator('#homeTiles .home-tile').getByText('Package Audit').count(),0);
  // Opt-in Violet Desk uses the same Home data and role-gated page routes.
  assert.equal(await page.locator('#violetDeskSide').isVisible(),false);
  const plainTiles=await page.locator('#homeTiles .home-tile').allTextContents();
  const prevNav=await page.locator('.sidenav .nav-item[data-panel]').count();
  if(width===390){await page.locator('#mobMoreBtn').click();await page.locator('#mobThemeBtn').click();}
  else if(width===1280)await page.locator('#hoThemeBtn').click();
  if(width===390||width===1280){
   const option=page.getByRole('menuitemradio',{name:'Violet Desk'}); await option.scrollIntoViewIfNeeded(); await option.click();
   if(width===390)await page.locator('#mobMoreClose').click();
  }else await page.evaluate(()=>setTheme('violet-desk'));
  assert.equal(await page.evaluate(()=>localStorage.getItem('ho_theme_v1')),'violet-desk');
  assert.equal(await page.locator('html').getAttribute('data-skin'),'violet-desk');
  assert.deepEqual(await page.locator('#homeTiles .home-tile').allTextContents(),plainTiles);
  assert.equal(await page.locator('.sidenav .nav-item[data-panel]').count(),prevNav);
  assert(await page.locator('#violetDeskSide').isVisible());
  await page.evaluate(()=>paintVioletDesk(new Date('2026-12-11T21:00:00Z')));
  assert.equal(await page.locator('#vdWeek [aria-current] strong').innerText(),'12');
  assert.equal(await page.locator('#vdWeek .vd-day').count(),7);
  const positioned=await page.locator('#panel-home').evaluate(panel=>[...panel.querySelectorAll('.home-tile,.home-welcome .btn,.vd-card,.vd-day,.vd-links button')].filter(e=>e.getClientRects().length).map(e=>[e.className,e.getBoundingClientRect().left,e.getBoundingClientRect().right,e.scrollWidth-e.clientWidth]));
  for(const [name,left,right,overflow] of positioned){assert(left>=-1&&right<=width+1,`${name} outside ${width}px: ${left} to ${right}`);assert(overflow<=2,`${name} clips ${overflow}px at ${width}px`);}
  if(process.env.VIOLET_PREVIEW&&[390,1280].includes(width))await page.screenshot({path:`/downloads/hotelops-violet-desk-${width}.png`,animations:'disabled'});
  assert(await page.locator('.home-help-icon').isVisible());
  if(width<=768){
   const clearance=await page.locator('main.main').evaluate(e=>{
    e.scrollTop=e.scrollHeight;
    const bottom=e.querySelector('.home-foot').getBoundingClientRect().bottom;
    return { remaining:e.scrollHeight-e.scrollTop-e.clientHeight, clearance:document.querySelector('#mobNav').getBoundingClientRect().top-bottom };
   });
   assert(clearance.remaining<=1,`did not hit end at ${width}px`);
   assert(clearance.clearance>=8,`last Home text under the bottom nav at ${width}px: ${clearance.clearance}`);
   if(process.env.VIOLET_PREVIEW&&width===390)await page.screenshot({path:'/downloads/hotelops-violet-desk-phone-end.png',animations:'disabled'});
   await page.locator('main.main').evaluate(e=>e.scrollTop=0);
  }
  await page.mouse.move(width-1,height-1);
  await page.evaluate(()=>hoSetDark(true));assert.equal(await page.locator('html').getAttribute('data-dark'),'1');
  assert.equal(await page.locator('.vd-card').first().evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(22, 27, 34)');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector(".home-welcome .btn")).backgroundColor==="rgb(234, 250, 151)");
  if(width>=900)await page.waitForFunction(()=>getComputedStyle(document.querySelector("#nav-home")).backgroundColor==="rgb(237, 231, 255)");
  if(width>=900){
   for(const dark of [true,false]){
    await page.evaluate(d=>hoSetDark(d),dark);
    const label=await page.locator('#nav-immig .nav-label').evaluate(el=>{
     const r=document.createRange();r.setStart(el.firstChild,0);r.setEnd(el.firstChild,'Immigration'.length);
     const box=el.getBoundingClientRect();return [...r.getClientRects()].map(w=>[w.left>=box.left-1,w.right<=box.right+1]);
    });
    assert.deepEqual(label,[[true,true]],'Immigration should remain whole and visible');
    const room=await page.locator('#nvfQ').evaluate(el=>{
     const p=getComputedStyle(el,'::placeholder'),c=document.createElement('canvas').getContext('2d');c.font=`${p.fontWeight} ${p.fontSize} ${p.fontFamily}`;return el.clientWidth-c.measureText(el.placeholder).width;
    });
    assert(room>=3,`Find a page placeholder too tight: ${room}px`);
   }
   await page.evaluate(()=>hoSetDark(true));
  }
  if(process.env.VIOLET_PREVIEW&&width===1280)await page.screenshot({path:'/downloads/hotelops-violet-desk-dark-1280.png',animations:'disabled'});
  await page.evaluate(()=>hoSetDark(false));
  await page.evaluate(()=>{currentProfile={role:'readonly',active:true,name:'Demo'};applyRole('readonly');});
  const actual=await page.locator('.vd-links button').evaluateAll(buttons=>buttons.every(b=>b.hidden===!hoPanelAllowed(b.dataset.relatedPanel)));assert(actual);
  await page.evaluate(()=>{currentProfile={role:'owner',active:true,name:'Demo'};applyRole('owner');});
  await page.locator('.vd-links [data-related-panel="checklist"]').click();assert(await page.locator('#panel-checklist').evaluate(e=>e.classList.contains('active')));
  await page.evaluate(()=>{showPanel('home');setTheme('opera');});
  assert(await page.locator('#violetDeskSide').isHidden());assert.equal(await page.locator('html').getAttribute('data-skin'),null);
  const audit=await page.evaluate(()=>{
   const panels=[...document.querySelectorAll('main.main > .panel')], counts={panels:panels.length,markup:0,mountOnly:0,outerFit:[],clippedActions:[],wideTables:[]};
   for(const p of panels){
    panels.forEach(e=>e.classList.toggle('active',e===p));
    if(!p.querySelector('h1,h2,h3'))counts.mountOnly++;else counts.markup++;
    const a=p.querySelector('.page-hd-actions'); const id=p.id.slice(6);
    if(p.getBoundingClientRect().right>innerWidth+1)counts.outerFit.push(id);
    if(a?.clientWidth&&a.scrollWidth>a.clientWidth+3)counts.clippedActions.push(id);
    if([...p.querySelectorAll('table')].some(t=>t.getBoundingClientRect().right>innerWidth))counts.wideTables.push(id);
   }
   panels.forEach(e=>e.classList.toggle('active',e.id==='panel-home'));
   return counts;
  });
  assert(audit.panels>=33);assert.deepEqual(audit.outerFit,[]);console.log(width, JSON.stringify(audit));
  if(process.env.PREVIEW&&[390,740,844,1280].includes(width))await page.screenshot({path:`/downloads/hotelops-wide-home-${width}.png`});
  if(width<769){
   const more=page.locator('#mobMoreBtn'),drawer=page.locator('#mobMoreDrawer'),q=page.locator('#mobMoreSearch'),close=page.locator('#mobMoreClose');
   await more.click();assert.equal(await more.getAttribute('aria-expanded'),'true');assert(await close.evaluate(e=>document.activeElement===e));
   assert((await close.boundingBox()).height>=44);
   if(process.env.PREVIEW&&width===390)await page.screenshot({path:'/downloads/hotelops-wide-more-390.png'});
   await drawer.evaluate(e=>e.scrollTop=e.scrollHeight);
   assert((await close.boundingBox()).y>=0);
   await q.fill('findnothingever');assert(await page.locator('#mobMoreEmpty').isVisible());
   await q.fill('tourism dirham');assert(await drawer.locator('[data-panel="td-audit"]').isVisible());assert(await page.locator('#mobMoreEmpty').isHidden());
   await page.keyboard.press('Escape');assert(await drawer.isHidden());assert(await more.evaluate(e=>document.activeElement===e));
   await page.evaluate(()=>{currentProfile={role:'readonly',active:true,name:'Demo'};applyRole('readonly');});
   await more.click();await q.fill('guest memory');assert(await drawer.locator('[data-panel="guestmem"]').isHidden());
   assert(await drawer.locator('#mobAdminBtn').isHidden());
   await q.fill('opera scan');assert(await drawer.locator('[data-panel="opera-scan"]').isHidden());
   await close.click();assert(await drawer.isHidden());
   await page.evaluate(()=>{currentProfile={role:'owner',active:true,name:'Demo'};applyRole('owner');});
   // Open only markup-only navigation in the isolated fixture, not any work action.
   await more.click();await q.fill('rented');await drawer.locator('[data-panel="rent"]').click();assert(await page.locator('#panel-rent').evaluate(e=>e.classList.contains('active')));assert(await drawer.isHidden());
   await page.evaluate(()=>showPanel('td-audit'));
   const ctrls=await page.locator('#panel-td-audit .page-hd-actions').evaluate(e=>[...e.children].filter(c=>c.getClientRects().length).map(c=>[c.offsetHeight,c.getBoundingClientRect().right]));
   assert(ctrls.every(([h,r])=>h>=44&&r<=width));
   if(process.env.PREVIEW&&width===390)await page.screenshot({path:'/downloads/hotelops-wide-td-390.png'});
  }
  await page.keyboard.press('Control+k');
  assert(await page.locator('#gsModal').isVisible());
  const search=page.locator('#gsInput');
  await search.fill('extensions');
  assert.match(await page.locator('#gsResults .gs-result').first().innerText(),/Extensions/);
  if(process.env.PREVIEW&&[390,740,844,1280].includes(width))await page.screenshot({path:`/downloads/hotelops-wide-search-${width}.png`});
  await search.press('Enter');assert(await page.locator('#panel-xref').evaluate(e=>e.classList.contains('active')));
  await page.keyboard.press('?');assert(await page.locator('#kbModal').isVisible());
  await page.keyboard.press('3');assert(await page.locator('#panel-xref').evaluate(e=>e.classList.contains('active')),'open shortcuts should not navigate behind dialog');
  if(process.env.PREVIEW&&[390,740,844,1280].includes(width))await page.screenshot({path:`/downloads/hotelops-wide-shortcuts-${width}.png`});
  await page.locator('#kbModal .kb-primary button').click();assert(await search.isVisible());
  await search.fill('dtcm');assert(await page.locator('#gsResults .gs-result').count());
  await page.evaluate(()=>{currentProfile={role:'readonly',active:true,name:'Demo'};applyRole('readonly');dtcRecon.actions=[{room:'418',action:'Synthetic private reconciliation',why:'demo marker'}];});
  await search.press('Enter');assert(!await page.locator('#panel-dtcm').evaluate(e=>e.classList.contains('active')));
  await search.fill('demo marker');assert.equal(await page.locator('#gsResults .gs-result').count(),0);
  // The chat prototype never reads report fields or sends a message.
  await page.evaluate(()=>{currentProfile={role:'owner',active:true,name:'Demo'};applyRole('owner');showPanel('td-audit');});
  await page.addScriptTag({content:read('brain.js')});
  await page.evaluate(()=>{brBuild();document.getElementById('brSheet').classList.add('open');_brSetFull(true);brOpenFixPreview();});
  await page.locator('#brPreviewStep').selectOption('review');await page.locator('#brPreviewIssue').selectOption('error');
  await page.getByRole('button',{name:'Preview report'}).click();
  assert.equal(await page.locator('#brFixPreview').innerText(),'Page: TD 30-Day Audit\nStep: Reviewing results\nIssue: The app showed an error');
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.mockClipboard=text;}}}));
  await page.getByRole('button',{name:'Copy preview'}).click();assert.equal(await page.evaluate(()=>mockClipboard),await page.locator('#brFixPreview').innerText());
  assert.match(await page.locator('#brPreviewCopyStatus').innerText(),/Copied, not sent/);
  // page-aware ranking: the verified current page's own answers lead, nothing extra leaves the device
  const pick=await page.evaluate(()=>{
   const qs=['tourism dirham audit','dtcm recon month','roster shifts week','departure balance today','extensions booking'];
   for(const q of qs){const qt=brTokens(q);const sc=brKnowledge().map(k=>({go:k.go,s:_brScore(qt,k.text,k.title)})).filter(x=>x.s>0&&x.go&&Object.hasOwn(BR_FIX_CONTEXT,x.go)).sort((a,b)=>b.s-a.s);
    if(sc.length>1&&sc[0].go!==sc[1].go&&sc[1].s*2+4>sc[0].s)return {q,go:sc[1].go,leader:sc[0].go};}
   return null;});
  assert(pick,'fixture needs a question where page context changes the leading answer');
  await page.evaluate(g=>{try{showPanel(g)}catch(_){}},pick.go);await page.evaluate(q=>brAsk(q),pick.q);
  assert.equal(await page.evaluate(()=>brLastAnswers[0]?.go),pick.go,'current page leads on its own question');
  await page.evaluate(()=>{try{showPanel('home')}catch(_){}});await page.evaluate(q=>brAsk(q),pick.q);
  assert.equal(await page.evaluate(()=>brLastAnswers[0]?.go),pick.leader,'the same question elsewhere keeps the neutral order');
  await page.evaluate(()=>{document.getElementById('brAnswers').innerHTML='';});
  if(process.env.PREVIEW&&[390,740,844,1280].includes(width))await page.screenshot({path:`/downloads/hotelops-wide-chat-${width}.png`});
  await page.evaluate(()=>{brCloseFull();gsClose(false)});
  await page.addScriptTag({content:read('automation-hub.js')});
  await page.evaluate(()=>{window.roCanEdit=()=>currentProfile?.role==='owner';hoThemeFont=()=>{};});
  const firstNav = page.locator('.sidenav .ho-style-links button').first();
  for(const [theme,first,tab] of [['whatsapp','Inbox','Tools'],['telegram','Guests folder','Folders'],['discord','Reports and audits','Channels']]){
    await page.evaluate(t=>{setTheme(t,null,true);showPanel('automations')},theme);
    assert.equal(await page.locator('#automationHub .ah-group h2').first().textContent(),first);
    assert.equal(await page.locator('#mobMoreBtn .mob-nav-lbl').textContent(),tab);
    assert.equal(await page.locator('#automationHub [data-tool]').count(),13);
    if(width<769){await page.locator('#mobMoreBtn').click();assert(await page.locator('#mobMoreDrawer').isVisible());await page.locator('#mobMoreSearch').fill('settings');assert(await page.locator('#mobMoreDrawer [data-panel=settings]').isVisible());await page.locator('#mobMoreClose').click();}
    else{await firstNav.click();assert.match(await page.evaluate(()=>document.activeElement.textContent),theme==='whatsapp'?/Operations/:/Reports/);}
    if(height<=390){const firstTool=page.locator('#automationHub .ah-tool').first();await firstTool.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));assert(await firstTool.evaluate(e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'landscape keeps first tool reachable: '+theme);}
    if(process.env.PREVIEW&&[390,740,844,1280].includes(width))await page.screenshot({path:`/downloads/hotelops-theme-${theme}-${width}.png`});
  }
  const catalog=await page.evaluate(()=>Object.keys(HO_THEMES));
  const groups=new Map();
  for(const name of catalog){const item=await page.evaluate(n=>{setTheme(n,null,true);const nav=[...document.querySelectorAll('#mobNav button')].map(el=>el.id||el.dataset.panel),tools=[...document.querySelectorAll('#automationHub [data-tool]')].map(el=>el.dataset.tool),jumps=[...document.querySelectorAll('.sidenav .ho-style-links button')].map(el=>el.textContent);return {layout:document.documentElement.dataset.hoLayout,nav,tools,jumps};},name);
   assert.equal(new Set(item.nav).size,5,name);assert.equal(new Set(item.tools).size,13,name);assert(item.jumps.length>=2,name);assert(item.layout,name);
   const key=JSON.stringify(item);groups.set(key,[...(groups.get(key)||[]),name]);
   if(width===1280&&process.env.PREVIEW&&['paper','nord','sky','night-ops','ios'].includes(name))await page.screenshot({path:`/downloads/hotelops-theme-${name}-${width}.png`});
   if(width>=769&&name==='discord'){
    const words=await page.locator('#nav-immig .nav-label').evaluate(el=>{const word=el.firstChild,r=document.createRange();r.setStart(word,0);r.setEnd(word,'Immigration'.length);return [...r.getClientRects()].map(v=>[v.left,v.right,el.getBoundingClientRect().right]);});
    assert.equal(words.length,1,'Immigration must not break mid-word');assert(words[0][1]<=words[0][2]+1,'Immigration must not clip');
   }
  }
  if(width===1280)console.log('Shared practical layout profiles: '+JSON.stringify([...groups.values()].filter(g=>g.length>1)));
  await page.evaluate(()=>setTheme('opera',null,true));
  await page.evaluate(()=>{window.HOTEL_ID='different-demo';brCreateFixPreview();});assert(await page.locator('#brFixPreview').isHidden());
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);await page.close();
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
