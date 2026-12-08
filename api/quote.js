import crypto from 'node:crypto';
import {gas} from '../lib/gas.js';
import {configured,testConfigured,mustLive,origin,body,json,handle,ip,limit,captcha,validate,sha,eq,uuid,bad,receipt,matchesFile,CHUNK,sendAlert,HttpError} from '../lib/core.js';
export default async function handler(req,res){try{
 if(req.method==='GET')return json(res,200,{ready:configured()||testConfigured(req),test:!configured()&&testConfigured(req),turnstileSiteKey:configured()?process.env.TURNSTILE_SITE_KEY:'',instagram:process.env.INSTAGRAM_URL||'',naverReviewUrl:process.env.NAVER_REVIEW_URL||'',privacyPolicyUrl:configured()?process.env.PRIVACY_POLICY_URL:''});
 if(req.method!=='POST')return json(res,405,{error:'잘못된 요청입니다.'});mustLive(req);origin(req);
 let b=req.body;if(typeof b==='string')b=JSON.parse(b);if(!b||typeof b!=='object')bad();
 if(b.action==='part'){
  if(!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket)||!Number.isInteger(b.index)||!Number.isInteger(b.part)||typeof b.base64!=='string'||b.base64.length>CHUNK*4/3+4||!/^[A-Za-z0-9+/]+={0,2}$/.test(b.base64))bad();
  await limit('part:'+ip(req),100,3600);const r=await gas('get',{id:b.id});if(!r||!eq(r.ticket_hash,sha(b.ticket)))throw new HttpError(404,'접수 정보를 찾을 수 없습니다.');const f=r.files[b.index],bytes=Buffer.from(b.base64,'base64');if(!f||b.part<0||b.part>=Math.ceil(f.size/CHUNK)||bytes.length!==Math.min(CHUNK,f.size-b.part*CHUNK)||b.part===0&&!matchesFile(bytes,f.ext))bad('첨부파일 형식 또는 용량을 확인해 주세요.');await gas('part',{id:b.id,ticket_hash:sha(b.ticket),index:b.index,part:b.part,base64:b.base64});return json(res,200,{ok:true});
 }
 b=body(req);
 if(b.action==='init'){await limit('init:'+ip(req),8,3600);await limit('global-init',80,3600);if(configured())await captcha(b.payload?.turnstile,req);const {data,files}=validate(b.payload,b.files);if(!configured()&&(!data.name.startsWith('테스트')||data.phone!=='010-0000-0000'))bad('테스트 모드: 성함은 테스트, 연락처는 010-0000-0000으로 입력해 주세요.');const id=crypto.randomUUID(),ticket=crypto.randomBytes(32).toString('hex');await gas('create',{row:{id,ticket_hash:sha(ticket),data,files,status:'uploading',created_at:new Date().toISOString(),alert_state:'waiting',alert_attempts:0,alert_channels:{},admin_note:'',reviewed_at:null}});return json(res,200,{id,ticket,chunk:CHUNK});}
 if(b.action==='finish'){await limit('finish:'+ip(req),40,3600);if(!uuid(b.id)||typeof b.ticket!=='string'||!/^[a-f0-9]{64}$/.test(b.ticket))bad();const r=await gas('get',{id:b.id});if(!r||!eq(r.ticket_hash,sha(b.ticket)))throw new HttpError(404,'접수 정보를 찾을 수 없습니다.');const {row,fresh}=await gas('finish',{id:b.id,ticket_hash:sha(b.ticket)});if(fresh)try{await sendAlert(row)}catch{}return json(res,200,{id:receipt(row.id)});}
 return json(res,400,{error:'잘못된 요청입니다.'});
}catch(e){handle(res,e)}}
