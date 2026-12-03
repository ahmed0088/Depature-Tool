// One device-local GitHub start key for every HotelOps cloud tool.
(function(W,D){
'use strict';
const KEY='ho_gh_start_key_v1',URL='https://api.github.com/repos/ahmed0088/Depature-Tool/actions/workflows?per_page=1';
let saving=false,revision=0;
function get(){let local='',session='';try{local=String(W.localStorage.getItem(KEY)||'').trim();}catch(_){}try{session=String(W.sessionStorage.getItem(KEY)||'').trim();}catch(_){}return local&&local!=='via-server'?local:session&&session!=='via-server'?session:local||session||W.HoGitHubProxy?.placeholder||'';}
function valid(value){return /^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/.test(String(value||'').trim());}
function problem(status,remaining){return status===401?'GitHub refused this key. It may be expired, revoked or copied incorrectly.':status===403&&remaining==='0'?'GitHub’s request limit was reached. Wait before checking again.':[403,404].includes(status)?'This key cannot access Depature-Tool workflows. Choose that repository and Actions: Read and write.':'GitHub could not check the key ('+status+'). Try again.';}
function notify(){revision++;try{W.dispatchEvent(new Event('ho-cloud-key-change'));}catch(_){}status();}
async function verify(value,{server=false}={}){
 const token=String(value||'').trim();if(!valid(token)&&!(server&&token==='via-server'&&W.HoGitHubProxy))throw Error('Paste the complete GitHub key starting with github_pat_ or ghp_.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);let response;
 try{response=await W.fetch(URL,{method:'GET',cache:'no-store',signal:controller.signal,headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+token,'X-GitHub-Api-Version':'2022-11-28'}});}catch(_){throw Error('GitHub could not be reached. Check the connection and try again.');}finally{clearTimeout(timer);}
 if(!response.ok)throw Error(problem(response.status,response.headers?.get?.('x-ratelimit-remaining')));
 let data;try{data=await response.json();}catch(_){throw Error('GitHub did not return a valid workflow response.');}
 if(!data||!Number.isInteger(data.total_count)||!Array.isArray(data.workflows)||data.total_count<1)throw Error('No HotelOps workflows were found for this key. Check its repository access.');
 return {checkedAt:Date.now(),expiresAt:response.headers?.get?.('github-authentication-token-expiration')||''};
}
async function save(value,{guard=()=>true}={}){
 if(saving)throw Error('A key check is already running.');saving=true;const before=get(),started=revision;
 try{
  const token=String(value||'').trim(),checked=await verify(token);
  if(!guard())throw Error('Your HotelOps account changed. The saved key was not changed.');
  if(revision!==started||get()!==before)throw Error('The saved key changed during this check. Check your latest choice again.');
  try{W.localStorage.setItem(KEY,token);}catch(_){throw Error('This browser could not save the key. The previous saved key was kept.');}
  try{W.sessionStorage.removeItem(KEY);}catch(_){}notify();return checked;
 }finally{saving=false;}
}
function remove(){if(saving)throw Error('Wait for the key check to finish.');try{W.localStorage.removeItem(KEY);W.sessionStorage.removeItem(KEY);}catch(_){throw Error('The browser could not remove the saved key.');}notify();}
function status(message='',bad=false){const node=D.getElementById('hoCloudKeyStatus');if(node){node.textContent=message||(get()==='via-server'?'Cloud automation uses the server connection. No device key is needed.':get()?'A key is saved on this device. Check its connection or replace it below.':'No GitHub start key is saved on this device.');node.setAttribute('role',bad?'alert':'status');}}
function settingsHtml(){return '<div class="hs-row hs-col" data-s="cloud automation github key token connection opera scan immigration neorcha guest enrolment enrollment package audit"><span class="hs-txt"><b>GitHub cloud connection</b><small>Automatic server connection for every cloud tool. A personal device key is optional.</small></span><div class="hs-acts"><button class="btn gold" type="button" data-ho-cloud-key="connect">Connect GitHub</button></div><small>Approve GitHub once to save the connection automatically. GitHub may ask you to sign in or verify your account.</small><p id="hoCloudKeyStatus" role="status"></p><label class="hs-txt" for="hoCloudKeyInput">Or paste a GitHub start key</label><input id="hoCloudKeyInput" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="Paste your GitHub start key" style="width:100%;max-width:440px;box-sizing:border-box"><div class="hs-acts" style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn gold sm" type="button" data-ho-cloud-key="save">Save & check</button><button class="btn sm" type="button" data-ho-cloud-key="check">Check saved key</button><button class="btn sm" type="button" data-ho-cloud-key="copy">Copy saved key</button></div><small>Kept on this device only. A replacement is checked before the saved key changes. Workflow access is checked; starting runs also requires Actions: Read and write.</small><details><summary>Need a key or using another device?</summary><p>Already signed in to GitHub on another phone or computer? Create the key there and paste it here. You do not need to sign in to GitHub on this device.</p><ol><li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Create a fine-grained GitHub key</a> while signed in as the repository owner.</li><li>Choose only <b>Depature-Tool</b>.</li><li>Repository permissions: <b>Actions → Read and write</b>.</li><li>Generate the key, copy it and use <b>Save & check</b> above.</li></ol><p>If an earlier key was overwritten, paste that working key again if you still have it, or create a replacement.</p></details><details id="hoGithubProviderSetup" hidden><summary>One-time GitHub sign-in setup · owner</summary><ol><li><a href="https://github.com/settings/applications/new?oauth_application%5Bname%5D=HotelOps%20cloud&amp;oauth_application%5Burl%5D=https%3A%2F%2Fahmed0088.github.io%2FDepature-Tool%2F&amp;oauth_application%5Bcallback_url%5D=https%3A%2F%2Fibis-ops-dubai.firebaseapp.com%2F__%2Fauth%2Fhandler" target="_blank" rel="noopener">Register HotelOps as a GitHub OAuth app</a>.</li><li>In <a href="https://console.firebase.google.com/project/ibis-ops-dubai/authentication/providers" target="_blank" rel="noopener">Firebase Authentication → Sign-in method → GitHub</a>, enable the provider and enter the app’s Client ID and Client secret there.</li><li>Use callback URL <code>https://ibis-ops-dubai.firebaseapp.com/__/auth/handler</code> and authorize <code>ahmed0088.github.io</code> in Firebase Authentication settings.</li><li>Save, then press Connect GitHub above. This setup serves every cloud tool.</li></ol></details></div>';}
function open(){W.showPanel?.('settings');if(typeof W.hoSettingsRender==='function')W.hoSettingsRender();const search=D.getElementById('hsSearch');if(search){search.value='';W.hoSettingsFilter?.('');}D.getElementById('hs-cloud')?.scrollIntoView({block:'start',behavior:'smooth'});D.getElementById('hoCloudKeyInput')?.focus({preventScroll:true});}
D.addEventListener('click',async e=>{
 const button=e.target.closest?.('[data-ho-cloud-key]');if(!button)return;
 if(button.dataset.hoCloudKey==='copy'){try{const key=get();if(key==='via-server')throw Error('The server connection has no device key to copy. Other devices use it automatically.');if(!key)throw Error('No key is saved on this device.');if(!W.navigator.clipboard?.writeText)throw Error('Clipboard access is unavailable on this browser.');await W.navigator.clipboard.writeText(key);status('Saved key copied. Paste it into HotelOps on your other device.');}catch(error){status(error.message,true);}return;}
 const buttons=[...D.querySelectorAll('[data-ho-cloud-key]')],field=D.getElementById('hoCloudKeyInput'),saved=get();buttons.forEach(b=>b.disabled=true);status('Checking GitHub access…');
 try{
  if(button.dataset.hoCloudKey==='connect'){
   if(!W.HoGithubConnect)throw Error('Reload HotelOps to load GitHub sign-in.');
   status('Approve the GitHub sign-in window…');await W.HoGithubConnect.connect();if(field)field.value='';status('GitHub connected. Every cloud tool on this device can use it.');return;
  }
  const replacing=button.dataset.hoCloudKey==='save';
  if(!replacing&&!saved)throw Error('Paste a GitHub key above first.');
  const token=replacing?field.value:saved;
  if(replacing)await save(token);else{await verify(token,{server:true});if(get()!==saved)throw Error('The saved key changed. Check the latest key again.');}
  if(field)field.value='';status(replacing?'Key checked and saved. All cloud tools will use it immediately.':'GitHub workflow access works. Starting runs also requires Actions: Read and write.');
 }catch(error){if(error.needsSetup){const setup=D.getElementById('hoGithubProviderSetup');if(setup){setup.hidden=false;setup.open=true;}}status(error.message+(button.dataset.hoCloudKey==='save'&&saved&&get()===saved?' Your saved key was not changed.':''),true);}finally{buttons.forEach(b=>b.disabled=false);}
});
W.addEventListener('storage',e=>{if(e.key===KEY||e.key===null)notify();});
W.HoCloudKey={get,save,verify,valid,remove,problem,settingsHtml,status,open};
})(window,document);
