import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../apps/time-clock/worker.js';
import {timeClockDatabase} from './helpers/time-clock-db.js';
const base='https://clock.example.test';
function setup(t){const db=timeClockDatabase(t);return {...db,env:{DB:db.DB,CLOCK_AUTH_MODE:'password',APP_ENV:'preview',ADP_MODE:'simulated',CLOCK_TESTING_ENABLED:'true',PREVIEW_DISABLE_GEOFENCE:'true',EMAIL_ENABLED:'false'}}}
const request=(path,{cookie='',method='GET',data}={})=>new Request(base+path,{method,headers:{Origin:base,'Content-Type':'application/json',Cookie:cookie,'CF-Connecting-IP':'192.0.2.55'},...(data?{body:JSON.stringify(data)}:{})});
async function login(env,password='test123'){const res=await worker.fetch(request('/api/auth/login',{method:'POST',data:{username:'demo',password}}),env);return {res,cookie:res.headers.get('set-cookie')?.split(';')[0]}}

test('test username login issues a secure server session and creates no attendance fixtures',async t=>{
 const {env,sqlite}=setup(t);const {res,cookie}=await login(env);
 assert.equal(res.status,200);assert.match(res.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM attendance_events').get().n,0);
 const me=await worker.fetch(request('/api/me',{cookie}),env);assert.equal(me.status,200);assert.equal((await me.json()).role,'admin');
 assert.notEqual(sqlite.prepare('SELECT token_hash FROM clock_password_sessions').get().token_hash,cookie.split('=')[1]);
 assert.equal((await worker.fetch(request('/api/me'),env)).status,401);
});

test('two browsers share persistent test punches, survive reload and never contact ADP',async t=>{
 const {env,sqlite}=setup(t);t.mock.method(globalThis,'fetch',()=>{throw Error('ADP must not be called')});
 const first=await login(env),second=await login(env);assert.equal(first.res.status,200);assert.equal(second.res.status,200);
 const sites=await (await worker.fetch(request('/api/sites',{cookie:first.cookie}),env)).json();const worksiteId=sites.sites[0].id;
 const create=await worker.fetch(request('/api/attendance/events',{method:'POST',cookie:first.cookie,data:{type:'IN',worksiteId,requestId:'test-persisted-request-1'}}),env);
 assert.equal(create.status,201);assert.equal((await create.json()).event.provider_state,'SIMULATED');
 const visible=await (await worker.fetch(request('/api/attendance/events',{cookie:second.cookie}),{...env})).json();assert.equal(visible.events.length,1);assert.equal(visible.events[0].event_type,'IN');
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM attendance_events').get().n,1);
 const out=await worker.fetch(request('/api/attendance/events',{method:'POST',cookie:second.cookie,data:{type:'OUT',worksiteId,requestId:'test-persisted-request-2'}}),env);assert.equal(out.status,201);
 assert.equal((await (await worker.fetch(request('/api/attendance/events',{cookie:first.cookie}),env)).json()).events.length,2);
});

test('login preserves previous administrator identity and attendance rows',async t=>{
 const {env,sqlite}=setup(t);
 sqlite.prepare("INSERT INTO employees(id,identity_sub,display_name,role) VALUES('existing','access:old','Existing Tester','admin')").run();
 sqlite.prepare("INSERT INTO attendance_events(id,employee_id,worksite_id,event_type,occurred_at,client_request_id,geofence_result) VALUES('previous','existing','irm-indianapolis-30th','OUT','2026-12-01T18:00:00Z','old-punch','PREVIEW')").run();
 const {cookie,res}=await login(env);assert.equal(res.status,200);
 assert.equal((await (await worker.fetch(request('/api/me',{cookie}),env)).json()).id,'existing');
 assert.equal((await (await worker.fetch(request('/api/attendance/events',{cookie}),env)).json()).events[0].id,'previous');
 assert.equal(sqlite.prepare('SELECT count(*) AS n FROM employees').get().n,1);
});

test('invalid credentials, expired/inactive sessions and logout cannot access records',async t=>{
 const {env,sqlite}=setup(t);assert.equal((await login(env,'wrong')).res.status,401);
 let auth=await login(env);assert.equal(auth.res.status,200);
 const off=await worker.fetch(request('/api/auth/logout',{cookie:auth.cookie,method:'POST'}),env);assert.equal(off.status,200);assert.match(off.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal((await worker.fetch(request('/api/me',{cookie:auth.cookie}),env)).status,401);
 auth=await login(env);sqlite.prepare('UPDATE clock_password_sessions SET expires_ms=0').run();assert.equal((await worker.fetch(request('/api/me',{cookie:auth.cookie}),env)).status,401);
 auth=await login(env);sqlite.prepare('UPDATE clock_password_accounts SET active=0').run();assert.equal((await worker.fetch(request('/api/me',{cookie:auth.cookie}),env)).status,401);
});

test('test login fails closed in production/gateway mode and rejects cross-site login',async t=>{
 const {env}=setup(t);
 for(const change of [{APP_ENV:'production'},{ADP_MODE:'gateway'},{CLOCK_TESTING_ENABLED:'false'}]){
  assert.equal((await login({...env,...change})).res.status,503);
  assert.equal((await worker.fetch(request('/api/me'),{...env,...change})).status,503);
 }
 const cross=new Request(base+'/api/auth/login',{method:'POST',headers:{Origin:'https://evil.example'},body:JSON.stringify({username:'demo',password:'test123'})});
 assert.equal((await worker.fetch(cross,env)).status,403);
});

test('test login attempts are bounded in persistent storage',async t=>{
 const {env}=setup(t);
 for(let i=0;i<10;i++)assert.equal((await login(env,'wrong')).res.status,401);
 assert.equal((await login(env)).res.status,429);
});
