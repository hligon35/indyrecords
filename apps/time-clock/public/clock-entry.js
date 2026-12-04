// Rendered HTML contains the form, even if a startup request/module cannot finish.
export async function startClock({document=globalThis.document,window=globalThis.window,fetch=globalThis.fetch,loadModule=path=>import(path),timeoutMs=10000}={}){
 const retry=document.getElementById('login-retry');
 retry.addEventListener('click',()=>window.location.reload());
 const controller=new AbortController();
 async function bounded(operation){
  let timer;
  try{
   return await Promise.race([operation,new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('STARTUP_TIMEOUT'))},timeoutMs)})]);
  }finally{clearTimeout(timer)}
 }
 try{
  const response=await bounded((async()=>{
   const result=await fetch('/api/demo/config',{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
   return {status:result.status,ok:result.ok,config:result.ok?await result.json():null};
  })());
  if(response.ok&&response.config?.enabled===true){
   const {openDemo}=await bounded(loadModule('./demo-login.js?v=login-startup-2'));
   window.irmClockDemo=await openDemo({document,window,fetch,availabilityChecked:true});
  }else if(response.status===404){
   document.getElementById('sample-login').hidden=true;
   document.getElementById('account-status').hidden=false;
   document.querySelector('header').hidden=false;
  }else throw Error('PREVIEW_UNAVAILABLE');
  await bounded(loadModule('./app.js'));
 }catch{
  document.querySelector('header').hidden=true;
  const login=document.getElementById('sample-login');
  login.hidden=false;
  document.getElementById('account-status').hidden=true;
  document.getElementById('login-loading').hidden=true;
  document.getElementById('demo-submit').disabled=true;
  document.getElementById('demo-error').textContent='Sign-in could not finish loading. Check your connection, then select Retry loading.';
  retry.hidden=false;
 }
}
if(typeof document!=='undefined')startClock();
