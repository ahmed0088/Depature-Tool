'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(f,'utf8');
const shell=read('index.html');
const sheets=[...shell.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)"\s*\/?\s*>/g)].map(m=>m[1]);
(async()=>{
 const browser=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--no-sandbox']});
 try{for(const [width,height] of [[390,844],[320,640]]){
  const page=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<!doctype html><html data-theme="opera"><meta name="viewport" content="width=device-width, initial-scale=1"><body></body></html>');
  await page.evaluate(source=>{
   const d=new DOMParser().parseFromString(source.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,''),'text/html');
   const root=document.createElement('div');root.id='appWrapper';root.style.display='flex';
   ['.topbar','.layout','#mobNav','#mobMoreOverlay','#mobMoreDrawer'].forEach(sel=>root.append(d.querySelector(sel)));
   root.querySelectorAll('[src],[srcset],iframe').forEach(e=>e.remove());
   document.body.append(root);
  },shell);
  for(const f of sheets)await page.addStyleTag({content:read(f)});
  await page.evaluate(()=>{const m=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}});});
  await page.evaluate(()=>{const d=document.getElementById('mobMoreDrawer'),o=document.getElementById('mobMoreOverlay');o.style.display='block';d.style.display='flex';});
  const layout=await page.evaluate(()=>{
   const d=document.getElementById('mobMoreDrawer'),c=d.querySelector('.mob-more-controls'),g=d.querySelector('.mob-more-body');
   const cs=getComputedStyle(d),cc=getComputedStyle(c),cg=getComputedStyle(g);
   return {drawerDisplay:cs.display,drawerOverflow:cs.overflowY,controlsPos:cc.position,gridOverflow:cg.overflowY,
     gridCanScroll:g.scrollHeight>g.clientHeight,drawerH:d.getBoundingClientRect().height};
  });
  assert.equal(layout.drawerDisplay,'flex','drawer is a column');
  assert.equal(layout.drawerOverflow,'hidden','drawer itself no longer scrolls');
  assert.notEqual(layout.controlsPos,'sticky','header is not sticky');
  assert.equal(layout.gridOverflow,'auto','grid carries the scroll');
  assert(layout.gridCanScroll,'grid has scrollable content');
  // Scrolling the grid leaves the header exactly where it was.
  const before=await page.locator('#mobMoreDrawer .mob-drawer-title').evaluate(e=>e.getBoundingClientRect().top);
  await page.locator('#mobMoreDrawer .mob-more-body').evaluate(e=>e.scrollTop=e.scrollHeight);
  const after=await page.locator('#mobMoreDrawer .mob-drawer-title').evaluate(e=>e.getBoundingClientRect().top);
  assert.equal(before,after,'header pinned while grid scrolls');
  // Bottom of the scrollable grid stays inside the drawer.
  const fit=await page.evaluate(()=>{const d=document.getElementById('mobMoreDrawer').getBoundingClientRect(),g=document.querySelector('#mobMoreDrawer .mob-more-grid').getBoundingClientRect();return g.bottom<=d.bottom+1&&g.left>=-1&&g.right<=innerWidth+1;});
  assert(fit,'grid stays inside the drawer');
  if(process.env.DRAWER_PREVIEW&&width===390)await page.screenshot({path:'/downloads/hotelops-drawer-fixed-390.png'});
  assert.deepEqual(errors,[],'page errors');
  await page.close();
 }
 console.log('drawer-fix OK');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
