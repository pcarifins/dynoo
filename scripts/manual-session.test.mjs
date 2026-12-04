import {pinHarness} from './pin-emulator.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore, runTransaction, getDocFromServer, getDocsFromServer, collection, doc, setDoc, serverTimestamp, terminate } from 'firebase/firestore';
import { approveRoomProposal, referenceProducts } from '../src/services/roomMaster.ts';
import { createWorkflow } from '../src/services/workflow.ts';
import { saveDraft } from '../src/services/catalog.ts';
import { publishSheet } from '../src/services/checksheets.ts';
import { subscribeKpiFeeds } from '../src/services/kpiFeeds.ts';
import { calculateKpis, witaRange, witaDay } from '../src/services/kpi.ts';
import { loadCertificateEvidence } from '../src/services/certificate.ts';
import { subscribeWorkspace } from '../src/services/db.ts';

const projectId = 'dynodyn-staging';
const endpoint = '127.0.0.1:49111';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, endpoint);
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:49110');
assert.equal(process.env.GCLOUD_PROJECT, projectId);
const apps = [];
async function actor(password = false) {
  const app = initializeApp({projectId, apiKey: 'demo-key'}, crypto.randomUUID());
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:49110', {disableWarnings:true});
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 49111);
  apps.push({app,db});
  const {user} = password ? await createUserWithEmailAndPassword(auth, crypto.randomUUID()+'@example.test',crypto.randomUUID()) : await signInAnonymously(auth);
  return {user,uid:user.uid, db, flow:createWorkflow(db,user.uid)};
}
async function write(path, fields) {
  const response = await fetch('http://' + endpoint + '/v1/projects/' + projectId + '/databases/(default)/documents/' + path, {
    method:'PATCH', headers:{Authorization:'Bearer owner','Content-Type':'application/json'}, body:JSON.stringify({fields})});
  assert.ok(response.ok, await response.text());
}
async function grant(actor,role,stations=[],expires=Date.now()+3600000) {
  await write('staff/'+actor.uid,{role:{stringValue:role},displayName:{stringValue:role},active:{booleanValue:true},
    manualOnly:{booleanValue:role!=='admin'},expiresAt:{timestampValue:new Date(expires).toISOString()},
    stationCodes:{arrayValue:{values:stations.map(stringValue=>({stringValue}))}}});
}
const denied = (promise) => assert.rejects(promise,{code:'permission-denied'});
test('authorized devices complete shared TEST orders, reconcile live metrics and lose access on expiry or revocation', async () => {
 try {
  const admin = await actor(true);
  let operator = await actor(), supervisor = await actor();
  const dyno=await actor();
  await grant(dyno,'operator',['D1']);
  await grant(admin,'admin');
  await admin.flow.initializeMasterData();
  const list = () => getDocsFromServer(collection(operator.db,'workstations'));
  await denied(list());
  await denied(setDoc(doc(operator.db,'staff',operator.uid),{active:true, role:'admin'}));
  await grant(operator,'operator',['GLT-E']); await grant(supervisor,'supervisor');
  await denied(list());
  await write('systemConfig/manualAccess',{enabled:{booleanValue:true}});
  await list();
  await denied(getDocsFromServer(collection(operator.db,'jobOrders')));
  await denied(getDocFromServer(doc(operator.db,'jobOrders','UAT-PRIVATE')));
  const drafts = JSON.parse(readFileSync(new URL('../docs/phase-7/test-only-drafts.json',import.meta.url)));
  for(const [table,records] of Object.entries(drafts))
    for(const [id,record] of Object.entries(records)) await saveDraft(admin.db,table,id,record,0);
  for(const id of Object.keys(drafts.catalogRelationships)) await publishSheet(admin.db,admin.uid,id);
  async function approve(productId, station) {
    await saveDraft(admin.db,'catalogRelationships','compat-'+productId,
      {kind:'ROOM_COMPATIBILITY_DRAFT',productId,proposedStationCodes:[station]},0);
    await approveRoomProposal(admin.db,productId,1,admin.uid);
  }
  await approve('test-engine','D1');
  const joId='TEST-PHASE7';
  await operator.flow.createJobOrder({joNumber:joId, productId:'test-engine',model:'TEST-ENGINE',componentName:'TEST Engine assembly',serialNumber:'ACCEPTANCE', group:'Engine',priority:'Normal'});
  let version=0;
  const finish = async (testType,stationCode,result) => {
    const input={joId,testType,stationCode,workflowVersion:version++};
    const tester=testType==='GLT'?operator:dyno;
    await tester.flow.startTest(input);
    await tester.flow.submitDigital({...input, workflowVersion:version++,revisionId:'test-engine--'+testType+'--1',answers:{observation:result,...(testType==='Performance'?Object.fromEntries(Array.from({length:7},(_,i)=>['reading'+(i+1),1])):{})},notes:'Manual session test'});
  };
  await finish('GLT','GLT-E','GOOD');
  await supervisor.flow.allocateWorkstation({joId,workflowVersion:version++,stationCode:'D1',queueOrder:1});
  await finish('Performance','D1','NG');
  await supervisor.flow.authorizeRetest({joId,workflowVersion:version++,correctiveAction:'Acceptance retest'});
  await finish('Performance','D1','GOOD');
  await denied(setDoc(doc(operator.db,'systemConfig','coreTrial'),{enabled:true}));
  await write('systemConfig/coreTrial',{enabled:{booleanValue:true}});
  const harness=await pinHarness();
  operator=await actor(); supervisor=await actor();
  const gpt=await actor(), pinDyno=await actor(), bench=await actor();
  for(const [client,stationCode] of [[operator,'GLT-E'],[gpt,'GLT-PT'],[pinDyno,'D1'],[bench,'TB1']]) {
    await harness.write('operatorDevices/'+client.uid,{stationCode:{stringValue:stationCode}});
  }
  for(const [role,client] of [['operator',operator],['operator',gpt],['operator',pinDyno],['operator',bench],['supervisor',supervisor]]) {
    const response=await harness.invoke({role,pin:harness.env['PIN_'+role.toUpperCase()],idToken:await client.user.getIdToken()});
    assert.equal(response.status,200,await response.text());
  }
  for (const [group,joId,glt,station] of [['Engine','ACTUAL-123','GLT-E','D1'],['Power Train','DUMMY-456','GLT-PT','TB1']]) {
    const product=referenceProducts.find(p=>p.group===group && p.compGroup!=='Cylinder');
    await saveDraft(admin.db,'catalogProducts',product.id,product,0);
    await approve(product.id,station);
    const order={group,joNumber:joId,model:product.unitModel,componentName:product.component,productId:product.id,
      expectedManual:true,assemblyDate:'2020-01-01',serialNumber:'',priority:'Normal'};
    const receiver=glt==='GLT-E'?operator:gpt;
    const tester=station==='D1'?pinDyno:bench;
    await assert.rejects(supervisor.flow.createJobOrder(order),/role/);
    await assert.rejects(tester.flow.createJobOrder(order),/GLT station/);
    await assert.rejects((glt==='GLT-E'?gpt:operator).flow.createJobOrder(order),/GLT station/);
    await receiver.flow.createJobOrder(order);
    await assert.rejects(receiver.flow.createJobOrder(order),/already exists/);
    let version=0;
    async function run(testType,stationCode,result) {
      const input={joId,testType,stationCode};
      const currentTester=testType==='GLT'?receiver:tester;
      await currentTester.flow.startTest({...input,workflowVersion:version++});
      await currentTester.flow.submitManual({...input,workflowVersion:version++,result,notes:'Observed trial result'});
    }
    if(group==='Power Train'){
      await run('GLT',glt,'NG');
      await supervisor.flow.authorizeRetest({joId,workflowVersion:version++,correctiveAction:'Corrected GLT finding'});
    }
    await run('GLT',glt,'GOOD');
    const allocation={joId,workflowVersion:version++,stationCode:station,queueOrder:1};
    const allocations=await Promise.allSettled([supervisor.flow.allocateWorkstation(allocation),
      supervisor.flow.allocateWorkstation({...allocation,queueOrder:2})]);
    assert.equal(allocations.filter(r=>r.status==='fulfilled').length,1);
    if(group==='Power Train'){
      await run('Performance',station,'NG');
      await supervisor.flow.authorizeRetest({joId,workflowVersion:version++,correctiveAction:'Corrected trial finding'});
      await write('systemConfig/coreTrial',{enabled:{booleanValue:false}});
    }
    await run('Performance',station,'GOOD');
    const saved=(await getDocFromServer(doc(operator.db,'jobOrders',joId))).data();
    assert.equal(saved.status,'Done');
    assert.equal(saved.inspectionMode,'manual');
    const last=(await getDocFromServer(doc(operator.db,'testingAttempts',saved.lastAttemptId))).data();
    assert.deepEqual(last.measurements,{});
    assert.equal(last.inspectionMode,'manual');
    await assert.rejects(loadCertificateEvidence(operator.db,operator.uid,joId),/Manual judgment/);
  }
  const evidence=await loadCertificateEvidence(operator.db,operator.uid,joId);
  assert.equal(evidence.mode,'GOOD after retest');
  const range=witaRange(witaDay(Date.now()),witaDay(Date.now()));
  for(const scope of ['manual','operations']) {
    const db=scope==='manual'?supervisor.db:admin.db;
    const feed=await new Promise((resolve,reject)=>{
      const stop=subscribeKpiFeeds(db,range,f=>{
        if(f.error) {stop(); reject(Error(f.error));}
        else if(!f.loading&&!f.cached){stop();resolve(f.data);}
      },scope);
    });
    const kpi=calculateKpis({...feed,related:[],active:[],stations:[],range,scope,grain:'day',dimension:'group',filters:{group:'',model:'',product:''}});
    assert.equal(kpi.completed,3); assert.equal(kpi.received,kpi.completed);
    assert.equal(kpi.ngOrders,2);
    assert.deepEqual(kpi.firstPass,{numerator:1,denominator:3});
    assert.deepEqual(kpi.retestRate,{numerator:2,denominator:3});
    assert.equal(kpi.durations.total.known,3);
  }
  await new Promise((resolve,reject)=>{
    const ready=new Set();
    const stop=subscribeWorkspace(e=>{
      if(e.error){stop(); reject(Error(e.error));}
      else if(!e.fromCache){ready.add(e.feed);if(ready.size===4){stop();resolve();}}
    },operator.db,'manual');
  });
  await write('systemConfig/coreTrial',{enabled:{booleanValue:true}});
  const cylinder=await actor();
  await harness.write('operatorDevices/'+cylinder.uid,{stationCode:{stringValue:'TB-CYL'}});
  const cylinderPin=await harness.invoke({role:'operator',pin:harness.env.PIN_OPERATOR,idToken:await cylinder.user.getIdToken()});
  assert.equal(cylinderPin.status,200,await cylinderPin.text());
  const product=referenceProducts.find(p=>p.id==='pm-cylinder-hd4657r-hoistcylinder');
  assert.ok(product, 'HD465-7R Hoist Cylinder reference exists');
  await saveDraft(admin.db,'catalogProducts',product.id,product,0);
  const direct={group:product.group,joNumber:'TEST-CYL-001',model:product.unitModel,componentName:product.component,
    productId:product.id,expectedManual:true,assemblyDate:'2020-01-01',serialNumber:'',priority:'Normal'};
  // A normal Hoist Cylinder must receive and finish with no per-product approval.
  await assert.rejects(gpt.flow.createJobOrder(direct),/outside this receiving/);
  console.log('Checking ordinary PIN Cylinder receipt without approval');
  const id=await cylinder.flow.createJobOrder(direct);
  console.log('Ordinary PIN Cylinder receipt accepted');
  const ref=doc(cylinder.db,'jobOrders',id);
  const pending=(await getDocFromServer(ref)).data();
  assert.equal(pending.gltStatus,'Not Applicable');
  assert.equal(pending.assignedStationCode,'TB-CYL');
  assert.equal(pending.productId,product.id);
  assert.equal(pending.assemblyDate.toDate().toISOString(),'2019-12-31T16:00:00.000Z');
  await assert.rejects(supervisor.flow.allocateWorkstation({joId:id,workflowVersion:0,stationCode:'TB1',queueOrder:1}),/Cylinder/);
  const forged='FORGED-CYL';
  await denied(setDoc(doc(gpt.db,'jobOrders',forged),{...pending,id:forged,joNumber:forged,createdBy:gpt.uid,
    receiveDate:serverTimestamp(),createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
  await denied(setDoc(doc(cylinder.db,'roomApprovals',product.id),{productId:product.id,stationCodes:['TB1']}));
  const input={joId:id,stationCode:'TB-CYL',testType:'Performance',workflowVersion:0};
  await assert.rejects(operator.flow.startTest(input),/not assigned/);
  console.log('Checking ordinary PIN Cylinder start');
  await cylinder.flow.startTest(input);
  console.log('Checking ordinary PIN Cylinder finish');
  await cylinder.flow.submitManual({...input,workflowVersion:1,result:'GOOD',notes:''});
  const done=(await getDocFromServer(ref)).data();
  assert.equal(done.status,'Done');
  assert.equal(done.gltAttempts,0);
  assert.equal(done.gltFinishDate,undefined);
  // Verify a named multi-station staff account can receive actual-route JOs
  // from a second authorized station without any browser registration.
  const named=await actor(true);
  await setDoc(doc(admin.db,'staff',named.uid),{active:true,displayName:'Named workshop operator',role:'operator',stationCodes:['GLT-E','GLT-PT','TB-CYL']});
  const namedProduct=referenceProducts.find(p=>p.id==='pm-cylinder-hd7857-hoistcylinder');
  await saveDraft(admin.db,'catalogProducts',namedProduct.id,namedProduct,0);
  const namedInput={...direct,joNumber:'TEST-NAMED-CYL',productId:namedProduct.id,model:namedProduct.unitModel,componentName:namedProduct.component,receivingStationCode:'TB-CYL'};
  await assert.rejects(named.flow.createJobOrder({...namedInput,receivingStationCode:'GLT-PT'}),/outside this receiving/);
  await named.flow.createJobOrder(namedInput);
  await named.flow.startTest({joId:namedInput.joNumber,stationCode:'TB-CYL',testType:'Performance',workflowVersion:0});
  await named.flow.submitManual({joId:namedInput.joNumber,stationCode:'TB-CYL',testType:'Performance',workflowVersion:1,result:'GOOD',notes:'Named operator regression'});
  assert.equal((await getDocFromServer(doc(named.db,'jobOrders',namedInput.joNumber))).data().status,'Done');
  // Additional dummy orders: real catalog routes, no approval, named station users.
  const catalog=JSON.parse(readFileSync(new URL('../src/data/reference/aquality-catalog.json',import.meta.url),'utf8'));
  const namedActors=new Map();
  const qualityMaster=await actor(true);
  await setDoc(doc(admin.db,'staff',qualityMaster.uid),{active:true,displayName:'Workshop QA Master',role:'qaMaster',stationCodes:[]});
  namedActors.set('qaMaster',qualityMaster);
  const seededProducts=new Set();
  async function workshopActor(role,station=''){
    const key=role+station;
    if(!namedActors.has(key)){
      const a=await actor(true);
      await setDoc(doc(qualityMaster.db,'staff',a.uid),{active:true,displayName:key,role,stationCodes:station?[station]:[]});
      namedActors.set(key,a);
    }
    return namedActors.get(key);
  }
  const namedSupervisor=await workshopActor('supervisor');
  for(const [jo,productId,glt,station,retest] of [
    ['DUMMY-ENGINE-01','pm-engine-hd7857-engineassy','GLT-E','D2',false],
    ['DUMMY-ENGINE-D1','pm-engine-hd7857-engineassy','GLT-E','D1',false],
    ['DUMMY-ENGINE-D3','pm-engine-hd7857-engineassy','GLT-E','D3',false],
    ['DUMMY-TORQFLOW-02','pm-ptppm-pt-hd4657r-torqflowassy','GLT-PT','TB2',true],
    ['DUMMY-PUMP-03','pm-ptppm-ppm-pc1250sp8r-mainpumpno1','GLT-PT','TB1',false],
    ['DUMMY-FINALDRIVE-04','pm-ptppm-pt-hd7857-finaldriveleft','GLT-PT','TB3',false],
    ['DUMMY-DIFF-05','pm-ptppm-pt-hd4657r-differential','GLT-PT','MB',false]
  ]){
    const product=referenceProducts.find(p=>p.id===productId);
    const relation=catalog.relationships.find(r=>r.productId===productId);
    assert.ok(product&&relation,productId);
    if(!seededProducts.has(productId)){
      await saveDraft(qualityMaster.db,'catalogProducts',productId,product,0);
      await saveDraft(qualityMaster.db,'catalogRelationships',productId+'--Performance',{...relation,id:productId+'--Performance',process:'Performance'},0);
      seededProducts.add(productId);
    }
    const receiver=await workshopActor('operator',glt), tester=await workshopActor('operator',station);
    await receiver.flow.createJobOrder({group:product.group,joNumber:jo,model:product.unitModel,componentName:product.component,productId,expectedManual:true,serialNumber:'DUMMY',priority:'Normal',assembler:'',customer:''});
    let version=0;
    async function run(client,testType,stationCode,result){
      await client.flow.startTest({joId:jo,testType,stationCode,workflowVersion:version++});
      await client.flow.submitManual({joId:jo,testType,stationCode,workflowVersion:version++,result,notes:'Isolated dummy trial'});
    }
    await run(receiver,'GLT',glt,'GOOD');
    await namedSupervisor.flow.allocateWorkstation({joId:jo,workflowVersion:version++,stationCode:station,queueOrder:1});
    if(retest){
      await run(tester,'Performance',station,'NG');
      await namedSupervisor.flow.authorizeRetest({joId:jo,workflowVersion:version++,correctiveAction:'Dummy correction'});
    }
    await run(tester,'Performance',station,'GOOD');
    const saved=(await getDocFromServer(doc(admin.db,'jobOrders',jo))).data();
    assert.equal(saved.status,'Done');assert.equal(saved.performanceAttempts,retest?2:1);
    assert.equal(saved.assembler,'');assert.equal(saved.customer,'');
    await assert.rejects(loadCertificateEvidence(tester.db,tester.uid,jo),/Manual judgment/);
    console.log('DUMMY TRIAL PASS '+jo+' '+product.unitModel+' '+product.component+' '+station);
  }
  const cyl=await workshopActor('operator','TB-CYL');
  const cylinderJo='DUMMY-CYLINDER-08';
  await cyl.flow.createJobOrder({...namedInput,joNumber:cylinderJo});
  await cyl.flow.startTest({joId:cylinderJo,stationCode:'TB-CYL',testType:'Performance',workflowVersion:0});
  await cyl.flow.submitManual({joId:cylinderJo,stationCode:'TB-CYL',testType:'Performance',workflowVersion:1,result:'GOOD',notes:'Isolated direct cylinder trial'});
  assert.equal((await getDocFromServer(doc(qualityMaster.db,'jobOrders',cylinderJo))).data().status,'Done');
  assert.equal(namedActors.size,12);
  assert.equal([...namedActors.keys()].filter(k=>k.startsWith('operator')).length,10);
  console.log('DUMMY TRIAL PASS '+cylinderJo+' '+namedProduct.unitModel+' '+namedProduct.component+' TB-CYL');
  console.log('PASS 12 named workshop accounts, 10 station scopes, QA Master provisioning, eight dummy routes');
  await grant(operator,'operator',['D1'],Date.now()-60000); await denied(runTransaction(operator.db, tx=>tx.get(doc(operator.db,'jobOrders',joId))));
  await grant(operator,'operator',['D1']); await write('systemConfig/manualAccess',{enabled:{booleanValue:false}}); await denied(runTransaction(operator.db, tx=>tx.get(doc(operator.db,'jobOrders',joId))));
 } finally { await Promise.all(apps.map(async ({app,db})=>{await terminate(db);await deleteApp(app);})); }
},{timeout:120000});
