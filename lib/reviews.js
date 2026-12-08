function decode(s){const named={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',hellip:'…',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“'};return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,k)=>{if(k[0]!=='#')return named[k.toLowerCase()]??m;const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):m;});}
// Fail closed: only take clearly marked visitor-review blocks, never guess an author or date.
export function parseReviews(html,now=Date.now()){
 const text=decode(String(html).replace(/<!--[\s\S]*?-->/g,'').replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,'').replace(/<(?:br\b[^>]*|\/(?:div|p|li|article|section|h[1-6]|span|button)\s*)>/gi,'\n').replace(/<[^>]*>/g,''));
 const markers=[...text.matchAll(/네이버\s*플레이스\s*방문자\s*(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/g)];
 const out=[],seen=new Set();for(let i=0;i<markers.length;i++){
  const m=markers[i],date=`${m[1]}-${m[2].padStart(2,'0')}-${m[3].padStart(2,'0')}`;const ms=Date.parse(date+'T00:00:00+09:00');if(!Number.isFinite(ms)||new Date(ms+9*3600000).toISOString().slice(0,10)!==date||ms>now||now-ms>60*86400000)continue;
  let chunk=text.slice(m.index+m[0].length,markers[i+1]?.index??text.length);const label=chunk.match(/^\s*매장\s*리뷰\s*/);if(!label)continue;
  chunk=chunk.slice(label[0].length).split(/(?:\n\s*(?:더\s*보기|리뷰\s*쓰기|이용약관|개인정보\s*처리방침|맨\s*위로|고객센터|목록으로|LG전자\s*서비스\s*이용약관)\s*(?:\n|$))/)[0].trim();
  const lines=chunk.split(/\n+/).map(x=>x.trim()).filter(Boolean);if(!lines.length||lines.length>12)continue;
  const body=lines.join('\n');if(body.length<5||body.length>2500||seen.has(date+body)||/네이버\s*플레이스\s*방문자|개인정보\s*처리방침|고객센터\s*\d{3,}/.test(body))continue;seen.add(date+body);out.push({date,body});
 }
 return out.sort((a,b)=>b.date.localeCompare(a.date)).slice(0,20);
}
