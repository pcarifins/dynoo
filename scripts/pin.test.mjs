import assert from 'node:assert/strict';
import {test} from 'node:test';
import {pinHarness} from './pin-emulator.mjs';

test('Pages PIN verification, role grants, throttling, monitoring isolation and revocation',async()=>{
  const {env,invoke,post,write,base,fields}=await pinHarness();
  for(const [index,role] of ['operator','supervisor','monitoring'].entries()){
    const {idToken,localId}=await post('signUp',{returnSecureToken:true});
    const input={idToken,role,pin:env['PIN_'+role.toUpperCase()]};
    const ip='192.0.2.'+(index+10);
    assert.equal((await invoke(input,ip,'https://example.test')).status,403);
    assert.equal((await invoke({...input,pin:'0'.repeat(10)},ip)).status,401);
    assert.equal((await invoke({...input,role:'admin'},ip)).status,400);
    if(role==='operator') {
      assert.equal((await invoke(input,ip)).status,403);
      await write('operatorDevices/'+localId,{stationCode:{stringValue:'D1'}});
    }
    const response=await invoke(input,ip);
    assert.equal(response.status,200,await response.text());
    const headers={Authorization:'Bearer '+idToken,'Content-Type':'application/json'};
    const profile=(await (await fetch(base+'/staff/'+localId,{headers})).json()).fields;
    assert.equal(profile.role.stringValue,role);
    assert.ok(profile.pinIssued.booleanValue);
    if(role==='operator'){
      assert.deepEqual(profile.stationCodes.arrayValue.values,[{stringValue:'D1'}]);
      await write('operatorDevices/'+localId,{stationCode:{stringValue:'D2'}});
      assert.equal((await fetch(base+'/jobOrders/ACTUAL-123',{headers})).status,403);
    }
    assert.equal((await fetch(base+'/staff/'+localId,{method:'PATCH',headers,body:JSON.stringify({fields:{...profile,role:{stringValue:'admin'}}})})).status,403);
    if(role==='monitoring'){
      const order=await fetch(base+'/jobOrders/ACTUAL-123',{headers});
      assert.equal(order.status,200);
      const body={fields:(await order.json()).fields};
      assert.equal((await fetch(base+'/jobOrders/ACTUAL-123',{headers,method:'PATCH',body:JSON.stringify(body)})).status,403);
      await write('systemConfig/pinAccess',{...fields,enabled:{booleanValue:false}});
      assert.equal((await fetch(base+'/jobOrders/ACTUAL-123',{headers})).status,403);
      await write('systemConfig/pinAccess',fields);
      await write('staff/'+localId,{...profile,expiresAt:{timestampValue:new Date(0).toISOString()}});
      assert.equal((await fetch(base+'/jobOrders/ACTUAL-123',{headers})).status,403);
      assert.equal((await invoke({...input,renew:true},'192.0.2.120')).status,200);
      assert.equal((await fetch(base+'/jobOrders/ACTUAL-123',{headers})).status,200);
      await write('staff/'+localId,{...profile,active:{booleanValue:false}});
      assert.equal((await fetch(base+'/jobOrders/ACTUAL-123',{headers})).status,403);
    }
  }
  for(let n=0;n<7;n++)assert.equal((await invoke({role:'operator',pin:'0'.repeat(10),idToken:'invalid'},'192.0.2.150')).status,n===6?429:401);
});
