import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import {setImmediate} from 'node:timers/promises';
import {JSDOM} from 'jsdom';
import {startClock} from '../apps/time-clock/public/clock-entry.js';
import {openDemo} from '../apps/time-clock/public/demo-login.js';
const html=readFileSync(new URL('../apps/time-clock/public/index.html',import.meta.url),'utf8');
const app=new Script(readFileSync(new URL('../apps/time-clock/public/app.js',import.meta.url),'utf8'));
function browser(t){const dom=new JSDOM(html,{url:'https://clock.example.test/',runScripts:'outside-only'});t.after(()=>dom.window.close());return {window:dom.window,document:dom.window.document,context:dom.getInternalVMContext()}}
const pending=()=>new Promise(()=>{});

test('username/password form exists before any startup network or module completes',t=>{
 const {document}=browser(t);
 assert.equal(document.getElementById('sample-login').hidden,false);
 assert.equal(document.getElementById('account-status').hidden,true);
 assert.equal(document.getElementById('demo-user').getAttribute('name'),'username');
 assert.equal(document.getElementById('demo-password').type,'password');
 assert.equal(document.getElementById('demo-submit').disabled,true);
});

test('a stalled config response times out with an enabled retry and no API/UI fallback',async t=>{
 const env=browser(t);let signal,imports=0;
 await startClock({...env,timeoutMs:10,fetch:(path,options)=>{signal=options.signal;return pending()},loadModule:()=>{imports++;return pending()}});
 assert.equal(signal.aborted,true);assert.equal(imports,0);
 assert.equal(env.document.getElementById('login-retry').hidden,false);
 assert.match(env.document.getElementById('demo-error').textContent,/Retry loading/);
 assert.equal(env.document.getElementById('login-loading').hidden,true);
});

test('a stalled config body also times out',async t=>{
 const env=browser(t);
 await startClock({...env,timeoutMs:10,fetch:async()=>({ok:true,status:200,json:pending})});
 assert.equal(env.document.getElementById('login-retry').hidden,false);
 assert.equal(env.document.getElementById('demo-submit').disabled,true);
});

test('a stalled login module times out instead of leaving Connecting on screen',async t=>{
 const env=browser(t);
 await startClock({...env,timeoutMs:10,fetch:async()=>Response.json({enabled:true}),loadModule:pending});
 assert.equal(env.document.getElementById('sample-login').hidden,false);
 assert.equal(env.document.getElementById('login-retry').hidden,false);
 assert.equal(env.document.getElementById('account-status').hidden,true);
});

test('actual startup loads the username form and sample app without holding DOM readiness on login',async t=>{
 const env=browser(t);let network=0;
 const boot=startClock({...env,fetch:async()=>{network++;return Response.json({enabled:true})},loadModule:async path=>{
  if(path.startsWith('./demo-login.js'))return {openDemo};
  assert.equal(path,'./app.js');env.window.fetch=()=>{throw Error('No employee API requests')};app.runInContext(env.context);
 }});
 await setImmediate();
 assert.equal(env.document.getElementById('demo-submit').disabled,false);
 assert.equal(env.document.getElementById('login-loading').hidden,true);
 env.document.getElementById('demo-user').value='demo';env.document.getElementById('demo-password').value='test123';
 env.document.getElementById('demo-login').dispatchEvent(new env.window.Event('submit',{cancelable:true}));
 await boot;
 assert.equal(network,1);
 await setImmediate();
 assert.ok(env.window.irmClockDemo);
 assert.equal(env.document.getElementById('app').hidden,false);
 assert.equal(env.document.getElementById('sample-login').hidden,true);
});
