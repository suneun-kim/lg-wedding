import crypto from 'node:crypto';
import {gas} from './gas.js';
const E=process.env;
export const BUCKET='private-quotes', MAX=5*1024*1024, TOTAL=15*1024*1024;
export const TYPES={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif',pdf:'application/pdf'};
const PURPOSES=['웨딩·혼수','이사·입주','가전교체','인테리어','1인 가구','기타'];
const PRODUCTS=['TV','냉장고','김치냉장고','세탁기','건조기','워시타워','에어컨','식기세척기','스타일러','정수기','청소기','로봇청소기','인덕션','공기청정기','제습기','노트북','안마의자','기타'];
export class HttpError extends Error {constructor(status,message){super(message);this.status=status;}}
export const bad=(message='입력 내용을 확인해 주세요.')=>{throw new HttpError(400,message)};
export const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
export const hmac=(key,x)=>crypto.createHmac('sha256',key).update(x).digest('hex');
export const eq=(a,b)=>{const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&crypto.timingSafeEqual(x,y)};
export const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(x);
export const json=(res,code,value)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');res.status(code).end(JSON.stringify(value))};
export const handle=(res,err)=>json(res,err instanceof HttpError?err.status:503,{error:err instanceof HttpError?err.message:'시스템 연결이 원활하지 않습니다. 잠시 후 다시 시도해 주세요.'});
export function body(req){let b=req.body;if(typeof b==='string')try{b=JSON.parse(b)}catch{bad()};if(!b||typeof b!=='object'||Array.isArray(b)||JSON.stringify(b).length>25000)bad();return b;}
export function origin(req){if(!E.APP_URL||req.headers.origin!==new URL(E.APP_URL).origin)throw new HttpError(403,'허용되지 않은 요청입니다.');}
export function configured(){return E.LIVE_ENABLED==='yes'&&E.POLICY_APPROVED==='yes'&&E.ALERT_VERIFIED==='yes'&&E.COMMERCIAL_HOST_APPROVED==='yes'&&E.FILE_SECURITY_APPROVED==='yes'&&['APP_URL','GAS_WEB_APP_URL','GAS_SHARED_SECRET','TURNSTILE_SITE_KEY','TURNSTILE_SECRET_KEY','ADMIN_PASSWORD_HASH','ADMIN_TOTP_SECRET','SESSION_SECRET','CRON_SECRET','PRIVACY_POLICY_URL'].every(k=>E[k])&&E.SESSION_SECRET.length>=48&&/^https:\/\//.test(E.PRIVACY_POLICY_URL||'');}
export function testConfigured(req){return E.TEST_ENABLED==='yes'&&!!E.SESSION_SECRET&&authed(req)&&['APP_URL','GAS_WEB_APP_URL','GAS_SHARED_SECRET','ADMIN_PASSWORD_HASH','ADMIN_TOTP_SECRET','SESSION_SECRET'].every(k=>E[k]);}
export function mustLive(req){if(!configured()&&!testConfigured(req))throw new HttpError(503,'현재 견적 접수를 준비 중입니다. 매장으로 문의해 주세요.');}
export const CHUNK=1536*1024;
export function ip(req){return String(req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||req.socket?.remoteAddress||'unknown').split(',')[0].trim()}
export async function limit(key,cap,seconds){const ok=await gas('limit',{key:hmac(E.SESSION_SECRET,key),cap,seconds});if(ok!==true)throw new HttpError(429,'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');}
export async function request(url,options={}){return fetch(url,{...options,signal:AbortSignal.timeout(15000)});}
export async function audit(event,id=null){await gas('audit',{event,id});}
function string(x,max,required=false){if(typeof x!=='string'||x.length>max||/\x00/.test(x))bad();x=x.trim();if(required&&!x)bad();return x;}
export function validate(p,metadata){if(!p||!Array.isArray(metadata)||metadata.length>5)bad();if(p.website||p.agree!==true||!PURPOSES.includes(p.purpose)||!['file','model'].includes(p.mode))bad();let year=Number(p.year),month=Number(p.month);if(!Number.isInteger(year)||year<2000||year>2099||!Number.isInteger(month)||month<1||month>12)bad('설치 예정 연·월을 확인해 주세요.');if(typeof p.phone!=='string'||!/^010-\d{4}-\d{4}$/.test(p.phone))bad('휴대폰 번호를 확인해 주세요.');if(!Array.isArray(p.products)||p.products.length>PRODUCTS.length)bad();let seen=new Set();const products=p.products.map(x=>{if(!x||!PRODUCTS.includes(x.product)||seen.has(x.product)||!Array.isArray(x.models)||x.models.length>5)bad();seen.add(x.product);return {product:x.product,models:x.models.map(v=>string(v,100,true))}});if(p.mode==='model'&&(!products.length||products.some(x=>!x.models.length)))bad('제품별 모델명을 입력해 주세요.');if(p.mode==='file'&&!metadata.length)bad('견적서를 첨부해 주세요.');let bytes=0;const files=metadata.map(f=>{if(!f||typeof f!=='object')bad();const name=string(f.name,200,true).replace(/[\u0000-\u001f\u007f]/g,'');let ext=name.split('.').pop().toLowerCase();if(!Object.hasOwn(TYPES,ext)||!Number.isInteger(f.size)||f.size<1||f.size>MAX)bad('첨부파일 종류 또는 크기를 확인해 주세요.');bytes+=f.size;return {name,ext,size:f.size,type:TYPES[ext]}});if(bytes>TOTAL)bad('첨부파일은 총 15MB 이하로 첨부해 주세요.');let note=string(p.note||'',1000);if((note||p.mode==='file'&&products.length||p.mode==='model'&&files.length)&&p.agreeOptional!==true)bad('선택 정보의 수집 및 이용에 동의해 주세요.');return {data:{purpose:p.purpose,other:p.purpose==='기타'?string(p.other||'',80,true):'',year,month,region:string(p.region,80,true),mode:p.mode,products,note,name:string(p.name,40,true),phone:p.phone,agree:true,agreeOptional:p.agreeOptional===true,policyVersion:'2026-12-v1',source:typeof p.source==='string'?p.source.replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40):''},files};}
export function matchesFile(b,ext){if(!Buffer.isBuffer(b)||b.length<8)return false;switch(ext){case 'jpg':case 'jpeg':return b[0]===255&&b[1]===216&&b[2]===255;case 'png':return b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));case 'pdf':return b.subarray(0,5).toString()==='%PDF-';case 'webp':return b.subarray(0,4).toString()==='RIFF'&&b.subarray(8,12).toString()==='WEBP';case 'heic':case 'heif':return b.subarray(4,8).toString()==='ftyp'&&/(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(b.subarray(8,48).toString());default:return false;}}
export async function captcha(token,req){if(typeof token!=='string'||!token||token.length>2048)bad('보안 확인을 완료해 주세요.');const r=await request('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:E.TURNSTILE_SECRET_KEY,response:token,remoteip:ip(req)})});const j=await r.json();if(j.success!==true||j.hostname!==new URL(E.APP_URL).hostname)bad('보안 확인을 다시 진행해 주세요.');}
export function receipt(id){return 'N-'+id.replace(/-/g,'').slice(0,12).toUpperCase()}
// Delivery records distinguish provider acceptance from actual device/inbox delivery.
export function pushSubscription(v){
 if(!v||typeof v.endpoint!=='string'||v.endpoint.length>2048||!v.keys)bad('알림 등록 정보가 올바르지 않습니다.');
 let u;try{u=new URL(v.endpoint)}catch{bad()}
 const host=u.hostname;const allowed=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com'||host.endsWith('.push.apple.com')||host==='web.push.apple.com'||host.endsWith('.notify.windows.com');
 if(!allowed||u.protocol!=='https:'||u.username||u.password||u.port||u.hash)bad('지원하지 않는 알림 서비스입니다.');
 const p=v.keys.p256dh,a=v.keys.auth;if(typeof p!=='string'||typeof a!=='string'||!/^[-_A-Za-z0-9]+$/.test(p)||!/^[-_A-Za-z0-9]+$/.test(a)||Buffer.from(p,'base64url').length!==65||Buffer.from(a,'base64url').length!==16)bad('알림 키를 확인해 주세요.');
 return {endpoint:u.href,keys:{p256dh:p,auth:a}};
}
export async function sendPush(code,subs){
 if(!E.VAPID_PUBLIC_KEY||!E.VAPID_PRIVATE_KEY||!subs.length)return 'unregistered';
 try{const {default:webpush}=await import('web-push');const results=await Promise.all(subs.map(async sub=>{try{await webpush.sendNotification(pushSubscription(sub.subscription),JSON.stringify({title:'노은점 견적 관리',body:code.startsWith('TEST-')?'휴대폰 푸시 테스트':'신규 비대면 견적이 접수되었습니다.',url:new URL('/admin',E.APP_URL).href}),{TTL:86400,urgency:'high',timeout:10000,vapidDetails:{subject:new URL(E.APP_URL).origin,publicKey:E.VAPID_PUBLIC_KEY,privateKey:E.VAPID_PRIVATE_KEY}});return 'accepted'}catch(e){if([404,410].includes(e.statusCode)){await gas('push-delete',{id:sub.id}).catch(()=>{});return 'expired'}return e.statusCode>=400&&e.statusCode<500?'failed':'uncertain'}}));return results.includes('uncertain')?'uncertain':results.every(x=>x==='accepted')?'accepted':results.every(x=>x==='expired')?'unregistered':'failed';}catch{return 'uncertain';}
}
export async function providerSend(code,prior={}){
 const channels={email:prior.email||'waiting',push:prior.push||'waiting'};const url=new URL('/admin',E.APP_URL).href;
 const jobs=[];
 if(['waiting','failed'].includes(channels.email))jobs.push((async()=>{try{channels.email=await gas('mail',{code,url});}catch{channels.email='uncertain';}})());
 if(['waiting','failed','unregistered'].includes(channels.push))jobs.push((async()=>{try{channels.push=E.VAPID_PUBLIC_KEY&&E.VAPID_PRIVATE_KEY?await sendPush(code,await gas('push-list')):'unregistered';}catch{channels.push='uncertain';}})());
 await Promise.all(jobs);
 const state=channels.email==='accepted'&&channels.push==='accepted'?'accepted':Object.values(channels).includes('uncertain')?'uncertain':Object.values(channels).includes('accepted')?'partial':'failed';return {state,channels};
}
export async function sendAlert(row){if(row.alert_attempts>=3||!['waiting','failed','partial'].includes(row.alert_state))return;const claim=await gas('patch',{id:row.id,expect:{alert_state:row.alert_state,alert_attempts:row.alert_attempts},patch:{alert_state:'sending',alert_at:new Date().toISOString(),alert_attempts:row.alert_attempts+1}});if(!claim)return;let result={state:'uncertain',channels:{email:'uncertain',push:'uncertain'}};try{result=await providerSend(receipt(row.id),claim.alert_channels||{})}catch{}await gas('patch',{id:row.id,expect:{alert_state:'sending'},patch:{alert_state:result.state,alert_channels:result.channels}});}
export function addThreeMonths(instant){const d=new Date(instant.getTime()+9*3600000),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+3);const max=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,max));return new Date(d.getTime()-9*3600000);}
export function base32(s){let bits=0,v=0,a=[];for(const c of s.toUpperCase().replace(/=|\s/g,'')){let n='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);if(n<0)throw Error('TOTP key');v=(v<<5)|n;bits+=5;if(bits>=8){bits-=8;a.push((v>>bits)&255)}}return Buffer.from(a)}
export function totp(secret,counter){let b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(counter));let h=crypto.createHmac('sha1',base32(secret)).update(b).digest(),o=h[h.length-1]&15;return String((h.readUInt32BE(o)&0x7fffffff)%1000000).padStart(6,'0')}
export function verifyPassword(p,hash){if(typeof p!=='string'||p.length>256)return false;let [salt,digest]=String(hash).split(':');if(!/^[a-f0-9]{32}$/.test(salt||'')||!/^[a-f0-9]{64}$/.test(digest||''))return false;return eq(crypto.scryptSync(p,Buffer.from(salt,'hex'),32).toString('hex'),digest)}
export const sessionSeconds=remember=>remember===true?400*86400:4*3600;
const sessionKey=()=>hmac(E.SESSION_SECRET,'admin-session-v2:'+String(E.ADMIN_PASSWORD_HASH||''));
export function session(remember=false){const val=Buffer.from(JSON.stringify({remember:remember===true,exp:Date.now()+sessionSeconds(remember)*1000,nonce:crypto.randomBytes(16).toString('hex')})).toString('base64url');return val+'.'+hmac(sessionKey(),val)}
export function sessionData(req){try{const c=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-noeun='));const [v,mac]=c.slice(13).split('.');if(!E.SESSION_SECRET||!eq(mac,hmac(sessionKey(),v)))return null;const d=JSON.parse(Buffer.from(v,'base64url'));return d.exp>Date.now()?d:null}catch{return null}}
export function authed(req){return !!sessionData(req)}
// Rolling expiration on use, not a weekly forced login. Refresh at most once per day.
export function refreshSession(req,res){const d=sessionData(req);if(d?.remember===true&&d.exp-Date.now()<399*86400000)cookie(res,session(true),sessionSeconds(true));}
export function cookie(res,val,maxAge=14400){res.setHeader('Set-Cookie',`__Host-noeun=${val}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`)}
