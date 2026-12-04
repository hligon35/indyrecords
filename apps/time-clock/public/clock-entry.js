// Preview login opens an isolated sample workspace; it never creates a server session.
try{
 const response=await fetch('/api/demo/config',{credentials:'same-origin',cache:'no-store',redirect:'error'});
 if(response.ok){
  const config=await response.json();
  if(config.enabled===true){
   const {openDemo}=await import('./demo-login.js');
   window.irmClockDemo=await openDemo({availabilityChecked:true});
  }else throw Error('PREVIEW_UNAVAILABLE');
 }else if(response.status!==404)throw Error('PREVIEW_UNAVAILABLE');
 await import('./app.js');
}catch{
 document.querySelector('header').hidden=true;
 document.getElementById('account-status').hidden=false;
 document.getElementById('account-status').setAttribute('aria-busy','false');
 document.getElementById('account-heading').textContent='Unable to open Time Clock';
 document.getElementById('account-message').textContent='Reload to retry. If this continues, ask your administrator to check the test deployment settings.';
}
