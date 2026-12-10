'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core'),fixture=require('./fixtures/monthly-records'),read=f=>fs.readFileSync(f,'utf8');
(async()=>{const executablePath=[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']});try{for(const width of [390,1280]){
 const data=fixture();
 data.journal.push(
  {TRX_NO:'950',TRX_CODE:'2090',BUSINESS_DATE:'2026-11-18',CASHIER_DEBIT:'32.65',CASHIER_CREDIT:'0',CURRENCY1:'AED',ROOM:'0777',GUEST_FULL_NAME:'RATE, GUEST',REFERENCE:'[NA Pkgs.BBWIN]'},
  {TRX_NO:'951',TRX_CODE:'2090',BUSINESS_DATE:'2026-11-19',CASHIER_DEBIT:'32.65',CASHIER_CREDIT:'0',CURRENCY1:'AED',ROOM:'0888',GUEST_FULL_NAME:'CLASH, GUEST',REFERENCE:'[NA Pkgs.BBWIN]'},
  {TRX_NO:'952',TRX_CODE:'2090',BUSINESS_DATE:'2026-11-19',CASHIER_DEBIT:'32.65',CASHIER_CREDIT:'0',CURRENCY1:'AED',ROOM:'0888',GUEST_FULL_NAME:'MANUAL, GUEST',REFERENCE:'Breakfast sold at desk'});
 const C=require('../ingauge-audit-core'),mkrec=(id,conf,room,amount,day)=>C.record({id,confirmationNumber:conf,tenantLocationId:2,locationGroupId:3,locationGroupProductId:7,userId:5,pname:'Breakfast Package',userName:'Alice Seller',auditStatus:'APPROVED',upsellCharge:amount,totalUpsellAmount:amount,roomNights:1,arrivalDate:'2026-11-17',departureDate:'2026-11-20',businessDate:day,roomNumber:room,memo:'',updatedOn:1});
 data.snapshot.from='2026-11-01';data.snapshot.to='2026-11-30';
 data.snapshot.records.push(mkrec(500,'55678901','0777',32.65,'2026-11-18'),mkrec(501,'55678902','0888',32.65,'2026-11-19'));
 data.snapshot.pagination.total=data.snapshot.pagination.read=data.snapshot.records.length;
 data.reservations.push({CONFIRMATION_NO:'55678901',FULL_NAME:'Guest Rate',ROOM_NO:'777',TRUNC_BEGIN:'2026-11-17',TRUNC_END:'2026-11-20',SHORT_RESV_STATUS:'CKIN'},{CONFIRMATION_NO:'55678902',FULL_NAME:'Guest Clash',ROOM_NO:'888',TRUNC_BEGIN:'2026-11-17',TRUNC_END:'2026-11-20',SHORT_RESV_STATUS:'CKIN'});
 const page=await browser.newPage({viewport:{width,height:900},hasTouch:true,isMobile:width<769,serviceWorkers:'block'}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url()==='https://monthly.hotelops.test/'?r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><b id="hotelName">Example Hotel</b><nav id="pkgTabs"><button data-v="audit">Audit</button></nav><main><div id="pkgMainView"></div></main>'}):r.abort());
 await page.goto('https://monthly.hotelops.test/');await page.clock.install({time:new Date(data.snapshot.fetchedAt+100)});
 await page.addStyleTag({content:read('ingauge-workspace.css')});await page.addStyleTag({content:'body{margin:12px;font:14px system-ui;--bg:#0b111a;--card:#141d29;--bg2:#1a2736;--text:#edf1f7;--text2:#b0bfce;--border:#35485e;--border2:#40516a;--accent:#e8b337;--accent-bg:#302817;background:var(--bg);color:var(--text)}[hidden]{display:none!important}.btn{padding:10px;color:var(--text);background:var(--bg2);border:1px solid var(--border);border-radius:8px}'});
 for(const f of ['ingauge-audit-core.js','manual-upsells.js','ingauge-monthly-assistant.js','ingauge-reconciliation.js','monthly-tally.js','ingauge-month-close.js','ingauge-settings.js','upsell-lines.js'])await page.addScriptTag({content:read(f)});
 await page.evaluate(data=>{window.fixture=data;window.HOTEL_ID=data.snapshot.hotelId;window._ref=null;window.currentProfile={role:'owner',active:true,name:'Manager'};window.firebase={auth:()=>({currentUser:{uid:'owner'}})};window.requests=[];window.writes=[];window.fetch=async()=>{requests.push('blocked');throw Error('Network disabled');};window.toasts=[];window.showToast=(m,t)=>toasts.push({m,t});window.showPanel=()=>{};window.ref=p=>({child:q=>ref(p?p+'/'+q:q),once:async()=>({val:()=>null}),set:async v=>writes.push({path:p,value:v}),update:async v=>writes.push({path:p,value:v}),on(){},off(){},orderByChild:()=>ref(p),limitToLast:()=>ref(p)});},data);
 await page.addScriptTag({content:read('ingauge-workspace.js')});
 await page.evaluate(()=>{const S=InGaugeWorkspace.state;Object.assign(S,{binding:fixture.snapshot.binding,legacyBinding:fixture.snapshot.binding,targetKey:'monthly-example',independent:true,scope:'all',from:fixture.period.from,to:fixture.period.to,snapshot:fixture.snapshot,history:fixture.history||[],targetContext:{bookingLinks:{}},reports:{journal:{rows:fixture.journal},reservations:{rows:fixture.reservations}}});window.original=JSON.stringify({snapshot:S.snapshot,journal:S.reports.journal,reservations:S.reports.reservations});InGaugeWorkspace.open();InGaugeWorkspace.showMonthly();});
 // deny is refused before coverage is confirmed
 await page.locator('[data-mt-lines]').tap();assert(await page.locator('.ul-ov').isVisible(),'lines dialog opens');
 const denyBtn=page.locator('[data-deny="2090|BBWIN"]');assert(await denyBtn.isVisible(),'the BBWIN sub-line offers its own denial action');
 await denyBtn.tap();assert.match(await page.locator('[data-mt-fix-error]').innerText(),/Confirm the journal covers/,'bulk denial requires confirmed coverage');assert.match(await page.evaluate(()=>window.toasts.map(x=>x.m).join(' | ')),/Confirm the journal covers/,'the refusal also shows as a toast above the lines dialog');
 const inlineErr=page.locator('.ul-ov .ul-deny-error');assert(await inlineErr.isVisible(),'the refusal shows inside the lines dialog itself');assert.match(await inlineErr.innerText(),/Confirm the journal covers.*Tick the coverage checkbox/s,'the in-dialog message names the exact next tap');
 await page.locator('.ul-ov [data-close]').first().tap();
 await page.locator('[data-mt-confirm]').check();assert.equal(await page.evaluate(()=>document.getElementById('igMonthlyTally')._mtMoney.coverageVerified),true);
 await page.locator('[data-mt-lines]').tap();await page.locator('[data-deny="2090|BBWIN"]').tap();
 assert(await page.locator('#igPkgDeny').isVisible(),'the denial review opens');
 assert.match(await page.locator('#igPkgDenyTitle').innerText(),/BBWIN/);
 assert.match(await page.locator('#igPkgDenyReason').inputValue(),/Rate-included package BBWIN/);
 const checked=page.locator('#igPkgDeny [data-pkgdeny-record]:checked');
 assert.equal(await checked.count(),1,'only the unique-fit entry is pre-ticked');
 assert.equal(await checked.getAttribute('data-pkgdeny-record'),'500');
 const clashRow=page.locator('#igPkgDeny [data-pkgdeny-record="501"]');assert.equal(await clashRow.isChecked(),false,'the cross-line duplicate waits for a manual tick');
 assert.match(await page.locator('#igPkgDeny').innerText(),/another line that day/);
 if(process.env.HOTELOPS_AUDIT_SHOTS){fs.mkdirSync(process.env.HOTELOPS_AUDIT_SHOTS,{recursive:true});await page.screenshot({path:process.env.HOTELOPS_AUDIT_SHOTS+'/pkgdeny-'+width+'.png'});}
 await clashRow.check();await page.locator('[data-ig-pkgdeny-apply]').tap();
 assert.equal(await page.evaluate(()=>InGaugeWorkspace.state.selected.size),2);
 const plan=await page.evaluate(()=>{const S=InGaugeWorkspace.state,ops=[...S.selected].map(k=>S.drafts.get(k));InGaugeAuditCore.validatePlan({schema:2,mode:'apply',hotelId:HOTEL_ID,binding:S.binding,snapshotId:S.snapshot.id,scope:S.scope,period:{from:S.from,to:S.to},operations:ops},S.snapshot);return ops.map(o=>({action:o.action,recordId:o.recordId,reason:o.reason,reviewed:o.reconciliation.reviewed,kind:o.reconciliation.kind,role:o.reconciliation.role,status:o.statusAfter,source:o.source}));});
 for(const op of plan){assert.equal(op.action,'deny');assert.equal(op.status,'DENIED');assert.equal(op.reviewed,true);assert.equal(op.kind,'ingauge-only');assert.equal(op.role,'unsupported');assert.match(op.reason,/Rate-included package BBWIN/);assert.equal(op.source,'Package line deny');}
 assert.deepEqual(plan.map(o=>o.recordId).sort(),['500','501']);
 assert(await page.locator('#igPkgDeny').isHidden(),'the review closes after selecting');
 assert(await page.locator('#igStepRun').isVisible(),'the normal Review & apply step owns the batch from here');
 assert(await page.locator('[data-ig-apply]').isDisabled(),'Apply still needs his explicit tap');
 assert.equal(await page.evaluate(()=>original===JSON.stringify({snapshot:InGaugeWorkspace.state.snapshot,journal:InGaugeWorkspace.state.reports.journal,reservations:InGaugeWorkspace.state.reports.reservations})),true,'sources unchanged');
 assert.equal(await page.evaluate(()=>requests.length),0);assert.equal(await page.evaluate(()=>writes.length),0);assert.deepEqual(errors,[]);
 console.log(width+'px package denial passed: per-sub-line action, coverage gate, exact vs ambiguous ticks, reviewed batch staged, Apply still his, zero network/database writes.');await page.close();
}}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
