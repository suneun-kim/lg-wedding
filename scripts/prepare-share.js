import fs from 'node:fs';
const p='public/index.html';
let html=fs.readFileSync(p,'utf8');
const raw=process.env.VERCEL_PROJECT_PRODUCTION_URL||process.env.VERCEL_URL||'';
if(raw){const u=new URL(raw.startsWith('https://')?raw:'https://'+raw);if(u.protocol!=='https:'||u.username||u.password)throw new Error('Invalid deployment URL');const image=u.origin+'/share.jpg';html=html.replaceAll('content="/share.jpg"','content="'+image+'"');fs.writeFileSync(p,html)}
