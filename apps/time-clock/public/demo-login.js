import {createDemoSession} from './demo-data.js';
export async function openDemo({document=globalThis.document,window=globalThis.window,fetch=globalThis.fetch,availabilityChecked=false}={}){
 // A server-controlled preview flag enables this presentation; it grants no API permissions.
 if(!availabilityChecked){
  const response=await fetch('/api/demo/config',{credentials:'same-origin',cache:'no-store',redirect:'error'});
  if(!response.ok||(await response.json()).enabled!==true)throw Error('DEMO_UNAVAILABLE');
 }
 const status=document.getElementById('account-status');status.hidden=true;
 document.getElementById('settings-toggle').hidden=true;
 document.querySelector('header').hidden=true;
 const card=document.createElement('section');card.className='account-status card';
 card.innerHTML='<span class="material-symbols-rounded account-symbol" aria-hidden="true">schedule</span><p class="eyebrow">Indiana Records Managers</p><h2>Sign in to Time Clock</h2><p class="hint">Test workspace · sample data only</p><form id="demo-login"><label for="demo-user">Username</label><input id="demo-user" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required><label for="demo-password">Password</label><input id="demo-password" name="password" type="password" autocomplete="current-password" required><p id="demo-error" role="alert" class="hint"></p><div class="account-actions"><button class="primary" type="submit">Sign in</button></div></form>';
 status.before(card);
 card.querySelector('input').focus();
 return new Promise(resolve=>card.querySelector('form').addEventListener('submit',event=>{
  event.preventDefault();const password=card.querySelector('#demo-password');
  try{
   const session=createDemoSession(card.querySelector('#demo-user').value.trim(),password.value);password.value='';card.remove();document.querySelector('header').hidden=false;
   const banner=document.createElement('aside');banner.className='demo-banner';banner.setAttribute('aria-label','Demo workspace');
   banner.innerHTML='<strong>DEMO · Sample records only</strong><span>Changes reset when you leave.</span><button type="button">Sign out</button>';
   banner.querySelector('button').addEventListener('click',()=>{session.close();window.location.assign('./')});
   document.querySelector('header').after(banner);
   window.addEventListener('pagehide',()=>session.close(),{once:true});
   resolve(session);
  }catch(error){password.value='';card.querySelector('#demo-error').textContent=error.message;password.focus()}
 }));
}
