import {gas} from '../lib/gas.js';
import {eq,json,handle,uuid,body,sendAlert} from '../lib/core.js';
export default async function handler(req,res){try{
 if(req.method==='POST'){
  const key=process.env.CF_ALERT_SECRET;
  if(!key||key.length<32||!eq(req.headers.authorization||'','Bearer '+key))return json(res,401,{error:'Unauthorized'});
  const b=body(req);if(!uuid(b.id))return json(res,400,{error:'Invalid ID'});
  const row=await gas('get',{id:b.id});
  if(!row||row.status==='uploading'||row.data?.source!=='test'||row.data?.name!=='테스트 Cloudflare')return json(res,404,{error:'Test receipt not found'});
  await sendAlert(row);
  const latest=await gas('get',{id:b.id});
  return json(res,200,{ok:true,state:latest.alert_state,email:latest.alert_channels?.email||'waiting',push:latest.alert_channels?.push||'waiting'});
 }
 if(req.method!=='GET'||!process.env.CRON_SECRET||!eq(req.headers.authorization||'','Bearer '+process.env.CRON_SECRET))return json(res,401,{error:'Unauthorized'});
 const r=await gas('cleanup');if(r.due||r.stuck)await gas('reminder',{...r,url:new URL('/admin',process.env.APP_URL).href});return json(res,200,{ok:true,due:r.due,stuck:r.stuck});
}catch(e){handle(res,e)}}
