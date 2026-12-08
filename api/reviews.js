import {parseReviews} from '../lib/reviews.js';
const SOURCE='https://bestshop.lge.co.kr/storehub/dtl-ST00000343/review';
export default async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 if(req.method!=='GET'){res.setHeader('Cache-Control','no-store');return res.status(405).end(JSON.stringify({reviews:[]}));}
 try{
  const response=await fetch(SOURCE,{redirect:'error',signal:AbortSignal.timeout(6500),headers:{Accept:'text/html'}});
  if(!response.ok||!String(response.headers.get('content-type')).includes('text/html'))throw Error('source');
  const html=await response.text();if(html.length>4000000)throw Error('size');
  const reviews=parseReviews(html);
  res.setHeader('Cache-Control',reviews.length?'public, max-age=300, s-maxage=3600':'public, max-age=60, s-maxage=300');
  return res.status(200).end(JSON.stringify({reviews}));
 }catch{res.setHeader('Cache-Control','public, max-age=60, s-maxage=300');return res.status(200).end(JSON.stringify({reviews:[]}));}
}
