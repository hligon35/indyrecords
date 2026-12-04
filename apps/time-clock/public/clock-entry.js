// The demo uses the same UI with an isolated, memory-only data adapter.
const demo=new URLSearchParams(window.location.search).get('demo')==='1';
try{
 if(demo){
  const {openDemo}=await import('./demo-login.js');
  window.irmClockDemo=await openDemo();
 }
 await import('./app.js');
}catch{
 document.getElementById('account-status').hidden=false;
 document.getElementById('account-status').setAttribute('aria-busy','false');
 document.getElementById('account-heading').textContent='Unable to open Time Clock';
 document.getElementById('account-message').textContent=demo?'Owner demo is available only on the protected preview. Complete Cloudflare sign-in, then retry.':'Reload the page to reconnect. If this continues, contact your administrator.';
}
