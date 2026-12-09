// Paste the entire file into Code.gs, save, run setupNoeun, update existing deployment.
const HEADERS=['접수번호','접수일시','성함','연락처','준비 유형','설치 시기','배송 지역','상담 제품','견적서','추가 요청사항','확인 여부','상담 상태','상담 메모','개인정보 삭제 예정일','시스템 데이터 (직접 수정 금지)'];
const STATUS={uploading:'첨부 중',new:'신규 접수',consulting:'상담 중',quoted:'견적 발송',contracted:'계약 완료',closed:'상담 종료'};
const CHUNK=1536*1024;
function alertEmail(){const address=prop('ALERT_EMAIL');if(!address)throw Error('ALERT_EMAIL not set');return address;}
function setupNoeun(){const p=PropertiesService.getScriptProperties(), ss=p.getProperty('SPREADSHEET_ID')?SpreadsheetApp.openById(p.getProperty('SPREADSHEET_ID')):SpreadsheetApp.getActiveSpreadsheet();ss.setSpreadsheetTimeZone('Asia/Seoul');const s=ss.getSheetByName('견적 접수대장')||ss.insertSheet('견적 접수대장');s.getRange(1,1,1,HEADERS.length).setValues([HEADERS]).setBackground('#A50034').setFontColor('#FFFFFF').setFontWeight('bold');s.setFrozenRows(1);s.getRange('D:D').setNumberFormat('@');s.hideColumns(15);let id=p.getProperty('FOLDER_ID');if(!id)id=DriveApp.createFolder('LG노은점 비대면 견적서').getId();p.setProperties({SPREADSHEET_ID:ss.getId(),FOLDER_ID:id});for(const [name,header] of [['시스템 제한',['key','count','expires']],['시스템 푸시',['id','subscription']],['시스템 기록',['date','action','id']]]){let t=ss.getSheetByName(name)||ss.insertSheet(name);if(!t.getLastRow())t.appendRow(header);t.hideSheet();}const check=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id)+'?fields=id',{headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});if(check.getResponseCode()!==200)throw Error('Drive API 연결 확인 필요: '+check.getResponseCode());console.log('구글 저장소 설정 완료');}
function testMail(){MailApp.sendEmail({to:alertEmail(),subject:'[LG노은점] 견적 접수 알림 테스트',body:'비대면 견적 접수 시스템의 메일 알림 테스트입니다.',name:'LG전자 베스트샵 노은점'});}
function prop(k){return PropertiesService.getScriptProperties().getProperty(k);}
let cachedSS;function sheet(n){return (cachedSS||(cachedSS=SpreadsheetApp.openById(prop('SPREADSHEET_ID')))).getSheetByName(n);}
function root(){return DriveApp.getFolderById(prop('FOLDER_ID'));}
function table(){return sheet('견적 접수대장');}
function now(){return new Date().toISOString();}
function safe(x){const s=String(x==null?'':x);return /^[\s\u0000-\u001f]*[=+\-@]/.test(s)?"'"+s:s;}
function records(){const s=table(),n=s.getLastRow();return n<2?[]:s.getRange(2,15,n-1,1).getValues().map((v,i)=>v[0]?{i:i+2,r:JSON.parse(v[0])}:null).filter(Boolean);}
function find(id){return records().find(x=>x.r.id===id);}
function save(r,i){const d=r.data, done=r.status!=='uploading';const values=[r.id,r.received_at||r.created_at,d.name,d.phone,d.purpose+(d.other?' / '+d.other:''),d.year+'년 '+d.month+'월',d.region,d.products.map(x=>x.product+': '+x.models.join(', ')).join('\n'),done?r.files.map(x=>x.name).join('\n'):'첨부 중',d.note,r.reviewed_at?'확인':'미확인',STATUS[r.status],r.admin_note||'',r.purge_at||'',JSON.stringify(r)];const t=table(),idx=i||t.getLastRow()+1;t.getRange(idx,1,1,15).setValues([values.map(safe)]);return idx;}
function bytes64(s){return Utilities.base64Decode(s);}
function hash(b){return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,b));}
function checked(q){const x=find(q.id);if(!x||x.r.ticket_hash!==q.ticket_hash)throw Error('ticket');return x;}
function folder(r){return DriveApp.getFolderById(r.folder_id);}
function named(f,n){const it=f.getFilesByName(n);return it.hasNext()?it.next():null;}
function erase(id){const res=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(id),{method:'delete',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true});if(![204,404].includes(res.getResponseCode()))throw Error('delete failed');}
function trashParts(f){const it=f.getFiles(),ids=[];while(it.hasNext()){const x=it.next();if(x.getName().startsWith('part-'))ids.push(x.getId());}ids.forEach(erase);}
function deleteRecord(x){erase(x.r.folder_id);table().deleteRow(x.i);}
function addThreeMonths(d){const x=new Date(d.getTime()+9*3600000),day=x.getUTCDate();x.setUTCDate(1);x.setUTCMonth(x.getUTCMonth()+3);x.setUTCDate(Math.min(day,new Date(Date.UTC(x.getUTCFullYear(),x.getUTCMonth()+1,0)).getUTCDate()));return new Date(x.getTime()-9*3600000).toISOString();}
function mail(code,url){if(MailApp.getRemainingDailyQuota()<1)return 'failed';MailApp.sendEmail({to:alertEmail(),subject:'[LG노은점] 신규 비대면 견적 접수',body:'새로운 견적 신청이 접수되었습니다.\n접수번호: '+code+'\n관리자 페이지: '+url,name:'LG전자 베스트샵 노은점'});return 'accepted';}
function doPost(e){const reply=x=>ContentService.createTextOutput(JSON.stringify(x)).setMimeType(ContentService.MimeType.JSON);let lock;try{const q=JSON.parse(e.postData.contents),key=prop('GAS_SHARED_SECRET');if(!key||q.secret!==key)return reply({ok:false,error:'Unauthorized'});if(q.action==='health')return reply({ok:true,service:'LG NOEUN',version:5});if(q.action==='mail')return reply({ok:true,data:mail(q.code,q.url)});lock=LockService.getScriptLock();if(!lock.tryLock(15000))return reply({ok:false,error:'Busy'});const data=dispatch(q),flushAt=Date.now();SpreadsheetApp.flush();if(q.action==='direct')console.log(JSON.stringify({stage:'direct_flush',duration_ms:Date.now()-flushAt}));return reply({ok:true,data});}catch(err){return reply({ok:false,error:'Operation failed'});}finally{if(lock&&lock.hasLock())lock.releaseLock();}}
function rateMany(qs){const s=sheet('시스템 제한'),a=s.getDataRange().getValues(),t=Date.now();let next=a.length+1,ok=true;for(const q of qs){const i=a.findIndex((x,j)=>j>0&&x[0]===q.key),old=i>0?a[i]:null,n=old&&Number(old[2])>t?Number(old[1])+1:1,exp=old&&Number(old[2])>t?Number(old[2]):t+q.seconds*1000;s.getRange(i>0?i+1:next++,1,1,3).setValues([[q.key,n,exp]]);if(n>q.cap)ok=false;}return ok;}
function rate(q){return rateMany([q]);}
function firstBytes(b,ext){const v=b.slice(0,48).map(x=>x&255),str=(a,z)=>String.fromCharCode.apply(null,v.slice(a,z));if(v.length<8)return false;switch(ext){case 'jpg':case 'jpeg':return v[0]===255&&v[1]===216&&v[2]===255;case 'png':return [137,80,78,71,13,10,26,10].every((x,i)=>v[i]===x);case 'pdf':return str(0,5)==='%PDF-';case 'webp':return str(0,4)==='RIFF'&&str(8,12)==='WEBP';case 'heic':case 'heif':return str(4,8)==='ftyp'&&/(heic|heix|hevc|hevx|heim|heis|mif1|msf1)/.test(str(8,48));default:return false;}}
function cleanupOrphanDirect(list,t){
  const used=new Set(list.map(x=>x.r.folder_id).filter(Boolean));
  const cutoff=new Date(t-10800000).toISOString();
  const it=root().searchFolders("trashed = false and title contains 'direct-' and createdDate < '"+cutoff+"'");
  let removed=0;
  while(it.hasNext()&&removed<10){
    const f=it.next(),id=f.getId();
    if(!/^direct-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(f.getName())||used.has(id)||f.getDateCreated().getTime()>=t-10800000)continue;
    try{erase(id);removed++;}catch(err){console.warn('Orphan folder cleanup failed');}
  }
  return removed;
}
function dispatch(q){switch(q.action){
case 'limit':return rate(q);
case 'login-guard':{if(!rateMany([{key:q.ipKey,cap:5,seconds:900},{key:q.globalKey,cap:50,seconds:900}]))return 'limited';if(!q.otpKey)return 'invalid';return rate({key:q.otpKey,cap:1,seconds:120})?'ok':'limited';}
case 'direct':{
  const started=Date.now();
  let r=q.row,x=find(r.id),newDir=null;
  const foundAt=Date.now();
  if(x){
    if(x.r.ticket_hash!==r.ticket_hash||x.r.request_hash!==r.request_hash)throw Error('ticket');
    r=x.r;
    if(r.status!=='uploading')return {row:r,fresh:false};
  }
  if(Date.now()-Date.parse(r.created_at)>7200000)throw Error('expired');
  // Decode and validate before creating any files. The authenticated Vercel server also validates the request.
  if(!Array.isArray(q.encoded)||q.encoded.length!==r.files.length)throw Error('files');
  const decoded=r.files.map((f,i)=>{const b=bytes64(q.encoded[i]);if(b.length!==f.size||!firstBytes(b,f.ext))throw Error('file');return b;});
  if(!x){
    if(!rateMany([{key:q.rateKey,cap:8,seconds:3600},{key:q.globalKey,cap:80,seconds:3600}]))return {limited:true};
    // Prefix identifies incomplete one-request folders for recovery cleanup.
    // No temporary spreadsheet row or intermediate flush on the new direct path.
    newDir=root().createFolder('direct-'+r.id);r.folder_id=newDir.getId();
  }
  const preparedAt=Date.now(),dir=newDir||folder(r);
  for(let i=0;i<r.files.length;i++){
    const f=r.files[i],b=decoded[i],n='file-'+i+'.'+f.ext,old=newDir?null:named(dir,n);
    if(old){if(old.getSize()!==f.size||hash(old.getBlob().getBytes())!==hash(b))throw Error('different file');f.drive_id=old.getId();}
    else f.drive_id=dir.createFile(Utilities.newBlob(b,f.type,n)).getId();
  }
  const uploadedAt=Date.now();
  r.status='new';r.received_at=now();r.purge_at=null;
  save(r,x?x.i:undefined);
  console.log(JSON.stringify({stage:'direct',lookup_ms:foundAt-started,prepare_ms:preparedAt-foundAt,drive_ms:uploadedAt-preparedAt,sheet_write_ms:Date.now()-uploadedAt}));
  // doPost flushes the final sheet row under lock before replying to Vercel.
  return {row:r,fresh:true};
}
case 'fast-init':if(!rateMany([{key:q.rateKey,cap:8,seconds:3600},{key:q.globalKey,cap:80,seconds:3600}]))return false;
case 'create':{const r=q.row;if(find(r.id))throw Error('exists');r.folder_id=root().createFolder(r.id).getId();save(r);return true;}
case 'get':{const x=find(q.id);return x?x.r:null;}
case 'fast-part':if(!rate({key:q.rateKey,cap:100,seconds:3600}))return 'limited';
case 'part':{const x=find(q.id);if(!x||x.r.ticket_hash!==q.ticket_hash)return 'missing';const r=x.r;if(r.status!=='uploading'||Date.now()-Date.parse(r.created_at)>7200000)throw Error('expired');const f=r.files[q.index];if(!f||!Number.isInteger(q.part)||q.part<0||q.part>=Math.ceil(f.size/CHUNK))throw Error('part');const b=bytes64(q.base64),len=Math.min(CHUNK,f.size-q.part*CHUNK);if(b.length!==len||q.part===0&&!firstBytes(b,f.ext))return 'invalid';const dir=folder(r),n='part-'+q.index+'-'+q.part,old=named(dir,n);if(old){if(hash(old.getBlob().getBytes())!==hash(b))throw Error('different part');return true;}dir.createFile(Utilities.newBlob(b,'application/octet-stream',n));return true;}
case 'fast-finish':if(!rate({key:q.rateKey,cap:40,seconds:3600}))return 'limited';
case 'finish':{const x=find(q.id);if(!x||x.r.ticket_hash!==q.ticket_hash)return 'missing';const r=x.r;if(r.status!=='uploading')return {row:r,fresh:false};if(Date.now()-Date.parse(r.created_at)>7200000)throw Error('expired');const dir=folder(r);for(let i=0;i<r.files.length;i++){const f=r.files[i],n='file-'+i+'.'+f.ext,old=named(dir,n);if(old){if(old.getSize()!==f.size)throw Error('file size');f.drive_id=old.getId();continue;}let bytes=[];for(let j=0;j<Math.ceil(f.size/CHUNK);j++){const p=named(dir,'part-'+i+'-'+j);if(!p)throw Error('missing');bytes=bytes.concat(p.getBlob().getBytes());}if(bytes.length!==f.size)throw Error('size');f.drive_id=dir.createFile(Utilities.newBlob(bytes,f.type,n)).getId();}r.status='new';r.received_at=now();r.purge_at=null;r.parts_pending=true;save(r,x.i);return {row:r,fresh:true};}
case 'clean-parts':{const x=find(q.id);if(x&&x.r.parts_pending&&x.r.status!=='uploading'){trashParts(folder(x.r));x.r.parts_pending=false;save(x.r,x.i);}return true;}
case 'list':{if(q.auditAccess===true)sheet('시스템 기록').appendRow([now(),'list','']);const list=records().map(x=>x.r).filter(r=>r.status!=='uploading').reverse();return {list:list.slice(q.offset,q.offset+50),unreviewed:list.filter(r=>!r.reviewed_at).length,overdue:list.filter(r=>r.purge_at&&Date.parse(r.purge_at)<=Date.now()).length};}
case 'patch':{const x=find(q.id);if(!x||x.r.status==='uploading')throw Error('missing');if(q.expect&&Object.keys(q.expect).some(k=>JSON.stringify(x.r[k])!==JSON.stringify(q.expect[k])))return null;Object.assign(x.r,q.patch);save(x.r,x.i);return x.r;}
case 'filepart':{const x=find(q.id),f=x&&x.r.files[q.index];if(!f||x.r.status==='uploading'||!f.drive_id)throw Error('missing');const b=DriveApp.getFileById(f.drive_id).getBlob().getBytes(),start=q.part*CHUNK;if(!Number.isInteger(q.part)||start<0||start>=b.length)throw Error('part');return Utilities.base64Encode(b.slice(start,start+CHUNK));}
case 'delete':{const x=find(q.id);if(x)deleteRecord(x);return true;}
case 'mail':return mail(q.code,q.url);
case 'reminder':{const p=PropertiesService.getScriptProperties(),day=Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd');if(p.getProperty('REMINDER_DAY')===day)return true;if((q.due||q.stuck)&&MailApp.getRemainingDailyQuota()>0){MailApp.sendEmail({to:alertEmail(),subject:'[LG노은점] 견적 관리 확인 안내',body:'7일 이내 파기 예정 또는 기한 경과: '+q.due+'건\n알림 확인 필요: '+q.stuck+'건\n관리자 페이지: '+q.url});p.setProperty('REMINDER_DAY',day);}return true;}
case 'push-list':return sheet('시스템 푸시').getDataRange().getValues().slice(1).filter(x=>x[0]).map(x=>({id:x[0],subscription:JSON.parse(x[1])}));
case 'push-put':{const s=sheet('시스템 푸시'),a=s.getDataRange().getValues(),i=a.findIndex((x,j)=>j>0&&x[0]===q.id);if(i<0&&a.length>10)throw Error('max');s.getRange(i>0?i+1:s.getLastRow()+1,1,1,2).setValues([[q.id,JSON.stringify(q.subscription)]]);return true;}
case 'push-delete':{const s=sheet('시스템 푸시'),a=s.getDataRange().getValues(),i=a.findIndex((x,j)=>j>0&&x[0]===q.id);if(i>0)s.deleteRow(i+1);return true;}
case 'audit':sheet('시스템 기록').appendRow([now(),q.event,q.id||'']);return true;
case 'cleanup':{const t=Date.now();let old=records().filter(x=>x.r.status==='uploading'&&Date.parse(x.r.created_at)<t-10800000).slice(0,10).reverse();for(const x of old)deleteRecord(x);let list=records();try{cleanupOrphanDirect(list,t);}catch(err){console.warn('Orphan cleanup deferred');}for(const x of list.filter(x=>x.r.parts_pending&&x.r.status!=='uploading').slice(0,3)){try{trashParts(folder(x.r));x.r.parts_pending=false;save(x.r,x.i);}catch{}}for(const x of list){if(x.r.alert_state==='sending'&&Date.parse(x.r.alert_at)<t-600000){x.r.alert_state='uncertain';save(x.r,x.i);}}for(const [n,c,age] of [['시스템 제한',2,0],['시스템 기록',0,90*86400000]]){const s=sheet(n),a=s.getDataRange().getValues();for(let i=a.length-1;i>0;i--){if((n==='시스템 제한'?Number(a[i][c]):Date.parse(a[i][c]))<t-age)s.deleteRow(i+1);}}return {due:list.filter(x=>x.r.status!=='uploading'&&x.r.purge_at&&Date.parse(x.r.purge_at)<t+7*86400000).length,stuck:list.filter(x=>x.r.status!=='uploading'&&['waiting','failed','uncertain','partial'].includes(x.r.alert_state)).length};}
default:throw Error('action');}}
