'use strict';
// Normal password/code sign-in only. A cloud browser has no local passkey device.
const NO_PASSKEY = `(()=>{try{Object.defineProperty(window,'PublicKeyCredential',{value:undefined,configurable:true});}catch(_){}try{const c=navigator.credentials;if(c&&c.get){const get=c.get.bind(c);Object.defineProperty(c,'get',{value:options=>options&&options.publicKey?Promise.reject(new DOMException('Use another sign-in method on this cloud computer','NotAllowedError')):get(options),configurable:true});}}catch(_){}})();`;
function accountRejection(text,id){
 const prefix='Microsoft rejected the account sign-in. ';
 if(/enter a valid (email|e-mail)|valid email address|username.*invalid|invalid.*username/i.test(text))return prefix+'The Microsoft email field was empty or invalid. No authentication code was requested.';
 if(/AADSTS50034|does not exist|couldn.t find.*account|can.t find.*account|account.*not.*found/i.test(text))return prefix+'Microsoft could not find this work account. Check OPERA_USER against the Microsoft/Accor sign-in email.';
 if(/AADSTS50053|account.*lock|locked.*account|too many.*(attempt|password)|temporarily.*blocked/i.test(text))return prefix+'Microsoft reports that the account is locked or temporarily blocked. Stop retries and use your organisation’s account recovery.';
 if(/password.*expir|expir.*password|must.*change.*password|update.*password/i.test(text))return prefix+'Microsoft requires a password change. Complete it through your organisation before another cloud run.';
 if(/conditional access|access.*blocked|organisation.*policy|organization.*policy|AADSTS5300[013]/i.test(text))return prefix+'Microsoft blocked this cloud sign-in under an account or device policy. Your organisation must allow the supported sign-in method.';
 if(/incorrect.*password|password.*incorrect|wrong.*password|password.*wrong|user(name| id).*password.*incorrect/i.test(text))return prefix+'Microsoft did not accept the saved credentials. Check OPERA_USER and OPERA_PASS in GitHub Secrets. This stopped before an authentication code was requested.';
 return prefix+'Check the Microsoft/Accor credentials or account policy. A cashier PIN cannot be used here.';
}
async function msSignIn(page,user,pass,getCode,{progress=async()=>{},tickMs=500,maxSteps=90,authMethod='code',onApproval=async()=>'',approvalWaitMs=300000}={}){
 const visible=async selector=>{const all=page.locator(selector);for(let i=0,n=Math.min(await all.count().catch(()=>0),40);i<n;i++){const e=all.nth(i);if(await e.isVisible().catch(()=>false))return e;}return null;};
 const field=async(selector,password=false)=>{const all=page.locator(selector);for(let i=0,n=Math.min(await all.count().catch(()=>0),40);i<n;i++){const e=all.nth(i);if(!await e.isVisible().catch(()=>false))continue;const allowed=await e.evaluate(e=>e.tagName==='INPUT'&&!e.disabled&&!e.readOnly&&e.type!=='hidden'&&!e.closest('[hidden],[aria-hidden="true"]')).catch(()=>false);if(!allowed)continue;const type=(await e.getAttribute('type').catch(()=>''))||'text';if(password?type.toLowerCase()==='password':type.toLowerCase()!=='password')return e;}return null;};
 const tap=async el=>{await el.click({timeout:5000});};
 const status=async(stage,note)=>{await progress(stage,note);};
 let usedCode='',codeAttempts=0,codePending=false,passkeySeen=false,cancelCount=0,passwordChoices=0,previous='',switchMissed=false,method=authMethod==='push'?'push':'code',approvalStarted=0;const repeats=new Map();
 const choose=async(el,kind,note)=>{
  const k=kind+'|'+page.url(),n=(repeats.get(k)||0)+1;repeats.set(k,n);if(n>3)throw Error('Microsoft is repeating the '+kind+' screen. Use a password and authenticator-code method for this account, then start again.');
  await status('signin',note);
  try{await tap(el);}catch(error){const advanced=await field('input[name="otc"], #idTxtBx_SAOTCC_OTC')||await field('input[name="passwd"], #i0118',true);if(!advanced)throw error;}
  if(kind==='verification code'||kind==='password choice'){
   const selector=kind==='verification code'?'input[name="otc"],#idTxtBx_SAOTCC_OTC':'input[type="password"],input[name="otc"],#idTxtBx_SAOTCC_OTC';
   try{await page.waitForFunction(selector=>[...document.querySelectorAll(selector)].some(e=>!e.disabled&&!e.readOnly&&e.type!=='hidden'&&!e.closest('[hidden],[aria-hidden="true"]')&&e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'),selector,{timeout:15000});}
   catch(_){throw Error('Microsoft did not open the selected '+kind+' screen. Start again if the provider is available; no second method request was sent.');}
  }else await el.waitFor({state:'hidden',timeout:5000}).catch(()=>{});
 };

 const passwordSelector='#idA_PWD_SwitchToPassword, [data-value="Password"], button:text-matches("^(Use (your |a |my )?password( instead)?|Sign in with (your |a |my )?password( instead)?|Password)$", "i"), a:text-matches("^(Use (your |a |my )?password( instead)?|Sign in with (your |a |my )?password( instead)?|Password)$", "i"), [role="button"]:text-matches("^(Use (your |a |my )?password( instead)?|Sign in with (your |a |my )?password( instead)?|Password)$", "i"), [role="link"]:text-matches("^(Use (your |a |my )?password( instead)?|Sign in with (your |a |my )?password( instead)?|Password)$", "i")';
 const otherSelector='#idA_PWD_SwitchToCredPicker, #signInAnotherWay, #idA_SAASTO_TOTP, a:text-matches("sign.in options|other ways to sign in|use another method|sign in another way|I can.t use my Microsoft Authenticator", "i"), button:text-matches("sign.in options|other ways to sign in|use another method|sign in another way", "i"), [role="link"]:text-matches("sign.in options|other ways to sign in|use another method|sign in another way", "i")';
 for(let step=0;step<maxSteps;step++){
  await page.waitForTimeout(tickMs);const url=page.url(),title=await page.title().catch(()=>''),body=await page.locator('body').innerText({timeout:2000}).catch(()=>'');
  let host='';try{host=new URL(url).hostname;}catch(_){}
  if(/(^|\.)oraclecloud\.com$/i.test(host)&&!/login|signin|sso|idcs/i.test(url)&&await visible('a[id*="ode_pg_sdbr_"], [id*="pt1:"]')){await onApproval(null);await status('signed-in','Signed in to Opera; checking the In House page');return true;}
  let codeRejected=false;const error=await visible('#passwordError, #usernameError, #idDiv_SAOTCC_Error');if(error){const text=(await error.innerText().catch(()=>'')).trim();if(text){if((await error.getAttribute('id').catch(()=>''))!=='idDiv_SAOTCC_Error'&&!/code|verification/i.test(text))throw Error(accountRejection(text,await error.getAttribute('id').catch(()=>'')));codeRejected=true;if(codeAttempts>=3)throw Error('Microsoft rejected three authentication codes. Start again with a fresh code.');}}
  let e=await field('input[name="loginfmt"], #i0116');if(e){if(passkeySeen&&(e=await visible(otherSelector))){await choose(e,'sign-in options','Opening the available Microsoft sign-in methods');previous='';continue;}e=await field('input[name="loginfmt"], #i0116');const k='email|'+url;if(previous===k)continue;previous=k;await status('email','Entering the Opera account email securely');await e.fill(user);const b=await visible('#idSIButton9, input[type="submit"], button[type="submit"]');if(b)await tap(b);else await e.press('Enter');continue;}
  e=await field('input[name="passwd"], #i0118',true);if(e){const k='password|'+url;if(previous===k)continue;previous=k;await status('password','Entering the Opera account password securely');await e.fill(pass);const b=await visible('#idSIButton9, input[type="submit"], button[type="submit"]');if(b)await tap(b);else await e.press('Enter');continue;}
  e=await field('input[name="otc"], #idTxtBx_SAOTCC_OTC');if(e){if(codePending&&!codeRejected)continue;if(codeAttempts>=3)throw Error('The authenticator code was not accepted. Start again with a fresh code.');await onApproval(null);await status('code','Waiting for your authenticator code in HotelOps');const code=await getCode(usedCode);if(!/^\d{6}$/.test(String(code||''))||code===usedCode)throw Error('No current authentication code arrived before the waiting window ended. Start again and enter the latest six-digit code when requested.');usedCode=code;codeAttempts++;codePending=true;await status('code-submit','Code sent; waiting for Microsoft to confirm sign-in');await e.fill(code);const b=await visible('#idSubmit_SAOTCC_Continue, #idSIButton9');if(b)await tap(b);else await e.press('Enter');previous='';continue;}
  codePending=false;
  if(method==='push'&&/you(?:.ve| have) denied|sign.in request was denied|request (?:was )?denied|authentication denied/i.test(body))throw Error('Phone approval was denied. Start a fresh run only when you intend to sign in.');
  if(method==='push'){
   const option=await visible('[data-value="PhoneAppNotification"], button:text-matches("^Approve (a |the )?request (on|in) (my |your )?(Microsoft )?Authenticator app$","i"), a:text-matches("^Approve (a |the )?request (on|in) (my |your )?(Microsoft )?Authenticator app$","i")');
   if(option){await choose(option,'phone approval','Choosing approval in Microsoft Authenticator');previous='';continue;}
   const pushFailed=/request (?:wasn.t|was not) sent|couldn.t send.*notification|notification.*failed/i.test(body);
   const active=!pushFailed&&/approve (?:a |the )?(?:sign.in|request)|check (?:your )?(?:phone|authenticator)|enter (?:the )?number shown|we(?:.ve| have) sent.*notification/i.test(body);
   if(active){
    const values=[],display=page.locator('#idRichContext_DisplaySign,#idDiv_SAOTCAS_Number,.displaySign');for(let i=0,n=Math.min(await display.count(),10);i<n;i++)if(await display.nth(i).isVisible())values.push((await display.nth(i).innerText()).trim());const numbers=[...new Set(values.filter(s=>/^\d{1,3}$/.test(s)))],number=numbers.length===1?numbers[0]:'';
    if(!approvalStarted){approvalStarted=Date.now();await status('approval','Waiting for approval in Microsoft Authenticator');}
    if(Date.now()-approvalStarted>=approvalWaitMs){const other=await visible(otherSelector),direct=await visible('[data-value="PhoneAppOTP"], button:text-matches("^Use a verification code$", "i"), a:text-matches("^Use a verification code$", "i")');if(!other&&!direct)throw Error('Phone approval was not completed in time. Approve the request in Microsoft Authenticator when it arrives, then start a fresh run.');method='code';approvalStarted=0;await onApproval(null);await status('code-switch','Phone approval took too long; switching to the six-digit code');if(other)await choose(other,'sign-in options','Opening the available Microsoft verification methods');else await choose(direct,'verification code','Choosing an authenticator verification code');previous='';continue;}
    const choice=await onApproval({number,expiresAt:approvalStarted+approvalWaitMs});
    if(choice==='code'){method='code';approvalStarted=0;await onApproval(null);await status('code-switch','Switching to the six-digit code screen');const other=await visible(otherSelector);if(other)await choose(other,'sign-in options','Opening the available Microsoft verification methods');else{const direct=await visible('[data-value="PhoneAppOTP"], button:text-matches("^Use a verification code$", "i"), a:text-matches("^Use a verification code$", "i")');if(direct)await choose(direct,'verification code','Choosing an authenticator verification code');else if(!switchMissed){switchMissed=true;await status('code-switch','No switch link on this screen; watching the next screens for the code option');}}previous='';continue;}
    step--;continue; // Bounded by approvalWaitMs, not by the shorter navigation-step allowance.
   }
  }
  const passkey=/face,? fingerprint|passkey|security key|windows hello/i.test(title+' '+body);if(passkey)passkeySeen=true;
  { // Microsoft can offer password fallback on a failed push request without a passkey heading.
   e=await visible(passwordSelector);if(e){if(++passwordChoices>4)throw Error('Microsoft keeps returning to password-method selection. A working password/code method is required for cloud automation.');await choose(e,'password choice','Choosing password sign-in offered by Microsoft');previous='';continue;}
  }
  if(passkey){e=await visible(otherSelector);if(e){await choose(e,'sign-in options','Opening Microsoft sign-in options');previous='';continue;}e=await visible('button:text-matches("^Cancel$", "i"), input[value="Cancel"], #idBtn_Back');if(e){if(cancelCount++>=1)throw Error('Microsoft requires a device passkey and exposes no working password option. The cloud computer cannot answer that prompt. Choose a supported sign-in method for this account.');await status('passkey','Closing the unsupported device-passkey prompt once');await tap(e);previous='';continue;}}

  e=await visible('[data-value="PhoneAppOTP"], button:text-matches("^Use a verification code$", "i"), a:text-matches("^Use a verification code$", "i")');if(e){await choose(e,'verification code','Choosing an authenticator verification code');previous='';continue;}
  e=await visible(otherSelector);if(e){await choose(e,'sign-in options','Opening the available Microsoft verification methods');previous='';continue;}
  if(/stay signed in/i.test(title+' '+body)||await visible('#KmsiCheckboxField, #KmsiDescription')){e=await visible('#idBtn_Back, button:text-matches("^No$", "i")');if(e){await choose(e,'stay signed in','Finishing Microsoft sign-in without remembering this cloud computer');previous='';continue;}}
  e=await visible('button:text-matches("^Sign in with Microsoft$", "i"), a:text-matches("^Sign in with Microsoft$", "i"), button:text-matches("^Microsoft$", "i")');if(e){await choose(e,'Microsoft sign-in','Opening Microsoft sign-in');previous='';continue;}
 }
 const labels=(await page.locator('button, [role="button"]').allTextContents().catch(()=>[])).map(x=>x.replace(/\s+/g,' ').trim()).filter(Boolean).slice(0,6).join(' | ');
 throw Error('Microsoft sign-in did not finish. Last page: '+String(await page.title().catch(()=>'Unknown')).slice(0,70)+'; buttons: '+labels.slice(0,160)+'. Use the authentication code prompt in HotelOps or check the account sign-in method.');
}
module.exports={NO_PASSKEY,msSignIn,accountRejection};
