import assert from 'node:assert/strict';
import test from 'node:test';
import {roomMaster,referenceProducts,unitModelMaster,receivingProducts,compatibilityReference,compatibilityDraftId} from '../src/services/roomMaster.ts';
test('reference catalog retains exact product IDs, 32 models, ten rooms and candidate mappings',()=>{
  assert.equal(referenceProducts.length,169);
  assert.equal(new Set(referenceProducts.map(p=>p.id)).size,169);
  assert.equal(unitModelMaster.length,32);
  assert.equal(roomMaster.length,10);
  const counts={};
  for(const p of referenceProducts)counts[p.compGroup]=(counts[p.compGroup]??0)+1;
  assert.deepEqual(counts,{Engine:23,'PT-PPM':108,Cylinder:38});
  const p=referenceProducts.find(p=>p.id==='pm-engine-hd7857-engineassy');
  assert.deepEqual(compatibilityReference(p).rooms,['D1','D2','D3']);
  assert.ok(compatibilityReference(p).issues.length);
  assert.equal(compatibilityDraftId(p.id),'compat-'+p.id);
});
test('manual reference receiving excludes Cylinder and respects live inactive products',()=>{
  const engine=referenceProducts.find(p=>p.id==='pm-engine-hd7857-engineassy');
  assert.equal(receivingProducts([],'Engine',true).length,23);
  assert.equal(receivingProducts([],'Power Train',true).length,108);
  assert.equal(receivingProducts([],'Engine',false).length,0);
  assert.equal(receivingProducts([{...engine,active:false}],'Engine',true).length,22);
  const live=receivingProducts([{...engine,component:'Engine Assy approved'}],'Engine',true).find(p=>p.id===engine.id);
  assert.equal(live.source,'live');assert.equal(live.component,'Engine Assy approved');
  assert.equal(receivingProducts([engine],'Engine',false).length,1);
  const cyl=referenceProducts.find(p=>p.compGroup==='Cylinder');
  assert.equal(receivingProducts([cyl],'Power Train',false).length,0);
});

test('TB-CYL receiving only exposes Cylinder and Suspension catalog rows',()=>{
  const rows=receivingProducts(referenceProducts,'Power Train',false,true);
  assert.equal(rows.length,38);
  assert.ok(rows.every(p=>p.compGroup==='Cylinder'));
});
