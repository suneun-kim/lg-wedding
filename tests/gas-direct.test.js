import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../Google-Code.gs',import.meta.url),'utf8');
const id='12345678-1234-4234-8234-123456789abc';
function harness(){
 const bytes=Buffer.from('%PDF-1.7 example');
 let rows=new Map(),dirs=[],events=[],fail=false,limited=false,erased=[];
 const iterator=a=>{let i=0;return {hasNext:()=>i<a.length,next:()=>a[i++]}};
 const lock={tryLock:()=>true,hasLock:()=>true,releaseLock:()=>events.push('unlock')};
 const context=vm.createContext({console:{log(){},warn(){}},SpreadsheetApp:{flush(){events.push('flush')}},LockService:{getScriptLock:()=>lock},ContentService:{MimeType:{JSON:'json'},createTextOutput(s){return{setMimeType(){return JSON.parse(s)}}}},Utilities:{base64Decode:s=>Array.from(Buffer.from(s,'base64')),newBlob:(b,t,n)=>({b,t,n})}});
 vm.runInContext(source,context);
 context.prop=()=> 'test-secret';
 context.find=id=>rows.get(id)||null;
 context.rateMany=()=>{events.push('rate');return !limited};
 context.save=(r,i)=>{events.push('save');rows.set(r.id,{i:i||2,r:structuredClone(r)});return i||2};
 function makeDir(name,age=0){const d={name,id:'folder-'+dirs.length,created:new Date(Date.now()-age),files:new Map(),getId(){return this.id},getName(){return this.name},getDateCreated(){return this.created},createFile(blob){events.push('file');if(fail)throw Error('disk');const f={getId:()=>d.id+'/'+blob.n,getSize:()=>blob.b.length,getBlob:()=>({getBytes:()=>blob.b})};this.files.set(blob.n,f);return f;}};dirs.push(d);return d;}
 context.root=()=>({createFolder(n){events.push('folder');return makeDir(n)},searchFolders:()=>iterator(dirs)});
 context.folder=r=>dirs.find(d=>d.id===r.folder_id);
 context.named=(d,n)=>d.files.get(n)||null;
 context.erase=id=>erased.push(id);
 const q=()=>({action:'direct',secret:'test-secret',row:{id,ticket_hash:'ticket',request_hash:'request',created_at:new Date().toISOString(),status:'uploading',files:[{size:bytes.length,type:'application/pdf',ext:'pdf'}]},encoded:[bytes.toString('base64')]});
 const call=q=>context.doPost({postData:{contents:JSON.stringify(q)}});
 return {context,rows,dirs,events,erased,makeDir,q,call,setFail:v=>fail=v,setLimited:v=>limited=v};
}
test('direct path persists only one final row after file creation, flushes before unlocking, replay is idempotent',()=>{const h=harness(),q=h.q(),r=h.call(q);assert.equal(r.ok,true);assert.equal(r.data.row.status,'new');assert.equal(r.data.fresh,true);assert.deepEqual(h.events,['rate','folder','file','save','flush','unlock']);assert.equal(h.rows.size,1);assert.equal(h.dirs.length,1);h.events.length=0;assert.equal(h.call(q).data.fresh,false);assert.deepEqual(h.events,['flush','unlock']);assert.equal(h.dirs.length,1);const bad=h.q();bad.row.ticket_hash='other';assert.equal(h.call(bad).ok,false);});
test('drive failure cannot acknowledge a submission; retry completes one record; cleanup only removes old unreferenced direct folders',()=>{const h=harness(),q=h.q();h.setFail(true);assert.equal(h.call(q).ok,false);assert.equal(h.rows.size,0);assert.equal(h.dirs.length,1);h.setFail(false);assert.equal(h.call(q).ok,true);assert.equal(h.rows.size,1);assert.equal(h.dirs.length,2);h.dirs[0].created=new Date(Date.now()-4*3600000);h.dirs[1].created=new Date(Date.now()-4*3600000);const unrelated=h.makeDir('other',4*3600000),young=h.makeDir('direct-'+id);h.context.cleanupOrphanDirect(Array.from(h.rows.values()),Date.now());assert.deepEqual(h.erased,[h.dirs[0].id]);assert(!h.erased.includes(unrelated.id));assert(!h.erased.includes(young.id));});
test('direct path validates before creating folder; rate limit rejects; existing incomplete old row resumes',()=>{const h=harness();let q=h.q();q.encoded=[Buffer.alloc(q.row.files[0].size).toString('base64')];assert.equal(h.call(q).ok,false);assert.equal(h.dirs.length,0);h.setLimited(true);assert.equal(h.call(h.q()).data.limited,true);assert.equal(h.dirs.length,0);h.setLimited(false);q=h.q();const d=h.makeDir(id);h.rows.set(id,{i:2,r:{...q.row,folder_id:d.id}});h.events.length=0;assert.equal(h.call(q).ok,true);assert.deepEqual(h.events,['file','save','flush','unlock']);assert.equal(h.dirs.length,1);});
