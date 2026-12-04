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
 const card=document.getElementById('sample-login');
 if(!card)throw Error('LOGIN_FORM_MISSING');
 card.hidden=false;
 card.querySelector('#demo-submit').disabled=false;
 card.querySelector('#login-loading').hidden=true;
 card.querySelector('#login-retry').hidden=true;
 card.querySelector('input').focus();
 return new Promise(resolve=>card.querySelector('form').addEventListener('submit',event=>{
  event.preventDefault();const password=card.querySelector('#demo-password');
  try{
   const session=createDemoSession(card.querySelector('#demo-user').value.trim(),password.value);password.value='';card.hidden=true;document.querySelector('header').hidden=false;
   const banner=document.createElement('aside');banner.className='demo-banner';banner.setAttribute('aria-label','Demo workspace');
   banner.innerHTML='<strong>DEMO · Sample records only</strong><span>Changes reset when you leave.</span><button type="button">Sign out</button>';
   banner.querySelector('button').addEventListener('click',()=>{session.close();window.location.assign('./')});
   document.querySelector('header').after(banner);
   window.addEventListener('pagehide',()=>session.close(),{once:true});
   resolve(session);
  }catch(error){password.value='';card.querySelector('#demo-error').textContent=error.message;password.focus()}
 }));
}
