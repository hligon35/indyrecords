import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {setImmediate} from 'node:timers/promises';
import {JSDOM} from 'jsdom';
import {createDemoSession} from '../apps/time-clock/public/demo-data.js';
import {openDemo} from '../apps/time-clock/public/demo-login.js';
import worker from '../apps/time-clock/worker.js';

const html=readFileSync(new URL('../apps/time-clock/public/index.html',import.meta.url),'utf8');
const app=new Script(readFileSync(new URL('../apps/time-clock/public/app.js',import.meta.url),'utf8'));
const session=()=>createDemoSession('demo','test123');
const post=data=>({method:'POST',body:JSON.stringify(data)});

test('sample credentials validate and each demo has independent disposable state',async()=>{
 assert.throws(()=>createDemoSession('demo','wrong'));
 assert.throws(()=>createDemoSession('admin','test123'));
 const first=session(),second=session();
 const result=await first.request('/attendance/events',post({type:'IN',worksiteId:'demo-site',requestId:'sample-request-1'}));
 assert.equal(result.event.provider_state,'SIMULATED');
 assert.equal((await first.request('/attendance/events')).events.length,3);
 assert.equal((await second.request('/attendance/events')).events.length,2);
 const clone=await second.request('/attendance/admin/employees');clone.employees[0].display_name='Changed';
 assert.equal((await second.request('/me')).name,'Demo Owner');
 first.close();await assert.rejects(first.request('/me'),/DEMO_SIGN_IN_REQUIRED/);
});

test('sample writes are idempotent and unsupported configuration is refused',async()=>{
 const s=session(),body={type:'IN',worksiteId:'demo-site',requestId:'sample-request-1'};
 const one=await s.request('/attendance/events',post(body));
 const duplicate=await s.request('/attendance/events',post(body));
 assert.equal(one.event.id,duplicate.event.id);
 await assert.rejects(s.request('/attendance/events',post({...body,requestId:'different'})),/INVALID_PUNCH_SEQUENCE/);
 await assert.rejects(s.request('/attendance/admin/rate',post({hourlyCents:100})),/view-only/);
 await assert.rejects(s.request('/anything-real'),/unavailable/);
});

test('demo availability needs all preview flags and never touches the employee database',async()=>{
 const DB=new Proxy({},{get(){throw Error('Demo config must not touch D1')}});
 const base={DB,APP_ENV:'preview',ADP_MODE:'simulated',CLOCK_TESTING_ENABLED:'true'};
 const req=()=>new Request('https://clock.example.test/api/demo/config');
 assert.deepEqual(await (await worker.fetch(req(),base)).json(),{enabled:true,fictional:true});
 for(const change of [{APP_ENV:'production'},{ADP_MODE:'gateway'},{CLOCK_TESTING_ENABLED:'false'}]){
  assert.equal((await worker.fetch(req(),{...base,...change})).status,404);
 }
 const real=await worker.fetch(new Request('https://clock.example.test/api/me'),{...base,DB:{}});
 assert.equal(real.status,503);assert.equal((await real.json()).error,'ACCESS_CONFIGURATION_REQUIRED');
 const credential=await worker.fetch(new Request('https://clock.example.test/api/me',{headers:{Authorization:'Basic '+btoa('demo:test123')}}),{...base,ACCESS_ISSUER:'https://example.cloudflareaccess.com',ACCESS_AUDIENCE:'sample-audience'});
 assert.equal(credential.status,401);assert.equal((await credential.json()).error,'ACCESS_TOKEN_NOT_FORWARDED');
});

test('demo login checks preview availability and clears invalid and accepted passwords',async t=>{
 const dom=new JSDOM(html,{url:'https://clock.example.test/?demo=1'});t.after(()=>dom.window.close());
 const promise=openDemo({document:dom.window.document,window:dom.window,fetch:async(url,options)=>{
  assert.equal(url,'/api/demo/config');assert.equal(options.redirect,'error');return Response.json({enabled:true});
 }});
 await setImmediate();const get=id=>dom.window.document.getElementById(id);
 get('demo-user').value='demo';get('demo-password').value='wrong';
 get('demo-login').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 assert.equal(get('demo-password').value,'');assert.match(get('demo-error').textContent,/demo username/);
 get('demo-password').value='test123';get('demo-login').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 const s=await promise;assert.equal((await s.request('/me')).name,'Demo Owner');
 assert.equal(get('sample-login').hidden,true);assert.match(dom.window.document.querySelector('.demo-banner').textContent,/Sample records/);
 dom.window.dispatchEvent(new dom.window.Event('pagehide'));await assert.rejects(s.request('/me'),/DEMO_SIGN_IN_REQUIRED/);
 await assert.rejects(openDemo({fetch:async()=>Response.json({enabled:false})}),/DEMO_UNAVAILABLE/);
});

