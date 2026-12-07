'use strict';
// Saved sign-in session for Opera scan: synthetic pages only, no Opera sign-in or live records.
// Verifies a completed sign-in is kept as host-filtered cookies, stale or foreign cookies are
// never reused, and the reuse check recognises a signed-in Opera page vs a Microsoft login page.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
const {sessionForSave,sessionForLoad}=require('../scripts/opera-scan-cloud');
const {signedInToOpera}=require('../scripts/opera-signin');
{
 const now=Date.now(),state={cookies:[
  {name:'ESTSAUTH',value:'a',domain:'.login.microsoftonline.com',path:'/'},
  {name:'JSESSIONID',value:'b',domain:'hospitality.oraclecloud.com',path:'/'},
  {name:'tracking',value:'c',domain:'.example-ad.net',path:'/'},
  {name:'',value:'d',domain:'.login.microsoftonline.com',path:'/'}]};
 const kept=sessionForSave(state);
 assert.deepEqual(kept.cookies.map(c=>c.name),['ESTSAUTH','JSESSIONID'],'only Microsoft and Opera session cookies are kept');
 assert(sessionForLoad(kept,now+1000),'a fresh saved session loads for the next run');
 assert.equal(sessionForLoad(kept,now+31*86400000),null,'a session older than 30 days is never reused');
 assert.equal(sessionForLoad({at:now,cookies:[{name:'x',value:'y',domain:'.evil.test'}]}),null,'foreign cookies alone never form a session');
 assert.equal(sessionForLoad(null),null);assert.equal(sessionForSave({cookies:[]}),null);
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),args:['--no-sandbox']});try{
 const page=await browser.newPage();
 await page.route('**/*',r=>{const u=r.request().url();r.fulfill({contentType:'text/html',body:u.startsWith('https://hospitality.oraclecloud.com/')?'<a id="pt1:menu">Menu</a>':'<input name="loginfmt">'});});
 await page.goto('https://hospitality.oraclecloud.com/OperaCloud/faces/main');
 assert.equal(await signedInToOpera(page),true,'an Opera page with the shell menu counts as signed in');
 await page.goto('https://login.microsoftonline.com/common/oauth2/authorize');
 assert.equal(await signedInToOpera(page),false,'a Microsoft login page is never treated as signed in');
 await page.goto('https://hospitality.oraclecloud.com/OperaCloud/login');await page.unrouteAll();await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<a id="pt1:menu">Menu</a>'}));
 await page.goto('https://hospitality.oraclecloud.com/OperaCloud/login');
 assert.equal(await signedInToOpera(page),false,'an Opera login URL with the menu markup still counts as signed out');
 await page.close();
 console.log('Scan session reuse passed: host-filtered cookie save, 30-day cap, signed-in detection on synthetic pages.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
