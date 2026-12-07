'use strict';
// Synthetic Microsoft screens only. Approval always comes from the simulated phone/user.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core'),{msSignIn}=require('../scripts/opera-signin');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:[process.env.CHROME_PATH,'/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&fs.existsSync(p)),args:['--no-sandbox']});try{
 const OP='https://fake.oraclecloud.com/opera',MS='https://approval.mock.test/';
 async function setup(html){const page=await browser.newPage();await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:r.request().url()===OP?'<a id="pt1:menu">Menu</a>':html}));await page.goto(MS);return page;}
 {
  const page=await setup('<h1>Approve sign in</h1><p>Enter the number shown in your Microsoft Authenticator app.</p><span class="displaySign" style="display:none">88</span><span id="idRichContext_DisplaySign">42</span>'),steps=[],approvals=[];let codes=0;
  await msSignIn(page,'fake@example.test','fake-password',async()=>{codes++;return '123456';},{authMethod:'push',tickMs:10,maxSteps:20,approvalWaitMs:2000,progress:async(stage,note)=>steps.push({stage,note}),onApproval:async info=>{approvals.push(info);if(info)await page.goto(OP);return 'push';}});
  assert.equal(page.url(),OP);assert.equal(codes,0);assert.equal(approvals[0].number,'42');assert.equal(approvals.at(-1),null,'phone request cleared on confirmed sign-in');assert(!JSON.stringify(steps).includes('42'),'matching numbers do not appear in log messages');await page.close();
 }
 {
  const page=await setup('<h1>Approve sign in</h1><span id="idRichContext_DisplaySign">37</span><a id="signInAnotherWay">Sign in another way</a><div id="screen"></div>');
  await page.evaluate(OP=>{document.getElementById('signInAnotherWay').onclick=()=>{document.body.innerHTML='<h1>Verify your identity</h1><button data-value="PhoneAppOTP">Use a verification code</button>';document.querySelector('button').onclick=()=>{document.body.innerHTML='<h1>Enter code</h1><input name="otc"><button id="idSubmit_SAOTCC_Continue">Verify</button>';document.querySelector('button').onclick=()=>location.href=OP;};};},OP);
  let codes=0,shown=0;await msSignIn(page,'fake@example.test','fake-password',async()=>{codes++;return '123456';},{authMethod:'push',tickMs:10,maxSteps:20,approvalWaitMs:2000,onApproval:async info=>{if(info)shown++;return info?'code':'';}});assert.equal(page.url(),OP);assert.equal(shown,1);assert.equal(codes,1,'switches explicitly from phone approval to one code request');await page.close();
 }
 {
  const page=await setup('<h1>Approve sign in</h1><span id="idRichContext_DisplaySign">29</span>');const notes=[];let cleared=0;
  await assert.rejects(()=>msSignIn(page,'fake@example.test','fake-password',async()=>'',{authMethod:'push',tickMs:10,maxSteps:5,approvalWaitMs:80,progress:async(stage,note)=>notes.push(stage),onApproval:async info=>{if(!info)cleared++;return 'push';}}),(e)=>{assert(!/Phone approval was not completed/.test(String(e)),'a slow approval no longer fails the run');return /did not finish/.test(String(e));});
  assert(cleared>0,'approval timeout switches to the code path and clears the phone request');assert(notes.includes('code-switch'),'the fallback is announced as a status note');await page.close();
 }
 {const page=await setup('<h1>Sign-in request was denied</h1><a id="signInAnotherWay">Sign in another way</a>');let codes=0;await assert.rejects(()=>msSignIn(page,'fake@example.test','fake-password',async()=>{codes++;return '123456';},{authMethod:'push',tickMs:10,maxSteps:5}),/Phone approval was denied/);assert.equal(codes,0,'denied approval never starts another authentication method');await page.close();}
 console.log('Phone approval passed: visible matching number, no hidden stale number or public-log number, user approval only, code fallback, cleared request and bounded timeout.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
