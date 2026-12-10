'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p)),args:['--no-sandbox']});try{
 for(const width of [390,1280]){
  const p=await browser.newPage({viewport:{width,height:900},isMobile:width<769,hasTouch:width<769}),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://gym-review.test/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>nav,#panel-gym{display:none}body{background:#f5f6fa;margin:12px;color:#202124;font:14px system-ui}</style><nav></nav><main><div id="olmRoot"></div></main>'}));
  await p.goto('https://gym-review.test/');
  await p.addStyleTag({content:fs.readFileSync('outlook-mail.css','utf8')});
  await p.evaluate(()=>{
   window.HOTEL_ID='fixture';window.hoLocalISO=()=>'2026-12-10';window.writes=[];window.toasts=[];window.showToast=x=>toasts.push(x);window.fetch=async()=>{throw Error('no network')};
   const mail=(id,name,terms)=>({convid:id,sender:'Front Desk',subject:'Gym Membership Extension - '+name,preview:'Membership details',body:{text:terms},folder:'other'});
   const sent={s1:mail('c1','Ms. Lena Hall','The gym membership was extended for an additional 30 days. AED 400.'), s2:mail('c2','Mr. Alex','An additional 30 days of gym membership.'),s3:mail('c3','Ms. Dana Lee','An additional 30 days of gym membership.'),
    s4:{...mail('c4','Ms. Nina Ross','Membership for one month.'),subject:'New Gym & Pool Membership Starting Today for Nina Ross'},
    s5:{...mail('c5','Ms. May Lin',''),body:undefined},s6:mail('c6','Mr. Owen Reed','Mr. Leo Reed extended his gym membership for a month.')};
   const members={m1:{name:'Lena Hall',kind:'guest',room:'512',type:'gym',start:'2026-12-01',end:'2026-12-31',phone:'5550000'},
    m2:{name:'Alex',kind:'guest',type:'gym',start:'2026-12-01',end:'2026-12-20'},m3:{name:'Alex Noor',kind:'guest',type:'gym',start:'2026-11-01',end:'2026-12-02'},
    m4:{name:'Dana Lee',kind:'guest',type:'gym',start:'2026-12-01',end:'2026-12-30'}};
   const clone=structuredClone, listen={};
   const data={'outlookMail/sent':sent,'outlookMail/msgs':{},gym:{members,mailReceipts:{s3:true}}};
   const snap=x=>({val:()=>x==null?null:clone(x)});
   const read=k=>k==='gym/members'?data.gym.members:k==='gym/cfg'?data.gym.cfg:data[k];
   const mk=path=>{
    const k=path.replace(/^(ownerPrivate\/[^/]+|hotels\/[^/]+)\//,'');
    return {on:(e,cb)=>{(listen[k]??=[]).push(cb);cb(snap(read(k)));},off(){},child:q=>mk(path+'/'+q),
     transaction:async cb=>{const result=cb(clone(read(k)));if(result===undefined)return {committed:false}; data[k]=result;writes.push(clone(result));for(const i of [k,k+'/members'])for(const f of listen[i]||[])f(snap(read(i)));return {committed:true,snapshot:snap(result)};}};
   };
   window._ref=mk('hotels/fixture');window.fbListen=(k,cb)=>mk(k).on('value',s=>cb(s.val()));
   window.firebase={database:()=>({ref:mk}),auth:()=>({currentUser:null})};window.mockGym=()=>clone(data.gym);window.mockChange=()=>{data.gym.members.m1.end='2027-01-31';};
  });
  await p.addScriptTag({content:fs.readFileSync('gym.js','utf8')});
  await p.addScriptTag({content:fs.readFileSync('outlook-mail.js','utf8')});
  await p.evaluate(()=>window.OutlookMail.mount());
  await p.locator('[data-olm-tab="gym"]').click();
  const row=s=>p.locator('.olm-row',{has:p.locator('.olm-subject',{hasText:s})});
  const zy=row('Lena'),ak=row('Alex'),da=row('Dana'),ni=row('Nina');
  await zy.getByRole('button',{name:'Review extension for Lena Hall'}).waitFor({timeout:4000});
  assert.match(await zy.locator('.olm-gym').innerText(),/512/);
  assert.match(await ak.locator('.olm-gym').innerText(),/Nothing is picked/);
  assert.equal(await ak.locator('[data-olm-gymext]').count(),2);
  assert.equal(await ak.getByRole('button',{name:'None of them: add as new'}).count(),1);
  assert.match(await da.locator('.olm-gym').innerText(),/Already applied from this mail/);
  assert.equal(await da.locator('[data-olm-gymext],[data-olm-gymadd]').count(),0);
  assert.equal(await row('May').locator('[data-olm-gymext],[data-olm-gymadd]').count(),0);
  assert.match(await row('Owen').locator('.olm-gym').innerText(),/different people/);
  if(process.env.HOTELOPS_AUDIT_SHOTS){fs.mkdirSync(process.env.HOTELOPS_AUDIT_SHOTS,{recursive:true});await p.locator('#olmRoot').screenshot({path:process.env.HOTELOPS_AUDIT_SHOTS+'/gym-review-'+width+'.png'});
   await p.locator('.olm-row').nth(1).screenshot({path:process.env.HOTELOPS_AUDIT_SHOTS+'/gym-match-'+width+'.png'});}
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width,'no horizontal overflow');
  await zy.locator('[data-olm-gymext]').click();
  await p.getByRole('dialog').waitFor();
  assert.equal(await p.evaluate(()=>writes.length),0,'opening review does not write');
  if(process.env.HOTELOPS_AUDIT_SHOTS)await p.screenshot({path:process.env.HOTELOPS_AUDIT_SHOTS+'/gym-renew-'+width+'.png'});
  await p.locator('[data-m="save"]').click();
  await p.getByRole('dialog').waitFor({state:'hidden'});
  const live=await p.evaluate(()=>mockGym());const saved=live.members.m1;
  assert.equal(saved.name,'Lena Hall');assert.equal(saved.room,'512');assert.equal(saved.phone,'5550000');assert.equal(saved.start,'2026-12-01');assert.equal(saved.end,'2027-01-30');assert.equal(saved.hist[saved.curH].price,400);assert.equal(saved.hist[saved.curH].src,'s1');
  assert.equal(await zy.locator('[data-olm-gymext]').count(),0);
  await p.evaluate(()=>hoGym.extend('m1',{src:'s1',member:mockGym().members.m1}));
  await p.locator('[data-m="save"]').click();await p.waitForFunction(()=>toasts.at(-1)==='This mail was already applied.');
  assert.equal(await p.evaluate(()=>writes.length),1,'repeat blocked even in a previously opened form');await p.getByRole('dialog').getByRole('button',{name:'Close'}).click();
  await p.evaluate(()=>hoGym.extend('m1',{src:'another',member:mockGym().members.m1}));await p.evaluate(()=>mockChange());
  await p.locator('[data-m="save"]').click();await p.waitForFunction(()=>toasts.at(-1)?.startsWith('This membership changed'));
  assert.equal(await p.evaluate(()=>writes.length),1,'a stale renewal cannot overwrite a newer one');await p.getByRole('dialog').getByRole('button',{name:'Close'}).click();
  await ni.locator('[data-olm-gymadd]').click();assert.equal(await p.locator('[name="start"]').inputValue(),'');await p.locator('[name="start"]').fill('2026-12-08');await p.locator('[data-m="save"]').click();await p.getByRole('dialog').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>Object.values(mockGym().members).filter(x=>x.name==='Nina Ross').length),1);
  assert.equal(await ni.locator('[data-olm-gymadd]').count(),0);assert.deepEqual(errors,[]);await p.close();
  console.log(width+'px: sent-only list, exact + partial ambiguity, conflict, review before save, duplicate and stale safeguards, new member.');
 }
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
