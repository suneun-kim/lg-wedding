import {gas} from '../lib/gas.js';
import {eq,json,handle} from '../lib/core.js';
export default async function handler(req,res){try{if(req.method!=='GET'||!process.env.CRON_SECRET||!eq(req.headers.authorization||'','Bearer '+process.env.CRON_SECRET))return json(res,401,{error:'Unauthorized'});const r=await gas('cleanup');if(r.due||r.stuck)await gas('reminder',{...r,url:new URL('/admin',process.env.APP_URL).href});return json(res,200,{ok:true,due:r.due,stuck:r.stuck});}catch(e){handle(res,e)}}
