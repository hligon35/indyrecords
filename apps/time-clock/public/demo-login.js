import {createDemoSession} from './demo-data.js';
export async function openDemo({document=globalThis.document,window=globalThis.window,fetch=globalThis.fetch}={}){
 // A server-controlled preview flag enables this presentation; it grants no API permissions.
 const response=await fetch('/api/demo/config',{credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(!response.ok||(await response.json()).enabled!==true)throw Error('DEMO_UNAVAILABLE');
 const status=document.getElementById('account-status');status.hidden=true;
 document.getElementById('settings-toggle').hidden=true;
 const card=document.createElement('section');card.className='account-status card';
 card.innerHTML='<span class="material-symbols-rounded account-symbol" aria-hidden="true">science</span><p class="eyebrow">Owner demo · fictional records</p><h2>Explore IRM Time Clock</h2><p class="hint">Try the clock, timecard, requests and owner settings. Changes stay in this tab and reset when you leave. No employee data or payroll connection is used.</p><form id="demo-login"><label for="demo-user">Username</label><input id="demo-user" autocomplete="off" autocapitalize="none" spellcheck="false" required><label for="demo-password">Password</label><input id="demo-password" type="password" autocomplete="off" required><p id="demo-error" role="alert" class="hint"></p><div class="account-actions"><button class="primary" type="submit">Open demo</button></div></form><p class="hint"><a href="./">Return to employee sign-in</a></p>';
 status.before(card);
 card.querySelector('input').focus();
 return new Promise(resolve=>card.querySelector('form').addEventListener('submit',event=>{
  event.preventDefault();const password=card.querySelector('#demo-password');
  try{
   const session=createDemoSession(card.querySelector('#demo-user').value.trim(),password.value);password.value='';card.remove();
   const banner=document.createElement('aside');banner.className='demo-banner';banner.setAttribute('aria-label','Demo workspace');
   banner.innerHTML='<strong>DEMO · Sample records only</strong><span>Changes reset when you leave.</span><button type="button">Reset / exit demo</button>';
   banner.querySelector('button').addEventListener('click',()=>{session.close();window.location.assign('./?demo=1')});
   document.querySelector('header').after(banner);
   window.addEventListener('pagehide',()=>session.close(),{once:true});
   resolve(session);
  }catch(error){password.value='';card.querySelector('#demo-error').textContent=error.message;password.focus()}
 }));
}
