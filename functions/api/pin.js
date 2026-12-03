// Pages server runtime only. Firebase REST calls use the same rules as SDK calls.
const origin = 'https://dynodyn-staging.pages.dev';
const project = 'dynodyn-staging';
const roles = ['operator', 'supervisor', 'monitoring'];
const encode = value => new TextEncoder().encode(value);
const reply = (status, message) => Response.json({message}, {status,headers:{'Cache-Control':'no-store'}});

async function digest(value) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256',encode(value)));
}

async function matches(value, secret) {
  const key = await crypto.subtle.importKey('raw', await digest(secret), {name:'HMAC',hash:'SHA-256'}, false,['sign','verify']);
  const signature = await crypto.subtle.sign('HMAC',key,encode(secret));
  return crypto.subtle.verify('HMAC',key,signature,encode(value));
}

// Fixed rolling windows; a single conditional UPSERT reserves each attempt atomically.
async function reserve(db, key, maximum) {
  const now = Date.now();
  const result = await db.prepare(`INSERT INTO attempts(bucket, until_ms, n) VALUES (?, ?, 1)
    ON CONFLICT(bucket) DO UPDATE SET
    n=CASE WHEN until_ms<=? THEN 1 ELSE n+1 END,
    until_ms=CASE WHEN until_ms<=? THEN excluded.until_ms ELSE until_ms END
    WHERE until_ms<=? OR n<?`).bind(key,now+900000,now,now,now,maximum).run();
  return result.success && result.meta.changes === 1;
}

export async function onRequestPost({request,env}) {
  if (new URL(request.url).origin !== origin || request.headers.get('Origin') !== origin) return reply(403,'Staging access only.');
  try {
    if (!request.headers.get('Content-Type')?.startsWith('application/json')) return reply(400,'Expected JSON.');
    const ip = request.headers.get('CF-Connecting-IP');
    if (!ip || !env.PIN_LIMITS) return reply(503,'PIN service unavailable.');
    const ipHash = await digest(ip);
    // Bound storage to 4096 network buckets; collisions share a stricter allowance.
    if (!await reserve(env.PIN_LIMITS,'ip-'+((ipHash[0]<<4)|(ipHash[1]>>4)),6)) return reply(429,'Too many attempts. Retry in 15 minutes.');
    if (Number(request.headers.get('Content-Length')) > 12000) return reply(413,'Request too large.');
    const {role,pin,idToken,renew} = await request.json();
    if (!roles.includes(role) || typeof pin !== 'string' || !/^\d{6,16}$/.test(pin) || typeof idToken !== 'string' || idToken.length>8192) return reply(400,'Invalid sign-in request.');
    const secrets = roles.map(r=>env['PIN_'+r.toUpperCase()]);
    if (secrets.some(s=>typeof s !== 'string' || !/^\d{6,16}$/.test(s)) || new Set(secrets).size!==3) return reply(503,'Configure three distinct role PINs.');
    if (!await reserve(env.PIN_LIMITS,'role-'+role,50)) return reply(429,'Too many attempts. Retry in 15 minutes.');
    if (!await matches(pin,secrets[roles.indexOf(role)])) return reply(401,'Invalid PIN.');
    async function auth(method,body) {
      const response = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+method+'?key='+encodeURIComponent(env.FIREBASE_WEB_KEY),{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
      if (!response.ok) throw Error('Authentication service unavailable');
      return response.json();
    }
    const {users} = await auth('lookup',{idToken});
    // accounts:lookup validates the supplied ID token before we inspect its claims.
    const claims = JSON.parse(atob(idToken.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));
    const uid = users?.[0]?.localId;
    if (!uid || uid!==claims.sub || claims.aud!==project || claims.firebase?.sign_in_provider!=='anonymous') return reply(403,'A staging browser session is required.');
    const issuer = await auth('signInWithPassword',{email:env.PIN_ISSUER_EMAIL,password:env.PIN_ISSUER_PASSWORD,returnSecureToken:true});
    const base='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents';
    const headers={Authorization:'Bearer '+issuer.idToken,'Content-Type':'application/json'};
    const config=await fetch(base+'/systemConfig/pinAccess',{headers,signal:AbortSignal.timeout(8000)});
    if (!config.ok) return reply(503,'PIN access unavailable.');
    const {fields}=await config.json();
    if (!fields?.enabled?.booleanValue) return reply(403,'PIN access is closed.');
    const hours=Number(fields.sessionHours?.integerValue);
    if (!Number.isInteger(hours)||hours<1||hours>24) return reply(503,'Invalid session configuration.');
    const registration=await fetch(base+'/operatorDevices/'+encodeURIComponent(uid),{headers,signal:AbortSignal.timeout(8000)});
    if (!registration.ok && registration.status!==404) return reply(503,'Device registration could not be verified.');
    const station=registration.ok ? (await registration.json()).fields?.stationCode?.stringValue : undefined;
    if (role==='operator' && !['GLT-E','GLT-PT','D1','D2','D3','TB-CYL','MB','TB1','TB2','TB3'].includes(station)) {
      return reply(403,'This browser is not registered for operator access. Ask an administrator to register its device UID.');
    }
    if (station && role!=='operator') return reply(403,'This browser is registered for operator access.');
    const grant={active:{booleanValue:true},manualOnly:{booleanValue:true},pinIssued:{booleanValue:true},
      role:{stringValue:role},displayName:{stringValue:'Shared '+role+' · '+uid},
      stationCodes:role==='operator'?{arrayValue:{values:[{stringValue:station}]}}:{arrayValue:{}},
      expiresAt:{timestampValue:new Date(Date.now()+hours*3600000).toISOString()}};
    const target = renew === true ? '/staff/'+encodeURIComponent(uid)+'?currentDocument.exists=true' : '/staff?documentId='+encodeURIComponent(uid);
    const saved=await fetch(base+target,{method:renew === true ? 'PATCH' : 'POST',headers,body:JSON.stringify({fields:grant}),signal:AbortSignal.timeout(8000)});
    return saved.ok ? reply(200,'Authorized') : reply(403,'Grant unavailable. Check staging switches or sign in again.');
  } catch { return reply(503,'PIN service unavailable. Check the network and retry.'); }
}
