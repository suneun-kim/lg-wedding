import crypto from 'node:crypto';
import {gas} from '../lib/gas.js';
import {configured,testConfigured,mustLive,origin,body,json,handle,ip,limit,captcha,validate,sha,eq,uuid,bad,receipt,matchesFile,CHUNK,sendAlert,HttpError,hmac} from '../lib/core.js';
const FAST_MAX=2560*1024;
async function alertAfter(row){if(!row)return;const task=sendAlert(row).catch(()=>{});try{const {waitUntil}=await import("@vercel/functions");waitUntil(task);}catch{await task;}}
export default async function handler(req,res){try{
 if(req.method==='GET')return json(res,200,{ready:configured()||testConfigured(req),test:!configured()&&testConfigured(req),turnstileSiteKey:configured()?process.env.TURNSTILE_SITE_KEY:'',instagram:process.env.INSTAGRAM_URL||'',naverReviewUrl:process.env.NAVER_REVIEW_URL||'',privacyPolicyUrl:configured()?process.env.PRIVACY_POLICY_URL:''});
 if(req.method!=='POST')return json(res,405,{error:'잘못된 요청입니다.'});mustLive(req);origin(req);
 let b=req.body;if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object')bad();
 if(b.action==='direct'){
  if(JSON.stringify(b).length>3600000||!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket)||!Array.isArray(b.files))bad();
  const {data,files}=validate(b.payload,b.files);if(!configured()&&(!data.name.startsWith('테스트')||data.phone!=='010-0000-0000'))bad('테스트 모드: 성함은 테스트, 연락처는 010-0000-0000으로 입력해 주세요.');
  if(files.reduce((n,f)=>n+f.size,0)>FAST_MAX)bad('첨부파일 용량을 확인해 주세요.');
  const encoded=b.files.map((f,i)=>{if(typeof f.base64!=='string'||f.base64.length!==4*Math.ceil(files[i].size/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(f.base64))bad();const bytes=Buffer.from(f.base64,'base64');if(bytes.length!==files[i].size||!matchesFile(bytes,files[i].ext))bad('첨부파일 형식 또는 용량을 확인해 주세요.');return f.base64;});
  if(configured())await captcha(b.payload?.turnstile,req);
  const request_hash=sha(JSON.stringify([data,files,encoded.map(x=>sha(x))]));
  const row={id:b.id,ticket_hash:sha(b.ticket),request_hash,data,files,status:'uploading',created_at:new Date().toISOString(),alert_state:'waiting',alert_attempts:0,alert_channels:{},admin_note:'',reviewed_at:null};
  const saved=await gas('direct',{row,encoded,rateKey:hmac(process.env.SESSION_SECRET,'init:'+ip(req)),globalKey:hmac(process.env.SESSION_SECRET,'global-init')});if(saved.limited)throw new HttpError(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  json(res,200,{id:receipt(saved.row.id)});if(saved.fresh||['waiting','failed','partial'].includes(saved.row.alert_state))await alertAfter(saved.row,res);return;
 }
 if(b.action==='part'){
  if(!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket)||!Number.isInteger(b.index)||!Number.isInteger(b.part)||typeof b.base64!=='string'||b.base64.length>CHUNK*4/3+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))bad();
  await limit('part:'+ip(req),100,3600);const r=await gas('get',{id:b.id});if(!r||!eq(r.ticket_hash,sha(b.ticket)))throw new HttpError(404,'접수 정보를 찾을 수 없습니다.');const f=r.files[b.index],bytes=Buffer.from(b.base64,'base64');if(!f||b.part<0||b.part>=Math.ceil(f.size/CHUNK)||bytes.length!==Math.min(CHUNK,f.size-b.part*CHUNK)||b.part===0&&!matchesFile(bytes,f.ext))bad('첨부파일 형식 또는 용량을 확인해 주세요.');await gas('part',{id:b.id,ticket_hash:sha(b.ticket),index:b.index,part:b.part,base64:b.base64});return json(res,200,{ok:true});
 }
 b=body(req);
 if(b.action==='init'){await limit('init:'+ip(req),8,3600);await limit('global-init',80,3600);if(configured())await captcha(b.payload?.turnstile,req);const {data,files}=validate(b.payload,b.files);if(!configured()&&(!data.name.startsWith('테스트')||data.phone!=='010-0000-0000'))bad('테스트 모드: 성함은 테스트, 연락처는 010-0000-0000으로 입력해 주세요.');const id=crypto.randomUUID(),ticket=crypto.randomBytes(32).toString('hex');await gas('create',{row:{id,ticket_hash:sha(ticket),data,files,status:'uploading',created_at:new Date().toISOString(),alert_state:'waiting',alert_attempts:0,alert_channels:{},admin_note:'',reviewed_at:null}});return json(res,200,{id,ticket,chunk:CHUNK});}
 if(b.action==='finish'){await limit('finish:'+ip(req),40,3600);if(!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket))bad();const r=await gas('get',{id:b.id});if(!r||!eq(r.ticket_hash,sha(b.ticket)))throw new HttpError(404,'접수 정보를 찾을 수 없습니다.');const {row,fresh}=await gas('finish',{id:b.id,ticket_hash:sha(b.ticket)});json(res,200,{id:receipt(row.id)});if(fresh)await alertAfter(row,res);return;}
 return json(res,400,{error:'잘못된 요청입니다.'});
}catch(e){handle(res,e)}}
