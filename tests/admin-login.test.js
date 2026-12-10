import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import admin from '../api/admin.js';
import {totp,session,sessionSeconds,authed,hmac} from '../lib/core.js';
const origin='https://lg-noeun-wedding.vercel.app';
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},end(v){this.data=JSON.parse(v)}});
async function call(body,cookie=''){const r=response();await admin({method:'POST',headers:{origin,cookie,'x-vercel-forwarded-for':'203.0.113.1'},body},r);return r;}
test('login guard one call, replay blocked, cookie lifetime opt-in, session check local, list audited once',async()=>{
 const salt=crypto.randomBytes(16),pw='test-password',secret='GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
 Object.assign(process.env,{APP_URL:origin,GAS_WEB_APP_URL:'https://script.google.com/macros/s/test-id/exec',GAS_SHARED_SECRET:'mock',SESSION_SECRET:'a'.repeat(96),ADMIN_PASSWORD_HASH:salt.toString('hex')+':'+crypto.scryptSync(pw,salt,32).toString('hex'),ADMIN_TOTP_SECRET:secret});
 let actions=[],used=new Set();const saved=globalThis.fetch;
 globalThis.fetch=async(u,o)=>{const q=JSON.parse(o.body);actions.push(q.action);let data;if(q.action==='login-guard'){assert.match(q.ipKey,/^[a-f0-9]{64}$/);assert.match(q.globalKey,/^[a-f0-9]{64}$/);data=!q.otpKey?'invalid':used.has(q.otpKey)?'limited':'ok';if(data==='ok')used.add(q.otpKey);}else if(q.action==='list'){assert.equal(q.auditAccess,true);data={list:[],unreviewed:0,overdue:0};}else throw Error(q.action);return new Response(JSON.stringify({ok:true,data}));};
 try{const code=totp(secret,Math.floor(Date.now()/30000));assert.equal((await call({action:'session'})).code,401);assert.deepEqual(actions,[]);const invalid=await call({action:'login',password:'wrong',code,remember:true});assert.equal(invalid.code,401);assert.equal(invalid.headers['Set-Cookie'],undefined);const r=await call({action:'login',password:pw,code,remember:true});assert.equal(r.code,200);assert.match(r.headers['Set-Cookie'],/Max-Age=34560000; HttpOnly; Secure; SameSite=Strict/);const cookie=r.headers['Set-Cookie'].split(';')[0];assert(authed({headers:{cookie}}));assert.equal((await call({action:'session'},cookie)).code,200);assert.deepEqual(actions,['login-guard','login-guard']);assert.equal((await call({action:'list'},cookie)).code,200);assert.deepEqual(actions,['login-guard','login-guard','list']);assert.equal((await call({action:'login',password:pw,code})).code,429);used.clear();const short=await call({action:'login',password:pw,code});assert.match(short.headers['Set-Cookie'],/Max-Age=14400;/);const logout=await call({action:'logout'},cookie);assert.match(logout.headers['Set-Cookie'],/Max-Age=0;/);assert.equal(sessionSeconds(false),14400);assert.equal(sessionSeconds(true),34560000);const val=JSON.parse(Buffer.from(session(true).split('.')[0],'base64url'));assert(val.exp-Date.now()>34559990000);}
 finally{globalThis.fetch=saved;}
});

test('remembered sessions renew on use without Google; logged-out access is denied',async()=>{
 Object.assign(process.env,{APP_URL:origin,GAS_WEB_APP_URL:'https://script.google.com/macros/s/test-id/exec',GAS_SHARED_SECRET:'mock',SESSION_SECRET:'b'.repeat(96),ADMIN_PASSWORD_HASH:'mock',ADMIN_TOTP_SECRET:'mock'});
 const original=globalThis.fetch;globalThis.fetch=async()=>{throw Error('unexpected Google call')};
 try{const val=Buffer.from(JSON.stringify({remember:true,exp:Date.now()+86400000,nonce:'test'})).toString('base64url'),c='__Host-noeun='+val+'.'+hmac(hmac(process.env.SESSION_SECRET,'admin-session-v2:'+process.env.ADMIN_PASSWORD_HASH),val);const r=await call({action:'session'},c);assert.equal(r.code,200);assert.match(r.headers['Set-Cookie'],/Max-Age=34560000;/);assert.equal((await call({action:'session'})).code,401);assert.equal((await call({action:'logout'},c)).code,200);assert.equal((await call({action:'session'},'__Host-noeun='+session(false))).headers['Set-Cookie'],undefined);}finally{globalThis.fetch=original;}
});
