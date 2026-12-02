// Exercise the production Pages handler with loopback Auth/Firestore and real SQLite statements.
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import {randomInt} from 'node:crypto';
import {onRequestPost} from '../functions/api/pin.js';

export async function pinHarness() {
  assert.equal(process.env.GCLOUD_PROJECT,'dynodyn-staging');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:49111');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:49110');
  const auth='http://127.0.0.1:49110/identitytoolkit.googleapis.com/v1/accounts:';
  const base='http://127.0.0.1:49111/v1/projects/dynodyn-staging/databases/(default)/documents';
  const sqlite=new DatabaseSync(':memory:');
  sqlite.exec('CREATE TABLE attempts(bucket TEXT PRIMARY KEY, until_ms INTEGER NOT NULL,n INTEGER NOT NULL)');
  const pins=Array.from(new Set(Array.from({length:10},()=>String(randomInt(1000000,9999999))))).slice(0,3);
  const env={PIN_SUPERVISOR:pins[0],PIN_OPERATOR:pins[1],PIN_MONITORING:pins[2],
    FIREBASE_WEB_KEY:'demo-key',PIN_ISSUER_EMAIL:crypto.randomUUID()+'@example.test',PIN_ISSUER_PASSWORD:crypto.randomUUID(),
    PIN_LIMITS:{prepare:sql=>({bind:(...args)=>({run:()=>({success:true,meta:sqlite.prepare(sql).run(...args)})})})}};
  const post=async(method,body)=>(await fetch(auth+method+'?key=demo-key',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
  const issuer=await post('signUp',{email:env.PIN_ISSUER_EMAIL,password:env.PIN_ISSUER_PASSWORD,returnSecureToken:true});
  assert.ok(issuer.localId);
  const fields={enabled:{booleanValue:true},issuerUid:{stringValue:issuer.localId},sessionHours:{integerValue:'8'},
    operatorStations:{arrayValue:{values:['D1','GLT-E','GLT-PT','TB1'].map(stringValue=>({stringValue}))}}};
  async function write(path,fields){
    const response=await fetch(base+'/'+path,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields})});
    assert.ok(response.ok,await response.text());
  }
  await write('systemConfig/manualAccess',{enabled:{booleanValue:true}});
  await write('systemConfig/pinAccess',fields);
  const origin='https://dynodyn-staging.pages.dev';
  async function invoke(body,ip='192.0.2.1',site=origin) {
    const request=new Request(origin+'/api/pin',{method:'POST',headers:{Origin:site,'Content-Type':'application/json','CF-Connecting-IP':ip},body:JSON.stringify(body)});
    const original=globalThis.fetch;
    globalThis.fetch=(url,options)=>{
      if(url.startsWith('https://identitytoolkit.googleapis.com/v1/accounts:')) return original(url.replace('https://identitytoolkit.googleapis.com/v1/accounts:',auth),options);
      if(url.startsWith('https://firestore.googleapis.com/v1/projects/dynodyn-staging/databases/(default)/documents/')) return original(base+url.split('/documents')[1],options);
      throw Error('Non-emulator URL');
    };
    try{return await onRequestPost({request,env});}finally{globalThis.fetch=original;}
  }
  return {env,invoke,post,write,base,fields};
}