test('shared demo UI reads and writes only sample data, including owner screens',async t=>{
 const dom=new JSDOM(html,{url:'https://clock.example.test/?demo=1',runScripts:'outside-only',pretendToBeVisual:true});t.after(()=>dom.window.close());
 const window=dom.window;window.scrollTo=()=>{};
 let network=0;window.fetch=()=>{network++;throw Error('Demo must not call employee APIs')};
 window.irmClockDemo=session();
 app.runInContext(dom.getInternalVMContext());await setImmediate();
 const get=id=>window.document.getElementById(id);
 assert.equal(get('app').hidden,false);assert.equal(get('admin').hidden,false);assert.match(get('employee-list').textContent,/Alex Sample/);
 assert.match(get('site').textContent,/Sample/);
 window.document.querySelector('[data-screen="timecard"]').click();await setImmediate();assert.match(get('timecard-summary').textContent,/8.00/);
 window.document.querySelector('[data-screen="clock"]').click();
 window.document.querySelector('[data-attendance="IN"]').click();await setImmediate();get('punch-dialog-confirm').click();await setImmediate();
 assert.equal((await window.irmClockDemo.request('/attendance/events')).events.length,3);
 get('attendance-report').open=true;get('attendance-report').dispatchEvent(new window.Event('toggle'));await setImmediate();assert.match(get('attendance-report-rows').textContent,/Jordan Sample/);
 assert.equal(network,0);assert.equal(get('offline-requests').hidden,true);assert.equal(window.sessionStorage.length,0);
});

test('demo query without a local session fails closed instead of falling back to real APIs',async t=>{
 const dom=new JSDOM(html,{url:'https://clock.example.test/?demo=1',runScripts:'outside-only'});t.after(()=>dom.window.close());
 let network=0;dom.window.fetch=()=>{network++;throw Error('No real API fallback')};
 app.runInContext(dom.getInternalVMContext());await setImmediate();
 assert.equal(network,0);assert.equal(dom.window.document.getElementById('app').hidden,true);
});

test('fake-data-only mode blocks all employee APIs and scheduled side effects even with invalid preview flags',async()=>{
 const env={CLOCK_FAKE_DATA_ONLY:'true',APP_ENV:'preview',ADP_MODE:'simulated',CLOCK_TESTING_ENABLED:'true',DB:new Proxy({},{get(){throw Error('Employee database must not be touched')}})};
 for(const path of ['/api/me','/api/sites','/api/attendance/events','/api/attendance/admin/employees']){
  const response=await worker.fetch(new Request('https://clock.example.test'+path),env);
  assert.equal(response.status,403);assert.equal((await response.json()).error,'FAKE_DATA_ONLY_PREVIEW');
 }
 await worker.scheduled({scheduledTime:Date.now()},env,{waitUntil(){throw Error('No scheduled jobs may run')}});
 const response=await worker.fetch(new Request('https://clock.example.test/api/demo/config'),{...env,ADP_MODE:'gateway'});
 assert.equal(response.status,503);assert.equal((await response.json()).error,'TEST_CONFIGURATION_REQUIRED');
});

test('default username login needs no email or Cloudflare session and opens sample UI without a query string',async t=>{
 const dom=new JSDOM(html,{url:'https://clock.example.test/',runScripts:'outside-only',pretendToBeVisual:true});t.after(()=>dom.window.close());
 const window=dom.window;window.scrollTo=()=>{};const get=id=>window.document.getElementById(id);
 const pending=openDemo({document:window.document,window,fetch:async()=>Response.json({enabled:true})});await setImmediate();
 assert.equal(get('demo-user').getAttribute('name'),'username');assert.equal(window.document.querySelector('input[type="email"]')?.closest('#demo-login'),null);
 assert.equal(window.document.querySelector('header').hidden,true);
 get('demo-user').value='demo';get('demo-password').value='test123';get('demo-login').dispatchEvent(new window.Event('submit',{cancelable:true}));
 window.irmClockDemo=await pending;
 window.fetch=()=>{throw Error('No real API calls after test login')};
 app.runInContext(dom.getInternalVMContext());await setImmediate();
 assert.equal(get('app').hidden,false);assert.equal(get('admin').hidden,false);assert.equal(window.document.querySelector('header').hidden,false);
});
