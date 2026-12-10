import {directFilePart} from '../lib/google-direct.js';
import {gas} from '../lib/gas.js';
import {configured,testConfigured,addThreeMonths,origin,body,json,handle,limit,ip,verifyPassword,totp,eq,session,sessionSeconds,refreshSession,sendPush,hmac,cookie,authed,audit,uuid,bad,sendAlert,providerSend,receipt,HttpError,pushSubscription,sha,CHUNK} from '../lib/core.js';
export default async function handler(req,res){try{
 if(!['ADMIN_PASSWORD_HASH','ADMIN_TOTP_SECRET','SESSION_SECRET','GAS_WEB_APP_URL','GAS_SHARED_SECRET'].every(k=>process.env[k]))throw new HttpError(503,'관리자 설정이 필요합니다.');if(req.method!=='POST')return json(res,405,{error:'잘못된 요청입니다.'});origin(req);const b=body(req);
 if(b.action==='login'){
  const diag={password:'not_checked',otp:'not_checked',guard:'not_called'};
  try{
   const t=Math.floor(Date.now()/30000);
   const hash=process.env.ADMIN_PASSWORD_HASH;
   diag.password=/^[a-f0-9]{32}:[a-f0-9]{64}$/.test(hash)?(verifyPassword(b.password,hash)?'match':'mismatch'):'invalid_hash_format';
   let c;
   try{c=[t-1,t,t+1].find(x=>eq(totp(process.env.ADMIN_TOTP_SECRET,x),String(b.code)));diag.otp=c!==undefined?'match':'mismatch';}catch{diag.otp='invalid_secret';throw new HttpError(503,'관리자 인증 설정을 확인해 주세요.');}
   const valid=diag.password==='match'&&c!==undefined;
   const key=x=>hmac(process.env.SESSION_SECRET,x);
   diag.guard='request_failed';
   const check=await gas('login-guard',{ipKey:key('login:'+ip(req)),globalKey:key('login-global'),otpKey:valid?key('totp:'+c):null});
   diag.guard=['limited','ok','invalid'].includes(check)?check:'unexpected';
   if(check==='limited')throw new HttpError(429,'요청이 너무 많거나 이미 사용한 인증번호입니다. 잠시 후 다시 시도해 주세요.');
   if(!valid||check!=='ok')throw new HttpError(401,'비밀번호 또는 인증번호가 올바르지 않습니다.');
   const remember=b.remember===true;cookie(res,session(remember),sessionSeconds(remember));return json(res,200,{ok:true,publicKey:process.env.VAPID_PUBLIC_KEY||''});
  }finally{console.info('ADMIN_LOGIN_DIAG_V1 '+JSON.stringify(diag));}
 }

 if(!authed(req))throw new HttpError(401,'관리자 로그인이 필요합니다.');if(b.action!=='logout')refreshSession(req,res);if(b.action==='session')return json(res,200,{ok:true,publicKey:process.env.VAPID_PUBLIC_KEY||''});if(b.action==='logout'){cookie(res,'',0);return json(res,200,{ok:true})}
 if(b.action==='list'){const offset=Number.isInteger(b.offset)&&b.offset>=0?Math.min(b.offset,100000):0;const result=await gas('list',{offset,auditAccess:true});const list=result.list.map(({ticket_hash,folder_id,...r})=>({...r,files:r.files.map(({drive_id,...f})=>f)}));return json(res,200,{...result,list,ready:configured(),test:testConfigured(req),publicKey:process.env.VAPID_PUBLIC_KEY||''});}
 if(b.action==='testPush'){const sub=pushSubscription(b.subscription),id=sha(sub.endpoint);await limit('device-test:'+id,8,3600);const subs=(await gas('push-list')).filter(x=>x.id===id);return json(res,200,{push:await sendPush('TEST-'+Date.now(),subs)});}
 if(b.action==='testAlert'){await limit('alert-test',3,3600);return json(res,200,await providerSend('TEST-'+Date.now().toString().slice(-8)));}
 if(['subscribe','unsubscribe'].includes(b.action)){const sub=pushSubscription(b.subscription),id=sha(sub.endpoint);await gas(b.action==='subscribe'?'push-put':'push-delete',{id,subscription:sub});return json(res,200,{ok:true});}
 if(!uuid(b.id))bad();const row=await gas('get',{id:b.id});if(!row||row.status==='uploading')throw new HttpError(404,'접수 내역을 찾을 수 없습니다.');
 if(b.action==='download'){const f=row.files[b.index];if(!Number.isInteger(b.index)||!f||!Number.isInteger(b.part)||b.part<0||b.part>=Math.ceil(f.size/CHUNK))bad();let base64;try{base64=await directFilePart(f,b.part,CHUNK)}catch{try{base64=await gas('filepart',{id:row.id,index:b.index,part:b.part})}catch{throw new HttpError(502,'견적서 저장소에서 파일을 읽지 못했습니다. 관리자에게 문의해 주세요.')}}if(typeof base64!=='string'||Buffer.from(base64,'base64').length!==Math.min(CHUNK,f.size-b.part*CHUNK))throw new HttpError(502,'견적서 파일 크기가 일치하지 않습니다.');if(b.part===0)await audit('download',row.id);return json(res,200,{base64,chunk:CHUNK});}
 if(b.action==='status'){if(!['new','consulting','quoted','contracted','closed'].includes(b.status))bad();await gas('patch',{id:row.id,patch:{status:b.status,completed_at:['contracted','closed'].includes(b.status)?row.completed_at||new Date().toISOString():null,purge_at:['contracted','closed'].includes(b.status)?row.purge_at||addThreeMonths(new Date()).toISOString():null}});await audit('status',row.id);return json(res,200,{ok:true});}
 if(b.action==='review'){if(typeof b.reviewed!=='boolean')bad();await gas('patch',{id:row.id,patch:{reviewed_at:b.reviewed?new Date().toISOString():null}});await audit('review',row.id);return json(res,200,{ok:true});}
 if(b.action==='memo'){if(typeof b.note!=='string'||b.note.length>4000||b.note.includes('\x00'))bad('메모는 4,000자 이내로 작성해 주세요.');await gas('patch',{id:row.id,patch:{admin_note:b.note.trim(),admin_note_at:new Date().toISOString()}});await audit('memo',row.id);return json(res,200,{ok:true});}
 if(b.action==='retry'){if(!['failed','partial','waiting'].includes(row.alert_state)||row.alert_attempts>=3)bad('재시도 가능한 발송 건이 아닙니다.');await sendAlert(row);return json(res,200,{ok:true});}
 if(b.action==='delete'){await gas('delete',{id:row.id});await audit('purge',row.id);return json(res,200,{ok:true});}
 return json(res,400,{error:'잘못된 요청입니다.'});
}catch(e){handle(res,e)}}
