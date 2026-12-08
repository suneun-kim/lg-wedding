import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/connection-check.js';
const response=()=>({headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},end(v){this.data=JSON.parse(v)}});
test('health probe validates URL, follows safe redirect without credential, never returns secret',async()=>{
  const before=globalThis.fetch; const oldUrl=process.env.GAS_WEB_APP_URL; const oldSecret=process.env.GAS_SHARED_SECRET;
  const call=async()=>{const r=response();await handler({method:'GET'},r);return r};
  try {
    process.env.GAS_WEB_APP_URL='https://script.google.com/macros/s/test-id/exec';process.env.GAS_SHARED_SECRET='mock-secret';let requests=0;
    globalThis.fetch=async (u,o)=>{requests++; if(requests===1){assert.equal(JSON.parse(o.body).secret,'mock-secret');return new Response('',{status:302,headers:{location:'https://script.googleusercontent.com/macros/echo?test=1'}})}assert.equal(o.method,'GET');assert.equal(o.body,undefined);return new Response(JSON.stringify({ok:true,service:'LG NOEUN'}));};
    let r=await call();assert.equal(r.code,200);assert.deepEqual(r.data,{ok:true,google:'connected',intake:'disabled'});assert.equal(requests,2);
    process.env.GAS_WEB_APP_URL='https://example.com/exec';r=await call();assert.equal(r.data.error,'INVALID_WEB_APP_URL');assert.equal(requests,2);
    process.env.GAS_WEB_APP_URL='https://script.google.com/macros/s/test-id/exec';globalThis.fetch=async()=>new Response(JSON.stringify({ok:false,error:'Unauthorized',secret:'mock-secret'}));r=await call();assert.equal(r.data.error,'CHECK_SHARED_SECRET');assert(!JSON.stringify(r.data).includes('mock-secret'));
    globalThis.fetch=async()=>new Response('',{status:302,headers:{location:'https://accounts.google.com/'}});r=await call();assert.equal(r.data.error,'CHECK_WEB_APP_ACCESS');
  }finally{globalThis.fetch=before; if(oldUrl===undefined)delete process.env.GAS_WEB_APP_URL;else process.env.GAS_WEB_APP_URL=oldUrl;if(oldSecret===undefined)delete process.env.GAS_SHARED_SECRET;else process.env.GAS_SHARED_SECRET=oldSecret;}
});
