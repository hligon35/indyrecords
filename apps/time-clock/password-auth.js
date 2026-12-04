// Temporary shared test login. Production password mode fails closed.
const COOKIE='__Host-irm_clock_session';
const SALT='3a3e8616c473be800deb3a453f66da1d';
const HASH='ef2b4ed501735a6ef72f14083ec85dbe0323247f67203b1cfb0716d36e5032a6';
export const authSchema=[
 `CREATE TABLE IF NOT EXISTS clock_password_accounts(username TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),salt TEXT NOT NULL,password_hash TEXT NOT NULL,iterations INTEGER NOT NULL,active INTEGER NOT NULL DEFAULT 1)`,
 `CREATE TABLE IF NOT EXISTS clock_password_sessions(token_hash TEXT PRIMARY KEY,username TEXT NOT NULL REFERENCES clock_password_accounts(username),expires_ms INTEGER NOT NULL)`,
 `CREATE TABLE IF NOT EXISTS clock_login_attempts(key_hash TEXT PRIMARY KEY,attempts INTEGER NOT NULL,reset_ms INTEGER NOT NULL)`
];
const initialized=new WeakMap();
export const passwordMode=env=>env.CLOCK_AUTH_MODE==='password';
export const testLoginEnabled=env=>passwordMode(env)&&env.APP_ENV==='preview'&&env.ADP_MODE==='simulated'&&env.CLOCK_TESTING_ENABLED==='true';
const json=(data,status=200,headers={})=>Response.json(data,{status,headers:{'cache-control':'no-store',...headers}});
const hex=value=>[...new Uint8Array(value)].map(n=>n.toString(16).padStart(2,'0')).join('');
const bytes=value=>Uint8Array.from(value.match(/../g)||[],b=>parseInt(b,16));
const digest=async value=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)));
const equal=(a,b)=>{if(a.length!==b.length)return false;let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0};
const cookie=value=>`${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${value?43200:0}`;
function sessionToken(request){const values=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));return values.length===1&&/^[a-f0-9]{64}$/.test(values[0].slice(COOKIE.length+1))?values[0].slice(COOKIE.length+1):null}
async function initialize(DB){
 if(!initialized.has(DB)){
  const promise=(async()=>{
   await DB.batch(authSchema.map(sql=>DB.prepare(sql)));
   // Reuse the sole active administrator, preserving the original test-punch owner.
   // With multiple administrators create a separate shared test identity instead.
   await DB.prepare(`INSERT OR IGNORE INTO employees(id,identity_sub,display_name,role,active)
    SELECT 'clock-test-user','password:demo','Test User','admin',1
    WHERE NOT EXISTS(SELECT 1 FROM clock_password_accounts WHERE username='demo') AND (SELECT COUNT(*) FROM employees WHERE role='admin' AND active=1)<>1`).run();
   await DB.prepare(`INSERT OR IGNORE INTO clock_password_accounts(username,employee_id,salt,password_hash,iterations)
    SELECT 'demo',id,?,?,100000 FROM employees WHERE role='admin' AND active=1
    ORDER BY CASE WHEN id='clock-test-user' THEN 0 ELSE 1 END,id LIMIT 1`).bind(SALT,HASH).run();
   await DB.prepare(`INSERT OR IGNORE INTO assignments(employee_id,worksite_id)
    SELECT a.employee_id,s.id FROM clock_password_accounts a JOIN worksites s ON s.enabled=1
    WHERE a.username='demo' AND NOT EXISTS(SELECT 1 FROM assignments old WHERE old.employee_id=a.employee_id)` ).run();
  })();initialized.set(DB,promise);promise.catch(()=>initialized.delete(DB));
 }
 return initialized.get(DB);
}
export async function passwordEmployee(request,env){
 const token=sessionToken(request);if(!token)return null;
 try{
  return await env.DB.prepare(`SELECT e.* FROM clock_password_sessions s JOIN clock_password_accounts a ON a.username=s.username
   JOIN employees e ON e.id=a.employee_id WHERE s.token_hash=? AND s.expires_ms>? AND a.active=1 AND e.active=1`)
   .bind(await digest(token),Date.now()).first();
 }catch{return null}
}
export async function passwordAuthRoute(request,env,path){
 if(!testLoginEnabled(env))return json({error:'TEST_LOGIN_CONFIGURATION_REQUIRED'},503);
 if(!env.DB)return json({error:'DATABASE_NOT_CONFIGURED'},503);
 if(path==='/api/auth/logout'&&request.method==='POST'){
  const token=sessionToken(request);if(token)await env.DB.prepare('DELETE FROM clock_password_sessions WHERE token_hash=?').bind(await digest(token)).run();
  return json({ok:true},200,{'set-cookie':cookie('')});
 }
 if(path!=='/api/auth/login'||request.method!=='POST')return json({error:'NOT_FOUND'},404);
 let data;
 try{const raw=await request.text();if(raw.length>2048)throw Error();data=JSON.parse(raw)}catch{return json({error:'INVALID_LOGIN'},400)}
 if(typeof data.username!=='string'||typeof data.password!=='string'||data.username.length>80||data.password.length>200)return json({error:'INVALID_LOGIN'},400);
 await initialize(env.DB);
 const key=await digest('clock-login:'+request.headers.get('CF-Connecting-IP'));
 const now=Date.now();
 await env.DB.prepare(`INSERT INTO clock_login_attempts(key_hash,attempts,reset_ms) VALUES(?,1,?) ON CONFLICT(key_hash) DO UPDATE SET
  attempts=CASE WHEN reset_ms<=? THEN 1 ELSE attempts+1 END,reset_ms=CASE WHEN reset_ms<=? THEN excluded.reset_ms ELSE reset_ms END`).bind(key,now+900000,now,now).run();
 const attempt=await env.DB.prepare('SELECT attempts FROM clock_login_attempts WHERE key_hash=?').bind(key).first();
 if(attempt.attempts>10)return json({error:'LOGIN_RATE_LIMITED'},429,{'retry-after':'900'});
 const account=await env.DB.prepare(`SELECT a.* FROM clock_password_accounts a JOIN employees e ON e.id=a.employee_id
  WHERE a.username=? AND a.active=1 AND e.active=1`).bind(data.username.trim().toLowerCase()).first();
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(data.password),'PBKDF2',false,['deriveBits']);
 const actual=hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:bytes(account?.salt||SALT),iterations:account?.iterations||100000,hash:'SHA-256'},material,256));
 if(!account||!equal(actual,account.password_hash))return json({error:'INVALID_CREDENTIALS'},401);
 const token=hex(crypto.getRandomValues(new Uint8Array(32)));
 await env.DB.batch([
  env.DB.prepare('DELETE FROM clock_password_sessions WHERE expires_ms<=?').bind(now),
  env.DB.prepare('INSERT INTO clock_password_sessions(token_hash,username,expires_ms) VALUES(?,?,?)').bind(await digest(token),account.username,now+43200000)
 ]);
 return json({ok:true},200,{'set-cookie':cookie(token)});
}
