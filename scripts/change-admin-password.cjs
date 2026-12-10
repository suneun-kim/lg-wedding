const crypto=require('node:crypto');
const readline=require('node:readline');
const {Writable}=require('node:stream');
const silent=new Writable({write(c,e,cb){cb()}});
const rl=readline.createInterface({input:process.stdin,output:silent,terminal:true});
function ask(message){process.stdout.write(message);return new Promise(resolve=>rl.question('',v=>{process.stdout.write('\n');resolve(v)}))}
(async()=>{try{const p=await ask('New password (12+ characters): ');const q=await ask('Repeat password: ');if(p!==q||p.length<12||p.length>256)throw Error('Passwords must match and be 12-256 characters.');const salt=crypto.randomBytes(16);console.log('ADMIN_PASSWORD_HASH='+salt.toString('hex')+':'+crypto.scryptSync(p,salt,32).toString('hex'));console.log('Update only ADMIN_PASSWORD_HASH in Vercel Production and redeploy. Keep TOTP unchanged.');}catch(e){console.error(e.message);process.exitCode=1}finally{rl.close()}})();
