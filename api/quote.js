import crypto from 'node:crypto';
import {gas} from '../lib/gas.js';
import {directReady,saveDirectTest} from '../lib/google-direct.js';
import {configured,testConfigured,mustLive,origin,body,json,handle,ip,limit,captcha,validate,sha,eq,uuid,bad,receipt,matchesFile,CHUNK,sendAlert,HttpError,hmac} from '../lib/core.js';
const FAST_MAX=3072*1024;
async function respondSaved(res,saved,notify){
 let pending=null;if(notify){let schedule;try{({waitUntil:schedule}=await import('@vercel/functions'));}catch{}const row=saved;pending=(async()=>{try{await sendAlert(row)}finally{if(row.parts_pending)await gas('clean-parts',{id:row.id}).catch(()=>{})}})().catch(()=>{});if(schedule){try{schedule(pending);pending=null;}catch{}}}
 json(res,200,{id:receipt(saved.id)});if(pending)await pending;
}
export default async function handler(req,res){try{
 if(req.method==='GET')return json(res,200,{ready:configured()||testConfigured(req),test:!configured()&&testConfigured(req),turnstileSiteKey:configured()?process.env.TURNSTILE_SITE_KEY:'',instagram:process.env.INSTAGRAM_URL||'',naverReviewUrl:process.env.NAVER_REVIEW_URL||'',privacyPolicyUrl:configured()?process.env.PRIVACY_POLICY_URL:''});
 if(req.method!=='POST')return json(res,405,{error:'잘못된 요청입니다.'});mustLive(req);origin(req);
 let b=req.body;if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object')bad();
 if(b.action==='cf-stage-ticket'){
  // This release is administrator-only. Never enable public intake here.
  if(configured()||!testConfigured(req))throw new HttpError(403,'관리자 통합 테스트 전용입니다.');
  const key=process.env.CF_ALERT_SECRET;if(!key||key.length<32)throw new HttpError(503,'연동 키 설정을 확인해 주세요.');
  const early=b.early===true;
  if(early&&(b.payload?.agree!==true||b.payload?.mode==='model'&&b.files?.length&&b.payload?.agreeOptional!==true))bad('파일 저장 전 개인정보 동의를 확인해 주세요.');
  const safeStub={purpose:'웨딩·혼수',other:'',year:2027,month:1,region:'테스트',mode:'model',products:[{product:'TV',models:['TEST']}],note:'',name:'테스트 Cloudflare',phone:'010-0000-0000',agree:true,agreeOptional:true,website:'',source:'test'};
  const {data,files}=validate(early?safeStub:b.payload,b.files);
  if(!data.name.startsWith('테스트')||data.phone!=='010-0000-0000')bad('가상 테스트 정보만 입력해 주세요.');
  // Admin-only capability. V4 rate limit is enforced atomically when the Worker consumes the ticket.
  // No Apps Script round-trip here; leave legacy/public rate limit unchanged.
  const record={id:crypto.randomUUID(),exp:Date.now()+15*60000,data:{...data,name:'테스트 Cloudflare',source:'test'},files,...(early?{early:true,fastStage:true}:{})};
  const token=Buffer.from(JSON.stringify(record)).toString('base64url');
  return json(res,200,{token:token+'.'+hmac(key,'noeun-form-v1:'+token)});
 }
 if(b.action==='direct'){
  if(JSON.stringify(b).length>4250000||!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket)||!Array.isArray(b.files))bad();
  const {data,files}=validate(b.payload,b.files);if(!configured()&&(!data.name.startsWith('테스트')||data.phone!=='010-0000-0000'))bad('테스트 모드: 성함은 테스트, 연락처는 010-0000-0000으로 입력해 주세요.');
  if(files.reduce((n,f)=>n+f.size,0)>FAST_MAX)bad('첨부파일 용량을 확인해 주세요.');
  const encoded=b.files.map((f,i)=>{if(typeof f.base64!=='string'||f.base64.length!==4*Math.ceil(files[i].size/3)||!/^[A-Za-z0-9+/]+={0,2}$/.test(f.base64))bad();const bytes=Buffer.from(f.base64,'base64');if(bytes.length!==files[i].size||!matchesFile(bytes,files[i].ext))bad('첨부파일 형식 또는 용량을 확인해 주세요.');return f.base64;});
  if(configured())await captcha(b.payload?.turnstile,req);
  const request_hash=sha(JSON.stringify([data,files,encoded.map(x=>sha(x))]));
  const row={id:b.id,ticket_hash:sha(b.ticket),request_hash,data,files,status:'uploading',created_at:new Date().toISOString(),alert_state:'waiting',alert_attempts:0,alert_channels:{},admin_note:'',reviewed_at:null};
  const started=Date.now();const directTest=!configured()&&testConfigured(req)&&directReady();const saved=directTest?await saveDirectTest(row,encoded):await gas('direct',{row,encoded,rateKey:hmac(process.env.SESSION_SECRET,'init:'+ip(req)),globalKey:hmac(process.env.SESSION_SECRET,'global-init')});if(saved.limited)throw new HttpError(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
  res.setHeader('Server-Timing','google;dur='+(Date.now()-started)+(saved.timing?','+Object.entries(saved.timing).map(([k,v])=>k+';dur='+v).join(','):''));res.setHeader('X-Noeun-Storage',directTest?'google-api-test':'apps-script');await respondSaved(res,saved.row,saved.fresh||['waiting','failed','partial'].includes(saved.row.alert_state));return;
 }
 if(b.action==='part'){
  if(!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket)||!Number.isInteger(b.index)||!Number.isInteger(b.part)||typeof b.base64!=='string'||b.base64.length>CHUNK*4/3+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))bad();
  const bytes=Buffer.from(b.base64,'base64');if(!bytes.length||bytes.length>CHUNK)bad('첨부파일 용량을 확인해 주세요.');const result=await gas('fast-part',{id:b.id,ticket_hash:sha(b.ticket),index:b.index,part:b.part,base64:b.base64,rateKey:hmac(process.env.SESSION_SECRET,'part:'+ip(req))});if(result==='limited')throw new HttpError(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');if(result==='missing')throw new HttpError(404,'접수 정보를 찾을 수 없습니다.');if(result!==true)bad('첨부파일 형식 또는 용량을 확인해 주세요.');return json(res,200,{ok:true});
 }
 b=body(req);
 if(b.action==='init'){if(configured())await captcha(b.payload?.turnstile,req);const {data,files}=validate(b.payload,b.files);if(!configured()&&(!data.name.startsWith('테스트')||data.phone!=='010-0000-0000'))bad('테스트 모드: 성함은 테스트, 연락처는 010-0000-0000으로 입력해 주세요.');const id=crypto.randomUUID(),ticket=crypto.randomBytes(32).toString('hex');const created=await gas('fast-init',{rateKey:hmac(process.env.SESSION_SECRET,'init:'+ip(req)),globalKey:hmac(process.env.SESSION_SECRET,'global-init'),row:{id,ticket_hash:sha(ticket),data,files,status:'uploading',created_at:new Date().toISOString(),alert_state:'waiting',alert_attempts:0,alert_channels:{},admin_note:'',reviewed_at:null}});if(created!==true)throw new HttpError(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');return json(res,200,{id,ticket,chunk:CHUNK});}
 if(b.action==='finish'){if(!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket))bad();const result=await gas('fast-finish',{id:b.id,ticket_hash:sha(b.ticket),rateKey:hmac(process.env.SESSION_SECRET,'finish:'+ip(req))});if(result==='limited')throw new HttpError(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');if(result==='missing')throw new HttpError(404,'접수 정보를 찾을 수 없습니다.');const {row,fresh}=result;await respondSaved(res,row,fresh||['waiting','failed','partial'].includes(row.alert_state));return;}
 return json(res,400,{error:'잘못된 요청입니다.'});
}catch(e){handle(res,e)}}
