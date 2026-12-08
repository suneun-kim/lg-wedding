// Temporary, read-only connectivity probe. Never return credentials or customer data.
export default async function handler(req, res) {
  const reply = (status, data) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60');
    return res.status(status).end(JSON.stringify(data));
  };
  if (req.method !== 'GET') return reply(405, {ok:false, error:'METHOD_NOT_ALLOWED'});
  const {GAS_WEB_APP_URL: raw, GAS_SHARED_SECRET: secret} = process.env;
  if (!raw || !secret) return reply(503, {ok:false, error:'MISSING_CONFIG'});
  try {
    const url = new URL(raw);
    if (url.origin !== 'https://script.google.com' || url.username || url.password || url.search || url.hash || !/^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url.pathname)) {
      return reply(503, {ok:false, error:'INVALID_WEB_APP_URL'});
    }
    const signal = AbortSignal.timeout(20000);
    let response = await fetch(url, {method:'POST', redirect:'manual', signal, headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:'health', secret})});
    // Apps Script ContentService responds with a one-time Googleusercontent redirect.
    if ([301,302,303].includes(response.status)) {
      const target = new URL(response.headers.get('location'), url);
      if (target.origin !== 'https://script.googleusercontent.com' || target.username || target.password) return reply(503, {ok:false, error:'CHECK_WEB_APP_ACCESS'});
      response = await fetch(target, {method:'GET', redirect:'error', signal});
    }
    if (!response.ok) return reply(503, {ok:false, error:'GOOGLE_RESPONSE_ERROR'});
    const result = await response.json();
    if (result.ok === true && result.service === 'LG NOEUN') return reply(200, {ok:true, google:'connected', intake:'disabled'});
    return reply(503, {ok:false, error:result.error === 'Unauthorized' ? 'CHECK_SHARED_SECRET' : 'CHECK_WEB_APP_CODE'});
  } catch {
    return reply(503, {ok:false, error:'CONNECTION_FAILED'});
  }
}
