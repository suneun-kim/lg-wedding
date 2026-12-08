export async function gas(action,args={}){
 const raw=process.env.GAS_WEB_APP_URL,secret=process.env.GAS_SHARED_SECRET;
 const url=new URL(raw);if(url.origin!=='https://script.google.com'||url.username||url.password||url.search||url.hash||!/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)||!secret)throw Error('Google config');
 const signal=AbortSignal.timeout(45000);let r=await fetch(url,{method:'POST',redirect:'manual',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({action,secret,...args})});
 if([301,302,303].includes(r.status)){const to=new URL(r.headers.get('location'),url);if(to.origin!=='https://script.googleusercontent.com'||to.username||to.password)throw Error('Google redirect');r=await fetch(to,{method:'GET',redirect:'error',signal});}
 if(!r.ok)throw Error('Google response');const j=await r.json();if(j.ok!==true)throw Error('Google operation');return j.data;
}
