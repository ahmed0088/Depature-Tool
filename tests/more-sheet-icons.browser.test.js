'use strict';
// The phone More-actions sheet moves top bar buttons onto a white card; the
// opera theme paints top bar buttons white for the coloured bar, so moved
// buttons (Roster, Settings…) must switch to card colours, not vanish.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8');
const shell=read('index.html');
const sheets=[...shell.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/?\s*>/g)].map(m=>m[1]);
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{
  // Phone: moved buttons stay visible on the sheet's card.
  let page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width, initial-scale=1"><body></body></html>');
  await page.evaluate(source=>{
   const d=new DOMParser().parseFromString(source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),'text/html');
   const root=document.createElement('div');root.id='appWrapper';root.style.display='flex';
   ['.topbar','.layout'].forEach(sel=>root.append(d.querySelector(sel)));
   root.querySelectorAll('[src],[srcset],iframe').forEach(e=>e.remove());
   document.body.append(root);
  },shell);
  for(const f of sheets)await page.addStyleTag({content:read(f)});
  await page.evaluate(()=>{const m=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}});});
  await page.addScriptTag({content:read('utils.js')});
  await page.addScriptTag({content:read('brand.js')});
  await page.evaluate(()=>{window.currentProfile={role:'owner',active:true,name:'Ahmed Demo'};window.myRoleDef=()=>({icon:'👑',color:'#a80',label:'Owner',canManageUsers:true});});
  const auth=read('auth.js');await page.addScriptTag({content:auth.slice(auth.indexOf('function updateAuthUI('),auth.indexOf('// Re-render pill on resize'))});
  await page.evaluate(()=>{document.getElementById('authUserPill').style.display='';updateAuthUI();hoApplyIcons();hoTbMoreSetup();});
  assert(await page.locator('#tbMoreBtn').isVisible(),'More button on phone');
  await page.locator('#tbMoreBtn').click();
  assert(await page.locator('#tbMorePanel').isVisible(),'sheet opens');
  const roster=page.locator('#tbMorePanel #tbRoster'), settings=page.locator('#tbMorePanel .icon-round[title="Settings"]');
  assert(await roster.count()===1&&await settings.count()===1,'Roster and Settings rows in the sheet');
  for(const [name,loc] of [['Roster',roster],['Settings',settings]]){
   const st=await loc.evaluate(e=>{const c=getComputedStyle(e);return {color:c.color,bg:c.backgroundColor,border:c.borderTopColor,box:e.getBoundingClientRect().width};});
   assert(st.color!=='rgb(255, 255, 255)',`${name} icon must not be white on the white sheet: ${JSON.stringify(st)}`);
   assert(st.bg!=='rgba(255, 255, 255, 0.08)',`${name} background must not be the bar wash: ${JSON.stringify(st)}`);
   assert(st.box>=28,`${name} keeps its tap size: ${JSON.stringify(st)}`);
  }
  // Rows that were never bar-styled still show: profile pill and emoji buttons.
  assert.match(await page.locator('#tbMorePanel').innerText(),/Ahmed/);
  if(process.env.MORE_PREVIEW)await page.screenshot({path:'/downloads/hotelops-more-icons-390.png'});
  await page.close();

  // Desktop: the bar itself keeps the opera-white icons (fix is sheet-scoped).
  page=await browser.newPage({viewport:{width:1280,height:900}});
  await page.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width, initial-scale=1"><body></body></html>');
  await page.evaluate(source=>{
   const d=new DOMParser().parseFromString(source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),'text/html');
   const root=document.createElement('div');root.id='appWrapper';root.style.display='flex';
   ['.topbar','.layout'].forEach(sel=>root.append(d.querySelector(sel)));
   root.querySelectorAll('[src],[srcset],iframe').forEach(e=>e.remove());
   document.body.append(root);
  },shell);
  for(const f of sheets)await page.addStyleTag({content:read(f)});
  await page.evaluate(()=>{const m=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}});});
  await page.addScriptTag({content:read('utils.js')});
  await page.addScriptTag({content:read('brand.js')});
  await page.evaluate(()=>{hoApplyIcons();hoTbMoreSetup();});
  assert.equal(await page.locator('#tbMoreBtn').count(),0,'no More button on desktop');
  const barColor=await page.locator('.topbar .icon-round[title="Settings"]').evaluate(e=>getComputedStyle(e).color);
  assert.match(barColor,/255, 255, 255/,'desktop bar icons stay white on opera: '+barColor);
  assert.deepEqual(errors,[],'page errors');
  await page.close();
  console.log('more-sheet-icons OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
