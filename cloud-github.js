// GitHub approval through a separate Firebase Auth instance; HotelOps stays signed in.
(function(W){
'use strict';
let connecting=false;
function authMessage(error){
 return ({'auth/operation-not-allowed':'GitHub sign-in needs a one-time setup in Firebase Authentication. Open the setup instructions below.','auth/unauthorized-domain':'Add ahmed0088.github.io to Firebase Authentication → Settings → Authorized domains, then connect again.','auth/popup-blocked':'Allow the GitHub sign-in popup, then press Connect GitHub again.','auth/popup-closed-by-user':'GitHub sign-in was closed. Your saved key was kept.','auth/cancelled-popup-request':'Another GitHub sign-in is already open.','auth/network-request-failed':'GitHub sign-in could not connect. Check the connection and try again.'})[error?.code]||error?.message||'GitHub sign-in could not finish. Your saved key was kept.';
}
async function connect(){
 if(connecting)throw Error('GitHub sign-in is already open.');connecting=true;
 let secondary;
 try{
  const fb=W.firebase,main=fb?.auth?.().currentUser;if(!main)throw Error('Sign in to HotelOps before connecting GitHub.');
  if(!fb.auth.GithubAuthProvider||!W.HoCloudKey)throw Error('Reload HotelOps to load GitHub sign-in.');
  const app=fb.apps.find(a=>a.name==='hotelops-github-cloud')||fb.initializeApp(fb.app().options,'hotelops-github-cloud');secondary=app.auth();
  await secondary.setPersistence(fb.auth.Auth.Persistence.NONE);
  const provider=new fb.auth.GithubAuthProvider();provider.addScope('public_repo');provider.setCustomParameters({allow_signup:'false'});
  let token='';try{const result=await secondary.signInWithPopup(provider);token=result.credential?.accessToken||'';}catch(error){if(['auth/account-exists-with-different-credential','auth/credential-already-in-use'].includes(error.code)&&error.credential?.providerId==='github.com')token=error.credential.accessToken||'';else throw error;}
  if(!token)throw Error('GitHub did not return a connection token. Connect again.');
  const sameUser=()=>fb.auth().currentUser?.uid===main.uid;
  if(!sameUser())throw Error('Your HotelOps account changed. Sign in again before connecting GitHub.');
  return await W.HoCloudKey.save(token,{guard:sameUser});
 }catch(error){const issue=Error(authMessage(error));issue.needsSetup=['auth/operation-not-allowed','auth/unauthorized-domain'].includes(error.code);throw issue;}
 finally{if(secondary)await secondary.signOut().catch(()=>{});connecting=false;}
}
W.HoGithubConnect={connect,authMessage};
})(window);
