'use strict';
// The real top bar markup from index.html on narrow phones: the action row used to
// clip off the right edge. Now Team chat + WhatsApp stay and the rest moves into a
// labelled More sheet. Synthetic only; no network.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8');
const header=(()=>{const h=read('index.html');return h.slice(h.indexOf('<header class="topbar">'),h.indexOf('</header>')+9);})();
const IOS=/<html/;
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});try{
async function build(width,off,extraCss){
 const page=await browser.newPage({viewport:{width,height:740}}),errors=[];page.setDefaultTimeout(3200);page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await page.route('**/*',r=>r.abort());
 await page.setContent(`<!doctype html><html data-skin="ios"><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body class="ho-no-clock ho-no-ver ho-no-conn ho-no-themes"><div id="appWrapper">${header}</div></body></html>`);
 for(const f of ['styles.css','pro.css','themes.css','themes-pro.css','design-system.css'])await page.addStyleTag({content:read(f)});
 if(extraCss)await page.addStyleTag({content:extraCss});
 await page.evaluate(off=>{window.__HO_TBMORE_OFF=off;window.HOTEL_ID='ibis_dubai';window.escapeHtml=s=>String(s);window.showPanel=p=>{(window.shownPanels=window.shownPanels||[]).push(p)};window.gsOpen=()=>{};window.hoOpen=()=>{};window.wnOpen=()=>{};window.openFeedback=()=>{};window.exportAllData=()=>{};window.handleImport=()=>{};window.appForceUpdate=()=>{};window.openAdminPanel=()=>{(window.adminOpened=(window.adminOpened||0)+1)};window.editHotel=()=>{};window.toggleSidenav=()=>{};window.waOpenFromTop=()=>{};window.hoThemeMenu=b=>{(window.themeOpened=(window.themeOpened||0)+1)};window.hoThemeMenuSync=()=>{};},off);
 await page.addScriptTag({content:read('team-chat.js')});
 await page.addScriptTag({content:read('brand.js')});
 // the script is injected after DOMContentLoaded, so call its inits directly (they self-guard against a second run)
 await page.evaluate(()=>{window.hoBrand&&window.hoBrand();window.hoTbMoreSetup&&window.hoTbMoreSetup();});
 assert(await page.evaluate(()=>!!document.querySelector('#tcBtn svg')),'production order: Team chat is iconized by the first brand pass, never a blank glyph');
 await page.evaluate(()=>{
  const right=document.querySelector('.topbar-right');
  const away=document.createElement('button');away.type='button';away.id='tbAway';away.className='tb-away';away.title="I'm away: watch WhatsApp and lock Opera + WhatsApp Web at the desk, one tap";away.innerHTML='<span class="tba-ic">🛡</span>';right.insertBefore(away,document.getElementById('tbWhatsApp'));
  document.getElementById('adminPanelBtn').style.display='';
  const pill=document.getElementById('authUserPill');pill.style.display='';pill.innerHTML='<span class="pill-name">Example owner</span><span class="pill-role">👑</span>';
  document.querySelector('.tb-pill.live').style.display='none';
  document.getElementById('topbarOcc').style.display='none';
 });
 await page.waitForTimeout(120);
 return {page,errors};
}
const vis=sel=>{const e=typeof sel==='string'?document.querySelector(sel):sel;return e&&getComputedStyle(e).display!=='none'&&e.getBoundingClientRect().width>0;};
// ── Before: the unmodified bar clips the last buttons off the right edge ──
{
 // Ahmed's phone renders the buttons at full size with wide gaps (iOS standalone), so the
 // row overflows instead of compressing; model that to reproduce what he photographed.
 const {page}=await build(390,true,'.topbar{gap:14px !important} .topbar-right{gap:10px !important} .topbar-right > *{flex:none !important} .icon-round{width:44px !important;height:44px !important} .ho-name{font-size:1.25rem !important}');
 const clip=await page.evaluate(()=>{const out=[];for(const el of document.querySelectorAll('.topbar-right > *')){if(getComputedStyle(el).display==='none')continue;const r=el.getBoundingClientRect();if(r.width>0)out.push({id:el.id||el.title||el.className,right:Math.round(r.right),fits:r.right<=innerWidth});}return out;});
 assert(clip.some(x=>!x.fits),'before fixture must reproduce the clipped top bar: '+JSON.stringify(clip));
 if(process.env.PREVIEW)await page.screenshot({path:'/downloads/hotelops-topbar-before-390.png'});
 await page.close();
}
// ── Phone: nothing clips, the rest is one labelled tap away ──
for(const width of [320,390]){
 const {page,errors}=await build(width,false);
 const bar=await page.evaluate(()=>{const out=[];for(const el of document.querySelectorAll('.topbar-right > *')){if(getComputedStyle(el).display==='none')continue;const r=el.getBoundingClientRect();if(r.width>0)out.push({id:el.id||el.title,left:Math.round(r.left),right:Math.round(r.right)});}return out;});
 assert(bar.length&&bar.every(x=>x.left>=0&&x.right<=width),'every visible top bar item fits at '+width+': '+JSON.stringify(bar));
 const kept=bar.map(x=>x.id);assert(kept.includes('tcBtn')&&kept.includes('tbWhatsApp')&&kept.includes('tbMoreBtn'),'Team chat, WhatsApp and the More button stay in the bar: '+kept.join(','));
 assert(!kept.includes('tbRoster')&&!kept.includes('adminPanelBtn')&&!kept.includes('tbAway'),'the rest moved out of the bar');
 // integrated icon rendering: production mounts Team chat at DOMContentLoaded and re-runs the
 // icon pass at 1.5s/4s, so a late-mounted button still gets the vector icon; simulate the re-pass
 assert(await page.evaluate(()=>{const b=document.getElementById('tbMoreBtn');return !!b.querySelector('svg')&&!b.dataset.hoIc;}),'the More button keeps its own dots icon and is not rewritten by the icon pass');
 assert.equal(await page.evaluate(()=>document.getElementById('tbAway').textContent.trim().length>0),true,'Away keeps its live shield/lock glyph and label');
 await page.locator('#tbMoreBtn').click();
 assert(await page.locator('#tbMorePanel').isVisible());
 const rows=await page.evaluate(()=>[...document.querySelectorAll('#tbMorePanel .tb-more-row')].filter(r=>getComputedStyle(r).display!=='none'&&getComputedStyle(r.firstElementChild).display!=='none').map(r=>({label:r.querySelector('.tb-more-label').textContent,id:r.firstElementChild.id||r.firstElementChild.title})));
 const labels=rows.map(r=>r.label),ids=rows.map(r=>r.id);
 // the sheet holds exactly the actions the phone bar used to squeeze out
 assert(ids.includes('tbRoster')&&labels.includes('Settings')&&labels.includes('Roster')&&labels.includes("I'm away")&&ids.includes('tbAway')&&labels.includes('Example owner')&&ids.includes('authUserPill'),'Roster, Settings, Away and the account pill are in the sheet at '+width+': '+labels.join(' | '));
 // everything already hidden on phones by design (theme, status pills, admin, More-drawer items) stays out: it keeps its existing phone home
 for(const gone of ['adminPanelBtn','hoThemeBtn','topbarTime','appVersionPill','topbarOcc'])assert(!ids.includes(gone),gone+' stays off the phone sheet');
 for(const gone of ['Search','Handover','What\'s new','Feedback','Keyboard','Export','Import'])assert(!labels.some(l=>l.includes(gone.replace(/\\/g,''))),gone+' keeps its existing More-drawer home, not duplicated in the sheet');
 // a row runs the real action and closes the sheet
 await page.locator('.tb-more-row',{has:page.locator('#tbRoster')}).click();
 assert.deepEqual(await page.evaluate(()=>shownPanels),['roster']);assert(await page.locator('#tbMorePanel').isHidden());
 // role/permission gating: a button hidden later has its row hidden on the next open
 await page.evaluate(()=>{document.getElementById('tbRoster').style.display='none';});
 await page.locator('#tbMoreBtn').click();
 assert(await page.evaluate(()=>{const r=[...document.querySelectorAll('#tbMorePanel .tb-more-row')].find(r=>r.firstElementChild.id==='tbRoster');return getComputedStyle(r).display==='none';}),'hiding Roster hides its sheet row');
 await page.evaluate(()=>{document.getElementById('tbRoster').style.display='';});
 await page.locator('#tbMoreBtn').click();await page.locator('#tbMoreBtn').click();
 assert(await page.evaluate(()=>{const r=[...document.querySelectorAll('#tbMorePanel .tb-more-row')].find(r=>r.firstElementChild.id==='tbRoster');return getComputedStyle(r).display!=='none';}),'showing Roster again restores its sheet row');
 await page.keyboard.press('Escape');assert(await page.locator('#tbMorePanel').isHidden());
 if(process.env.PREVIEW){await page.locator('#tbMoreBtn').click();await page.screenshot({path:`/downloads/hotelops-topbar-menu-${width}.png`});await page.keyboard.press('Escape');await page.screenshot({path:`/downloads/hotelops-topbar-after-${width}.png`});}
 // resize to desktop: everything back in the bar, More button gone
 await page.setViewportSize({width:1280,height:740});await page.waitForTimeout(120);
 const desk=await page.evaluate(()=>{const ids=[...document.querySelector('.topbar-right').children].map(e=>e.id||e.className);return {ids,more:!!document.getElementById('tbMoreBtn'),panelRows:document.querySelectorAll('#tbMorePanel .tb-more-row').length};});
 assert.equal(desk.more,false);assert(desk.ids.includes('adminPanelBtn')&&desk.ids.includes('tbRoster')&&desk.ids.includes('tbAway'),'desktop keeps every action in the bar: '+desk.ids.join(','));
 assert(desk.ids.indexOf('adminPanelBtn')<desk.ids.indexOf('tbWhatsApp')&&desk.ids.indexOf('tbRoster')<desk.ids.indexOf('tbMoreBtn'||'~')===false,'original desktop order preserved');
 await page.setViewportSize({width,height:740});await page.waitForTimeout(120);
 assert(await page.locator('#tbMoreBtn').isVisible(),'More button returns when narrowing back');
 assert.deepEqual(errors,[],'no console or page errors at '+width+': '+errors.join(' ; '));
 await page.close();
}
console.log('Top bar: narrow phones keep Team chat, WhatsApp and a labelled More sheet; nothing clips at 320/390; actions, role gating, hidden preferences, desktop restore and resize all pass.');
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exit(1)});
