// Direct Google API storage for administrator-only synthetic test submissions.
// Production continues to use the existing locked Apps Script path.
import crypto from 'node:crypto';
const E=process.env;
const keys=['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','GOOGLE_REFRESH_TOKEN','GOOGLE_FOLDER_ID','GOOGLE_SHEET_ID'];
export function directReady(){return keys.every(k=>Boolean(E[k]))&&[E.GOOGLE_FOLDER_ID,E.GOOGLE_SHEET_ID].every(v=>/^[A-Za-z0-9_-]+$/.test(v));}
let cached=null, refreshing=null;
async function token(){
 if(!directReady())throw Error('Direct Google configuration missing');
 if(cached&&cached.expires>Date.now()+60000)return cached.value;
 if(!refreshing)refreshing=(async()=>{const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id:E.GOOGLE_CLIENT_ID,client_secret:E.GOOGLE_CLIENT_SECRET,refresh_token:E.GOOGLE_REFRESH_TOKEN,grant_type:'refresh_token'}),signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Google token HTTP '+r.status);const j=await r.json();if(!j.access_token)throw Error('No token');cached={value:j.access_token,expires:Date.now()+Number(j.expires_in||3600)*1000};return cached.value;})().finally(()=>{refreshing=null});
 return refreshing;
}
async function call(url,opts={}){const r=await fetch(url,{...opts,headers:{...opts.headers,Authorization:'Bearer '+await token()},signal:AbortSignal.timeout(25000),redirect:'error'});if(!r.ok)throw Error('Google API HTTP '+r.status);return r.status===204?null:r.json();}
const sheetRange=range=>'https://sheets.googleapis.com/v4/spreadsheets/'+E.GOOGLE_SHEET_ID+'/values/'+encodeURIComponent("'견적 접수대장'!"+range);
const drive='https://www.googleapis.com/drive/v3/files';
function jpost(data){return {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}}
function values(r){const d=r.data;return [r.id,r.received_at,d.name,d.phone,d.purpose+(d.other?' / '+d.other:''),d.year+'년 '+d.month+'월',d.region,d.products.map(x=>x.product+': '+x.models.join(', ')).join('\n'),r.files.map(x=>x.name).join('\n'),d.note,'미확인','신규 접수','', '',JSON.stringify(r)];}
async function upload(parent,f,bytes,i){const boundary='noeun_'+crypto.randomBytes(18).toString('hex');const body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify({name:'file-'+i+'.'+f.ext,parents:[parent],mimeType:f.type})+'\r\n--'+boundary+'\r\nContent-Type: '+f.type+'\r\n\r\n'),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);const result=await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});if(!result.id||Number(result.size)!==f.size)throw Error('File size mismatch');return result.id;}
const inflight=new Map();
export async function saveDirectTest(row,encoded){
 if(!row.data.name.startsWith('테스트')||row.data.phone!=='010-0000-0000')throw Error('Synthetic test only');
 if(inflight.has(row.id)){const old=inflight.get(row.id);if(old.hash!==row.request_hash||old.ticket!==row.ticket_hash)throw Error('Different request');return old.promise;}
 const promise=save(row,encoded).finally(()=>inflight.delete(row.id));inflight.set(row.id,{hash:row.request_hash,ticket:row.ticket_hash,promise});return promise;
}
async function save(row,encoded){
 const t=Date.now();await token();const tokenMs=Date.now()-t;
 const old=(await call(sheetRange('O2:O'))).values||[];
 for(const v of old){if(!v[0])continue;const r=JSON.parse(v[0]);if(r.id===row.id){if(r.ticket_hash!==row.ticket_hash||r.request_hash!==row.request_hash||r.status==='uploading')throw Error('Conflicting request');return {row:r,fresh:false,timing:{token:tokenMs,lookup:Date.now()-t-tokenMs}};}}
 const lookupMs=Date.now()-t-tokenMs;
 const folder=await call(drive+'?fields=id',jpost({name:'direct-'+row.id,mimeType:'application/vnd.google-apps.folder',parents:[E.GOOGLE_FOLDER_ID]}));if(!folder.id)throw Error('Folder missing');row.folder_id=folder.id;
 const folderMs=Date.now()-t-tokenMs-lookupMs;
 // Do not acknowledge until all files and the final sheet row are confirmed.
 // Existing Apps Script orphan cleanup handles incomplete direct folders.
 const ids=await Promise.all(row.files.map((f,i)=>upload(folder.id,f,Buffer.from(encoded[i],'base64'),i)));row.files.forEach((f,i)=>f.drive_id=ids[i]);
 const filesMs=Date.now()-t-tokenMs-lookupMs-folderMs;
 row.status='new';row.received_at=new Date().toISOString();row.purge_at=null;
 const result=await call(sheetRange('A:O')+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',jpost({values:[values(row)]}));if(result.updates?.updatedRows!==1)throw Error('Sheet write unconfirmed');
 return {row,fresh:true,timing:{token:tokenMs,lookup:lookupMs,folder:folderMs,files:filesMs,sheet:Date.now()-t-tokenMs-lookupMs-folderMs-filesMs}};
}

// Only invoked after administrator authentication and lookup of a stored file ID.
export async function directFilePart(f,part,chunk){
 if(!directReady()||!f||!/^[-_A-Za-z0-9]+$/.test(f.drive_id||''))throw Error('File unavailable');
 const start=part*chunk,end=Math.min(f.size,start+chunk)-1;
 const r=await fetch(drive+'/'+encodeURIComponent(f.drive_id)+'?alt=media',{headers:{Authorization:'Bearer '+await token(),Range:'bytes='+start+'-'+end},signal:AbortSignal.timeout(25000),redirect:'error'});
 if(![200,206].includes(r.status))throw Error('File HTTP '+r.status);
 if(r.status===206&&r.headers.get('content-range')!==`bytes ${start}-${end}/${f.size}`)throw Error('Unexpected range');
 const bytes=Buffer.from(await r.arrayBuffer());
 const result=r.status===200&&bytes.length===f.size?bytes.subarray(start,end+1):bytes;
 if(result.length!==end-start+1)throw Error('File size mismatch');
 return result.toString('base64');
}
