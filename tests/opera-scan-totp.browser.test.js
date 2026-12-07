'use strict';
// Saved authenticator key for Opera scan: synthetic Firebase, no Opera sign-in or live records.
// Verifies the key stays in device storage, the code is made on the phone and sent by itself,
// a refused code is retried with the next one, and Remove restores manual typing.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const read=f=>fs.readFileSync(__dirname+'/../'+f,'utf8');
const OSC=require('../opera-scan-core.js');
const K='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'; // RFC 6238 Appendix B SHA-1 test secret, not a real key
(async()=>{const browser=await chromium.launch({executablePath:['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p)),headless:true,args:['--no-sandbox']});try{
 const context=await browser.newContext({viewport:{width:390,height:950}});await context.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width,initial-scale=1"><span id="hotelName">Synthetic Hotel</span><main id="panel-opera-scan"><div id="operaScanRoot"></div></main>'}));
 await context.addInitScript(()=>{
  window.HOTEL_ID='h1';window.currentProfile={uid:'user-one',role:'owner'};window.listeners={};
  const target={property:'AB123',name:'Synthetic Hotel',url:'https://example.oraclecloud.com/OperaCloud'};
  window.store={'hotels/h1/operaScanSettings':{...target,scopes:['departures','inhouse'],reports:[],sync:false}};
  const get=path=>{if(Object.hasOwn(store,path))return store[path];const parts=path.split('/');for(let n=parts.length-1;n>0;n--){const prefix=parts.slice(0,n).join('/');if(Object.hasOwn(store,prefix))return parts.slice(n).reduce((v,k)=>v?.[k],store[prefix])??null;}return null;};
  window.firebase={database:()=>({ref:path=>({once:async()=>({val:()=>get(path)}),on:(_event,fn)=>{(listeners[path]||=[]).push(fn);fn({val:()=>get(path)});},off:()=>listeners[path]=[],set:async v=>{store[path]=v;},transaction:async fn=>({committed:true})})})};
  window.push=(path,value)=>{store[path]=value;(listeners[path]||[]).forEach(fn=>fn({val:()=>get(path)}));};
  window.fetch=async()=>({ok:true,status:200,json:async()=>({workflow_runs:[]})});window.showPanel=()=>{};window.closeMobMore=()=>{};
  try{localStorage.setItem('ho_gh_start_key_v1','synthetic-key');}catch(_){}
 });
 const p=await context.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('https://totp.hotelops.test/');for(const f of ['opera-auto-core.js','opera-scan-core.js','opera-scan.js'])await p.addScriptTag({content:read(f)});
 await p.waitForFunction(()=>window.OperaScan?.state?.hotel==='h1'&&document.getElementById('oscAuthLine')?.textContent.length>0);
 assert.match(await p.locator('#oscAuthLine').innerText(),/type the code each run/,'without a key the line says codes are typed');
 // save the key once through the setup form
 await p.locator('[data-osc-action="key-setup"]').click();assert.equal(await p.locator('#oscKeyForm').isVisible(),true);
 await p.locator('#oscOtpKey').fill(K.toLowerCase().replace(/(.{4})/g,'$1 ').trim());await p.locator('[data-osc-action="key-save"]').click();
 await p.waitForFunction(()=>document.getElementById('oscAuthLine').textContent.includes('saved on this phone'));
 assert.equal(await p.evaluate(()=>localStorage.getItem('ho_opera_totp_v1')),'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ','the normalized key stays in device storage');
 assert.equal(await p.locator('#oscKeyForm').isVisible(),false);
 // the cloud asks for a code: the app makes and sends it by itself
 const t1=Date.now();await p.evaluate(at=>{push('hotels/h1/operaScanActive',{tag:'osctotp012345',at,target:{property:'AB123',name:'Synthetic Hotel',url:'https://example.oraclecloud.com/OperaCloud'}});push('hotels/h1/operaCloudWant',{tag:'osctotp012345',at,state:'waiting',expiresAt:at+300000});},t1);
 await p.waitForFunction(()=>/^\d{6}$/.test(window.store['hotels/h1/operaCloudCode']?.code||''),null,{timeout:30000});
 const first=await p.evaluate(()=>window.store['hotels/h1/operaCloudCode']);
 assert.equal(first.tag,'osctotp012345');
 const expected=new Set([0,-30000,30000].map(d=>OSC.totpCode(K,first.at+d)));assert.ok(expected.has(first.code),'the sent code is a real code from the saved key');
 assert.ok(!JSON.stringify(await p.evaluate(()=>window.store)).includes(K),'the setup key never reaches the database');
 assert.match(await p.locator('#oscCodeNote').innerText(),/saved key/);assert.equal(await p.locator('#oscCode').isDisabled(),true,'typing stays out of the way while the saved key works');
 // Microsoft refuses it: the app says so and sends the next code by itself
 await p.waitForFunction(()=>document.getElementById('oscCodeNote').textContent.includes('Code sent from your saved key'));
 await p.evaluate(()=>push('hotels/h1/operaCloudWant',{tag:'osctotp012345',at:Date.now(),state:'waiting',expiresAt:Date.now()+300000}));
 await p.waitForFunction(()=>document.getElementById('oscCodeNote').textContent.includes('refused'),null,{timeout:10000});
 await p.waitForFunction(at=>window.store['hotels/h1/operaCloudCode']?.at>at,first.at,{timeout:45000});
 const second=await p.evaluate(()=>window.store['hotels/h1/operaCloudCode']);assert.ok(second.code!==first.code||second.at-first.at>=29000,'a refused challenge gets a fresh later code');
 // number matching appears: with a saved key the app chooses the code path by itself, no tap needed
 const a1=Date.now();await p.evaluate(at=>push('hotels/h1/operaCloudWant',{tag:'osctotp012345',at,state:'approval',expiresAt:at+300000,number:'42'}),a1);
 await p.waitForFunction(()=>window.store['hotels/h1/operaCloudAuthChoice']?.method==='code',null,{timeout:10000});
 assert.equal(await p.evaluate(()=>window.store['hotels/h1/operaCloudAuthChoice']?.tag),'osctotp012345');
 assert.match(await p.locator('#oscApprovalNote').innerText(),/Switching to a six-digit code/,'the note shows the switch happening');
 assert.match(await p.locator('#oscApprovalBox h3').innerText(),/Approve sign-in/);
 // Remove: no more automatic codes, typing works again
 await p.locator('[data-osc-action="key-remove"]').click();
 await p.waitForFunction(()=>document.getElementById('oscAuthLine').textContent.includes('type the code each run'));
 assert.equal(await p.evaluate(()=>localStorage.getItem('ho_opera_totp_v1')),null);
 await p.evaluate(()=>push('hotels/h1/operaCloudWant',{tag:'osctotp012345',at:Date.now(),state:'waiting',expiresAt:Date.now()+300000}));
 await p.waitForTimeout(2000);const afterRemove=await p.evaluate(()=>window.store['hotels/h1/operaCloudCode']);
 assert.equal(afterRemove.at,second.at,'without a saved key nothing sends by itself');
 assert.equal(await p.locator('#oscCode').isDisabled(),false,'manual typing is back');
 await p.locator('#oscCode').fill('123456');
 await p.waitForFunction(()=>window.store['hotels/h1/operaCloudCode']?.code==='123456',null,{timeout:10000});
 assert.deepEqual(errors,[]);await context.close();
 console.log('opera-scan-totp.browser.test.js: all checks passed');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
