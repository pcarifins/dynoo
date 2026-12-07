import { runScenarios, stagingEnabled, stationPlan, verifyUatProfile } from './support/uat.ts';
import assert from 'node:assert/strict';
import { after, before, test as nodeTest } from 'node:test';
import { deleteApp, initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInAnonymously,
  signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, deleteDoc, disableNetwork, doc, enableNetwork,
  getDocFromServer, getDocsFromServer, getFirestore, limit, query, serverTimestamp,
  setDoc, terminate, Timestamp, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { subscribeWorkspace } from '../src/services/db.ts';
import {loadKpiSnapshot} from '../src/services/kpiFeeds.ts';
import {witaDay,witaRange} from '../src/services/kpi.ts';
import { createWorkflow } from '../src/services/workflow.ts';
import { INITIAL_CHECKSHETS, INITIAL_WORKSTATIONS } from '../src/data/initialTemplates.ts';

function test(name, run, timeout = 10000) {
  return nodeTest(name, { timeout }, run);
}

const projectId = 'demo-dynodyn-phase1';
const authAddress = '127.0.0.1:49110';
const firestoreAddress = '127.0.0.1:49111';
const runId = crypto.randomUUID().slice(0, 8);
const clients = [];
const password = 'Emulator-fixture-972-wT6';
const goodChecks = { fuel: true, water: true, combustion: true, lubrication: true };
const performanceTemplate = INITIAL_CHECKSHETS.find((entry) => entry.categoryKey === 'engine_assy');
let visitor, unprovisioned, inactive, anonymous, admin, qaMaster, supervisor, operator, otherOperator, dynoOperator, otherDyno;

function requireEmulators() {
  if (process.env.GCLOUD_PROJECT !== projectId || process.env.FIRESTORE_EMULATOR_HOST !== firestoreAddress ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== authAddress) {
    throw new Error('Run these tests with bun run test:emulator. Only the loopback demo emulators are supported.');
  }
}

async function client(label, role, stationCodes = [], active = true, uatOnly = false, expiry = Date.now() + 3600000) {
  const app = initializeApp({ apiKey: 'demo-key', projectId, appId: '1:1:web:phase1' }, `${label}-${runId}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${authAddress}`, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 49111);
  const result = { app, auth, db };
  clients.push(result);
  if (label.startsWith('visitor')) return result;
  if (label === 'anonymous') {
    result.uid = (await signInAnonymously(auth)).user.uid;
  } else {
    result.email = `${label}-${runId}@dynodyn.test`;
    await createUserWithEmailAndPassword(auth, result.email, password);
    await signOut(auth);
    result.uid = (await signInWithEmailAndPassword(auth, result.email, password)).user.uid;
  }
  if (role) {
    // The emulator-only owner credential mirrors a Firebase console operator provisioning staff.
    const response = await fetch(`http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents/staff?documentId=${result.uid}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ fields: {
        role: { stringValue: role }, uatOnly: { booleanValue: uatOnly },
        ...(uatOnly ? { uatExpiresAt: { timestampValue: new Date(expiry).toISOString() } } : {}),
        active: { booleanValue: active },
        displayName: { stringValue: label },
        stationCodes: { arrayValue: { values: stationCodes.map((code) => ({ stringValue: code })) } },
      } }),
    });
    if (!response.ok) throw new Error(`Could not provision ${label}: ${await response.text()}`);
  }
  result.flow = result.workflow = createWorkflow(db, result.uid);
  return result;
}

function registration(joNumber) {
  return { joNumber, group: 'Engine', componentName: 'Engine Assy', model: 'Audit Engine', serialNumber: 'SERIAL-01', priority: 'Normal' };
}

const idFor = (label) => `PH1-${runId.toUpperCase()}-${label}`;
const read = async (db, path, id) => (await getDocFromServer(doc(db, path, id))).data();
const job = (id) => read(supervisor.db, 'jobOrders', id);
const glt = (joId, workflowVersion, checks = goodChecks) => ({ joId, workflowVersion, checks, stationCode: 'GLT-E', notes: '' });

const startGlt = (joId, workflowVersion, client = operator, stationCode = 'GLT-E') =>
  client.workflow.startTest({ joId, workflowVersion, testType: 'GLT', stationCode });

async function attempts(joId) {
  const source = query(collection(supervisor.db, 'testingAttempts'), where('joId', '==', joId), limit(50));
  return (await getDocsFromServer(source)).docs.map((entry) => entry.data());
}

async function readyForPerformance(label) {
  const id = await operator.workflow.createJobOrder(registration(idFor(label)));
  await startGlt(id, 0);
  await operator.workflow.submitGltInspection(glt(id, 1));
  return id;
}

async function denied(operation) {
  await assert.rejects(operation, { code: 'permission-denied' });
}

before(async () => {
  requireEmulators();
  visitor = await client('visitor');
  [unprovisioned, inactive, anonymous, admin, qaMaster, supervisor, operator, otherOperator] = await Promise.all([
    client('unprovisioned'), client('inactive', 'operator', ['GLT-E'], false),
    client('anonymous', 'admin'), client('admin', 'admin'), client('qaMaster', 'qaMaster'),
    client('supervisor', 'supervisor'), client('operator', 'operator', ['GLT-E']),
    client('otherOperator', 'operator', ['GLT-E']),
  ]);
  dynoOperator=await client('dyno-operator','operator',['D1']);
  otherDyno=await client('other-dyno','operator',['D2']);
}, { timeout: 20000 });

after(async () => {
  await Promise.all(clients.map(async ({ db, app }) => {
    await terminate(db);
    await deleteApp(app);
  }));
}, { timeout: 12000 });

test('password Auth distinguishes staff from unprovisioned, inactive, anonymous and signed-out clients', async () => {
  assert.equal(operator.auth.currentUser.email, operator.email);
  await assert.rejects(signInWithEmailAndPassword(operator.auth, operator.email, 'wrong-password'));
  assert.equal((await read(operator.db, 'staff', operator.uid)).role, 'operator');
  await denied(getDocFromServer(doc(operator.db, 'staff', admin.uid)));
  for (const { db } of [visitor, anonymous, unprovisioned, inactive]) {
    await denied(getDocsFromServer(collection(db, 'jobOrders')));
    await denied(getDocsFromServer(collection(db, 'workstations')));
  }
  const secondSession = await client('visitor-after-signout');
  await signInWithEmailAndPassword(secondSession.auth, operator.email, password);
  await getDocsFromServer(collection(secondSession.db, 'jobOrders'));
  await signOut(secondSession.auth);
  await denied(getDocsFromServer(collection(secondSession.db, 'jobOrders')));
}, 15000);

test('trusted administrator and QA Master can provision scoped staff without device registration', async () => {
  await denied(setDoc(doc(unprovisioned.db, 'staff', unprovisioned.uid), { role: 'admin', active: true }));
  await denied(updateDoc(doc(operator.db, 'staff', operator.uid), { role: 'admin' }));
  await denied(updateDoc(doc(admin.db, 'staff', operator.uid), { role: 'supervisor' }));
  assert.ok((await getDocsFromServer(collection(admin.db, 'staff'))).size>0);
  const named=await client('new-named-staff');
  const profile={active:true,displayName:'New named staff',role:'operator',stationCodes:['GLT-E','D1','TB-CYL']};
  await denied(setDoc(doc(named.db,'staff',named.uid),profile));
  await denied(setDoc(doc(admin.db,'staff',named.uid),{...profile,role:'admin'}));
  await setDoc(doc(admin.db,'staff',named.uid),profile);
  assert.deepEqual((await read(named.db,'staff',named.uid)).stationCodes,profile.stationCodes);
  await getDocsFromServer(collection(named.db,'workstations'));
  await denied(updateDoc(doc(named.db,'staff',named.uid),{stationCodes:['GLT-E','GLT-PT']}));
  await denied(updateDoc(doc(admin.db,'staff',admin.uid),{active:false}));
  assert.ok((await getDocsFromServer(collection(qaMaster.db,'staff'))).size>0);
  const managed=await client('qm-managed-staff');
  await setDoc(doc(qaMaster.db,'staff',managed.uid),profile);
  await updateDoc(doc(qaMaster.db,'staff',managed.uid),{displayName:'Updated label'});
  await denied(updateDoc(doc(qaMaster.db,'staff',managed.uid),{role:'supervisor',stationCodes:[]}));
  await updateDoc(doc(qaMaster.db,'staff',managed.uid),{active:false});
  await updateDoc(doc(qaMaster.db,'staff',managed.uid),{role:'supervisor',stationCodes:[]});
  await updateDoc(doc(qaMaster.db,'staff',managed.uid),{role:'operator',stationCodes:profile.stationCodes});
  await updateDoc(doc(qaMaster.db,'staff',managed.uid),{active:true});
  await denied(updateDoc(doc(qaMaster.db,'staff',managed.uid),{role:'qaMaster',stationCodes:[]}));
  await denied(updateDoc(doc(qaMaster.db,'staff',admin.uid),{active:false}));
  await denied(updateDoc(doc(qaMaster.db,'staff',qaMaster.uid),{active:false}));
  const attemptedAdmin=await client('qm-privileged-staff');
  await denied(setDoc(doc(qaMaster.db,'staff',attemptedAdmin.uid),{active:true,displayName:'Unapproved privileged account',role:'qaMaster',stationCodes:[]}));
  await denied(getDocsFromServer(collection(supervisor.db,'staff')));

  const second=await client('visitor-named-second');
  await signInWithEmailAndPassword(second.auth,named.email,password);
  await getDocsFromServer(collection(second.db,'workstations'));
});

test('master initialization is authorized, idempotent, and creates no operational records', async () => {
  await assert.rejects(operator.workflow.initializeMasterData(), /role/);
  await denied(setDoc(doc(supervisor.db, 'checksheetTemplates', 'fake'), { id: 'fake' }));
  const station = INITIAL_WORKSTATIONS.find((entry) => entry.code === 'GLT-E');
  assert.equal(await qaMaster.workflow.initializeMasterData(), INITIAL_CHECKSHETS.length+INITIAL_WORKSTATIONS.length);
  assert.equal((await getDocsFromServer(collection(qaMaster.db, 'workstations'))).size, INITIAL_WORKSTATIONS.length);
  assert.equal(await qaMaster.workflow.initializeMasterData(), 0);
  await denied(updateDoc(doc(supervisor.db,'workstations',station.id),{status:'Maintenance'}));
  await updateDoc(doc(qaMaster.db,'workstations',station.id),{status:'Maintenance'});
  await updateDoc(doc(qaMaster.db,'workstations',station.id),{status:'Idle'});
  assert.equal(await admin.workflow.initializeMasterData(), 0);
  assert.equal((await read(admin.db, 'workstations', 'ws-d1')).status, 'Idle');
  assert.equal((await read(admin.db, 'workstations', 'ws-d1')).activeJoId, undefined);
  await denied(updateDoc(doc(admin.db, 'checksheetTemplates', performanceTemplate.id), { version: 'overwrite' }));
  await denied(deleteDoc(doc(admin.db, 'workstations', station.id)));
  assert.equal((await getDocsFromServer(collection(admin.db, 'jobOrders'))).size, 0);
  assert.equal((await getDocsFromServer(collection(admin.db, 'mriRecords'))).size, 0);
}, 20000);

test('a browser without Firebase login cannot read or change operational JO or attempt records', async () => {
  const existing = idFor('SIGNED-IN-ONLY');
  await operator.workflow.createJobOrder(registration(existing));
  const persisted = await job(existing);
  const attempted = idFor('SIGNED-OUT-WRITE');
  await denied(getDocFromServer(doc(visitor.db, 'jobOrders', existing)));
  await denied(setDoc(doc(visitor.db, 'jobOrders', attempted), {
    ...persisted, id: attempted, joNumber: attempted,
    receiveDate: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
  await denied(updateDoc(doc(visitor.db, 'jobOrders', existing), { notes: 'signed-out write' }));
  await denied(deleteDoc(doc(visitor.db, 'jobOrders', existing)));
  await denied(setDoc(doc(visitor.db, 'testingAttempts', attempted), { id: attempted, joId: existing }));
  assert.deepEqual(await job(existing), persisted);
  assert.equal(await job(attempted), undefined);
});

test('concurrent JO registrations normalize the key and preserve the winning record', async () => {
  const id = idFor('DUPLICATE');
  const races = await Promise.allSettled([
    operator.workflow.createJobOrder(registration(id)),
    otherOperator.workflow.createJobOrder({ ...registration(` ${id.toLowerCase()} `), serialNumber: 'SERIAL-02' }),
  ]);
  assert.equal((races.filter((result) => result.status === 'fulfilled')).length, 1);
  assert.match(races.find((result) => result.status === 'rejected').reason.message, /already exists/);
  const persisted = await job(id);
  assert.equal(persisted.joNumber, id);
  assert.ok(persisted.createdAt instanceof Timestamp);
  assert.equal(persisted.receiveDate.isEqual(persisted.createdAt), true);
  await assert.rejects(operator.workflow.createJobOrder({ ...registration(id), serialNumber: 'CHANGED' }), /already exists/);
  assert.equal((await job(id)).serialNumber, persisted.serialNumber);
  const qaOrderId = idFor('QA');
  await denied(setDoc(doc(qaMaster.db, 'jobOrders', qaOrderId), {
    ...persisted, id: qaOrderId, joNumber: qaOrderId, createdBy: qaMaster.uid,
    receiveDate: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
  await denied(updateDoc(doc(supervisor.db, 'jobOrders', id), { serialNumber: 'CHANGED', workflowVersion: 1, updatedAt: serverTimestamp() }));
  await denied(deleteDoc(doc(admin.db, 'jobOrders', id)));
}, 15000);

test('twenty separately authenticated clients race one JO and one test attempt', async () => {
  const racers=await Promise.all(Array.from({length:20},(_,i)=>client('stress-'+i,'operator',['GLT-E'])));
  const id=idFor('STRESS20');
  const registrations=await Promise.allSettled(racers.map(r=>r.workflow.createJobOrder(registration(id))));
  assert.equal(registrations.filter(r=>r.status==='fulfilled').length,1);
  const starts=await Promise.allSettled(racers.map(r=>startGlt(id,0,r)));
  assert.equal(starts.filter(r=>r.status==='fulfilled').length,1);
  const active=(await job(id)).activeTest;
  const winner=racers.find(r=>r.uid===active.operatorUid);
  assert.ok(winner);
  const finishes=await Promise.allSettled(Array.from({length:20},()=>winner.workflow.submitGltInspection(glt(id,1))));
  assert.equal(finishes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal((await attempts(id)).length,1);
  assert.equal((await job(id)).status,'In Performance');
  const distinct=await Promise.all(racers.map((r,i)=>r.workflow.createJobOrder(registration(idFor('STATION-'+i)))));
  const stationRaces=await Promise.allSettled(racers.map((r,i)=>startGlt(distinct[i],0,r)));
  assert.equal(stationRaces.filter(r=>r.status==='fulfilled').length,20);
  assert.equal((await getDocFromServer(doc(operator.db,'stationLocks','OPS-GLT-E'))).exists(),false);
  const parallelFinishes=await Promise.allSettled(racers.map((r,i)=>r.workflow.submitGltInspection(glt(distinct[i],1))));
  assert.equal(parallelFinishes.filter(r=>r.status==='fulfilled').length,20);
},90000);

test('only a valid GLT transition and one immutable attempt survive a two-client race', async () => {
  const id = await operator.workflow.createJobOrder(registration(idFor('GLT-RACE')));
  await denied(updateDoc(doc(operator.db, 'jobOrders', id), {
    status: 'In Performance', gltStatus: 'GOOD', workflowVersion: 1, updatedAt: serverTimestamp(),
  }));
  await assert.rejects(operator.workflow.submitGltInspection(glt(id, 0)), /Start this test/);
  await assert.rejects(startGlt(id, 0, otherOperator, 'GLT-PT'), /assigned/);
  await assert.rejects(startGlt(id, 0, supervisor), /role/);
  const starts = await Promise.allSettled([startGlt(id, 0), startGlt(id, 0, otherOperator)]);
  assert.equal(starts.filter((entry) => entry.status === 'fulfilled').length, 1);
  const active = (await job(id)).activeTest;
  const winner = active.operatorUid === operator.uid ? operator : otherOperator;
  const loser = winner === operator ? otherOperator : operator;
  assert.ok(active.startedAt instanceof Timestamp);
  await assert.rejects(loser.workflow.submitGltInspection(glt(id, 1)), /Start this test/);
  const results = await Promise.allSettled([winner.workflow.submitGltInspection(glt(id, 1)), winner.workflow.submitGltInspection(glt(id, 1))]);
  assert.equal(results.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.equal((await job(id)).status, 'In Performance');
  const [attempt] = await attempts(id);
  assert.equal((await attempts(id)).length, 1);
  assert.equal(attempt.attemptNumber, 1);
  assert.ok(([operator.uid, otherOperator.uid]).includes(attempt.operatorUid));
  assert.equal(attempt.operator, attempt.operatorUid === operator.uid ? 'operator' : 'otherOperator');
  assert.ok(attempt.finishedAt.isEqual((await job(id)).gltFinishDate));
  assert.ok(attempt.startedAt.isEqual(active.startedAt));
  await denied(updateDoc(doc(operator.db, 'testingAttempts', attempt.id), { operator: 'Altered' }));
  await denied(deleteDoc(doc(admin.db, 'testingAttempts', attempt.id)));
  await denied(getDocsFromServer(collection(supervisor.db, 'testingAttempts')));
}, 15000);

test('rules reject a forged identity, a contradicted GLT result and a standalone attempt', async () => {
  const id = await operator.workflow.createJobOrder(registration(idFor('FORGED')));
  await denied(updateDoc(doc(operator.db, 'jobOrders', id), {
    activeTest: { testType: 'GLT', operatorUid: operator.uid, stationCode: 'GLT-E', startedAt: Timestamp.fromMillis(0) },
    firstGltStartedAt: serverTimestamp(), updatedAt: serverTimestamp(), workflowVersion: 1,
  }));
  await startGlt(id, 0);
  const startedAt = (await job(id)).activeTest.startedAt;
  const orderRef = doc(operator.db, 'jobOrders', id);

  function batchAttempt(label, operatorUid, fuel = true, linked = true) {
    const attemptRef = doc(operator.db, 'testingAttempts', idFor(label));
    const measurements = Object.fromEntries(Object.keys(goodChecks).map((key) => [
      key, { value: key !== 'fuel' || fuel, result: key !== 'fuel' || fuel ? 'GOOD' : 'NG' },
    ]));
    const batch = writeBatch(operator.db);
    batch.set(attemptRef, {
      id: attemptRef.id, joId: id, joNumber: id, testType: 'GLT', attemptNumber: 1,
      stationCode: 'GLT-E', stationName: 'GLT Engine Gate', operatorUid, operator: 'operator',
      measurements, overallResult: 'GOOD', failedParameters: [], notes: '', createdAt: serverTimestamp(),
      templateId: null, templateVersion: null, startedAt, finishedAt: serverTimestamp(), retest: null,
    });
    if (linked) batch.update(orderRef, {
      status: 'In Performance', gltStatus: 'GOOD', gltInspector: 'operator', gltFinishDate: serverTimestamp(),
      gltAttempts: 1, workflowVersion: 2, lastAttemptId: attemptRef.id, activeTest: null, retest: null,
      lastGltFinishedAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    return batch.commit();
  }
  await denied(batchAttempt('FORGED-UID', otherOperator.uid));
  await denied(batchAttempt('FORGED-RESULT', operator.uid, false));
  await denied(batchAttempt('UNLINKED', operator.uid, true, false));
  assert.equal((await job(id)).status, 'In GLT');
  assert.equal((await attempts(id)).length, 0);
  await operator.workflow.submitGltInspection(glt(id,1)); // close the real test after negative assertions
});

test('GLT NG, corrective action, and retry are timed without creating MRI documents', async () => {
  const id = await operator.workflow.createJobOrder(registration(idFor('GLT-RETEST')));
  await startGlt(id, 0);
  await operator.workflow.submitGltInspection(glt(id, 1, { ...goodChecks, fuel: false }));
  const failed = await job(id);
  assert.equal(failed.status, 'Retest Review');
  const failedAttempt = (await attempts(id))[0];
  assert.ok(failedAttempt.finishedAt.isEqual(failed.lastGltFinishedAt));
  assert.equal(failed.gltFinishDate, undefined);
  assert.equal((await getDocsFromServer(collection(admin.db, 'mriRecords'))).size, 0);
  const resolution = { joId: id, workflowVersion: 2, correctiveAction: 'Replaced seal' };
  await assert.rejects(dynoOperator.workflow.authorizeRetest(resolution), /responsible workstation/);
  await operator.workflow.authorizeRetest(resolution);
  await assert.rejects(supervisor.workflow.authorizeRetest(resolution), /no longer/);
  await assert.rejects(startGlt(id, 0), /changed/);
  await startGlt(id, 3);
  await operator.workflow.submitGltInspection(glt(id, 4));
  const saved = await attempts(id);
  assert.deepEqual(saved.map((entry) => entry.attemptNumber).sort(), [1, 2]);
  const retest = saved.find((entry) => entry.attemptNumber === 2);
  assert.equal(retest.retest.authorizedByUid, operator.uid);
  assert.equal(retest.retest.correctiveAction, 'Replaced seal');
  assert.ok(retest.retest.previousFinishedAt.isEqual(failedAttempt.finishedAt));
  assert.ok(retest.startedAt.toMillis() >= retest.retest.authorizedAt.toMillis());
  assert.ok((await job(id)).firstGltStartedAt.isEqual(failedAttempt.startedAt));
  await denied(setDoc(doc(admin.db, 'mriRecords', failedAttempt.id), { status: 'Open' }));
}, 15000);

test('Performance requires a supervisor-assigned compatible station and can complete after retest', async () => {
  const id = await readyForPerformance('PERFORMANCE');
  const allocate = { joId: id, workflowVersion: 2, stationCode: 'D1', queueOrder: 5 };
  const items = performanceTemplate.sections.flatMap((section) => section.items);
  const measurements = Object.fromEntries(items.map((item) => [
    item.id, { value: item.type === 'number' ? (item.min ?? item.max ?? 1) : 'OK', result: 'GOOD' },
  ]));
  const submission = {
    joId: id, workflowVersion: 2, stationCode: 'D1', measurements, overallResult: 'GOOD', notes: '',
    templateId: performanceTemplate.id, templateVersion: performanceTemplate.version,
  };
  await assert.rejects(dynoOperator.workflow.submitPerformanceTest(submission), /assigned/);
  await assert.rejects(operator.workflow.allocateWorkstation(allocate), /role/);
  await assert.rejects(supervisor.workflow.allocateWorkstation({ ...allocate, stationCode: 'TB1' }), /incompatible/);
  await supervisor.workflow.allocateWorkstation(allocate);
  await assert.rejects(otherDyno.workflow.submitPerformanceTest({ ...submission, workflowVersion: 3 }), /not assigned/);
  await assert.rejects(otherDyno.workflow.submitPerformanceTest({ ...submission, workflowVersion: 3, stationCode: 'D2' }), /assigned/);
  const failedMeasurements = { ...measurements, [items[0].id]: { value: -1, result: 'NG' } };
  assert.throws(() => dynoOperator.workflow.submitPerformanceTest({ ...submission, measurements: failedMeasurements }), /cannot be submitted as GOOD/);
  const start = (workflowVersion) => dynoOperator.workflow.startTest({ joId: id, stationCode: 'D1', testType: 'Performance', workflowVersion });
  await start(3);
  await assert.rejects(supervisor.workflow.allocateWorkstation({ ...allocate, workflowVersion: 4 }), /already started/);
  await dynoOperator.workflow.submitPerformanceTest({ ...submission, workflowVersion: 4, overallResult: 'NG', measurements: failedMeasurements });
  const failed = await job(id);
  assert.equal(failed.status, 'Retest Review');
  await supervisor.workflow.authorizeRetest({ workflowVersion: 5, joId: id, correctiveAction: 'Corrected fault' });
  await start(6);
  await dynoOperator.workflow.submitPerformanceTest({ ...submission, workflowVersion: 7 });
  await assert.rejects(dynoOperator.workflow.submitPerformanceTest({ ...submission, workflowVersion: 7 }), /changed/);
  const completed = await job(id);
  assert.equal(completed.status, 'Done');
  assert.ok(completed.completedAt instanceof Timestamp);
  const history = await attempts(id);
  assert.deepEqual(history.filter((entry) => entry.testType === 'Performance').map((entry) => entry.attemptNumber).sort(), [1, 2]);
  assert.equal(history.find((entry) => entry.testType === 'Performance').templateVersion, performanceTemplate.version);
  await denied(updateDoc(doc(admin.db, 'jobOrders', id), {
    status: 'In GLT', workflowVersion: completed.workflowVersion + 1, updatedAt: serverTimestamp(),
  }));
}, 20000);

test('realtime workspace feeds detect changes across clients, cached snapshots and reconnect', async () => {
  const id = idFor('REALTIME');
  const history = [];
  let check = () => {};
  const stop = subscribeWorkspace((event) => {
    history.push(event);
    check();
  }, supervisor.db);
  function waitFor(predicate) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for Firestore listener')), 5000);
      check = () => {
        const found = history.find(predicate);
        if (found) {
          clearTimeout(timer);
          resolve(found);
        }
      };
      check();
    });
  }
  try {
    await waitFor((entry) => entry.feed === 'activeOrders' && entry.fromCache === false);
    history.length = 0;
    await disableNetwork(supervisor.db);
    await waitFor((entry) => entry.feed === 'activeOrders' && entry.fromCache === true);
    await operator.workflow.createJobOrder(registration(id));
    await enableNetwork(supervisor.db);
    const active = await waitFor((entry) => entry.feed === 'activeOrders' &&
      entry.fromCache === false && entry.rows.some((order) => order.id === id));
    assert.equal(active.pending, false);
    assert.match(active.rows.find((order) => order.id === id).receiveDate, /Z$/);
    await startGlt(id, 0);
    await waitFor((entry) => entry.feed === 'activeOrders' && entry.fromCache === false &&
      entry.rows.some((order) => order.id === id && order.activeTest?.startedAt));
    await operator.workflow.submitGltInspection(glt(id, 1));
    await waitFor((entry) => entry.feed === 'activeOrders' && entry.fromCache === false &&
      entry.rows.some((order) => order.id === id && order.status === 'In Performance'));
    await disableNetwork(supervisor.db);
    const pendingAssignment = updateDoc(doc(supervisor.db, 'jobOrders', id), {
      assignedStation: 'Dyno 1', assignedStationCode: 'D1', queueOrder: 1,
      workflowVersion: 3, updatedAt: serverTimestamp(),
    });
    try {
      await waitFor((entry) => entry.feed === 'activeOrders' && entry.pending &&
        entry.rows.some((order) => order.id === id && order.assignedStationCode === 'D1'));
    } finally {
      await enableNetwork(supervisor.db);
      await pendingAssignment;
    }
    await waitFor((entry) => entry.feed === 'activeOrders' && !entry.pending && entry.fromCache === false &&
      entry.rows.some((order) => order.id === id && order.assignedStationCode === 'D1'));
    assert.equal(history.find((entry) => 'error' in entry), undefined);
  } finally {
    stop();
    await enableNetwork(supervisor.db);
  }
}, 20000);

test('server clock sample is server stamped and scoped to the signed-in UID', async () => {
  const ref = doc(operator.db, 'clockSamples', operator.uid);
  await denied(setDoc(ref, { at: Timestamp.fromMillis(0) }));
  await setDoc(ref, { at: serverTimestamp() });
  assert.ok((await getDocFromServer(ref)).data().at instanceof Timestamp);
  await denied(getDocFromServer(doc(supervisor.db, 'clockSamples', operator.uid)));
});

test('legacy MRI review can resume via its immutable NG attempt and leaves MRI history untouched', async () => {
  const id = await operator.workflow.createJobOrder(registration(idFor('LEGACY')));
  const original = idFor('LEGACY-ATTEMPT');
  async function seed(path, fields, mask = []) {
    const endpoint = new URL(`http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents/${path}`);
    mask.forEach((name) => endpoint.searchParams.append('updateMask.fieldPaths', name));
    const response = await fetch(endpoint, {
      method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields }),
    });
    assert.ok(response.ok, await response.text());
  }
  const text = (stringValue) => ({ stringValue });
  await seed('testingAttempts/' + original, { joId: text(id), testType: text('GLT'), overallResult: text('NG') });
  await seed('mriRecords/' + original, { joId: text(id), status: text('Open'), findings: text('Legacy inspection') });
  const changes = { status: text('MRI Review'), gltStatus: text('NG'), lastAttemptId: text(original),
    openMriId: text(original), gltAttempts: { integerValue: '1' } };
  await seed('jobOrders/' + id, changes, Object.keys(changes));
  await supervisor.workflow.authorizeRetest({ joId: id, workflowVersion: 0, correctiveAction: 'Legacy seal replaced' });
  assert.equal((await job(id)).retest.previousFinishedAt, null);
  assert.equal((await job(id)).firstGltStartedAt, undefined);
  await startGlt(id, 1);
  await operator.workflow.submitGltInspection(glt(id, 2));
  const historical = await read(admin.db, 'mriRecords', original);
  assert.equal(historical.status, 'Open');
  assert.equal(historical.findings, 'Legacy inspection');
  await denied(deleteDoc(doc(admin.db, 'mriRecords', original)));
  const retest = (await attempts(id)).find((entry) => entry.retest);
  assert.equal(retest.retest.previousFinishedAt, null);
  assert.equal((await job(id)).firstGltStartedAt, undefined);
});

test('staging UAT gate rejects other projects, origins and disabled builds', () => {
  const origin = 'https://dynodyn-staging.pages.dev';
  assert.equal(stagingEnabled('true', 'dynodyn-staging', origin), true);
  assert.equal(stagingEnabled('false', 'dynodyn-staging', origin), false);
  assert.equal(stagingEnabled('true', 'another-project', origin), false);
  assert.equal(stagingEnabled('true', 'dynodyn-staging', 'https://preview.pages.dev'), false);
});

test('isolated UAT actors run two real workflows and cannot access operational orders', async () => {
  const plan = stationPlan(INITIAL_WORKSTATIONS);
  const glt = await client('uat-glt', 'operator', [plan.glt[0]], true, true);
  const gltPowerTrain=await client('uat-glt-pt','operator',[plan.glt[1]],true,true);
  const dyno = await client('uat-dyno', 'operator', plan.dyno, true, true);
  const bench = await client('uat-bench', 'operator', plan.bench, true, true);
  const reviewer = await client('uat-supervisor', 'supervisor', [], true, true);
  const toggle = doc(admin.db, 'systemConfig', 'uat');
  await denied(setDoc(toggle, { enabled: true }));
  await denied(glt.workflow.createJobOrder(registration(idFor('NO-SWITCH').replace('PH1-', 'UAT-'))));
  const response = await fetch(`http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents/systemConfig/uat`, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { enabled: { booleanValue: true } } }),
  });
  assert.ok(response.ok, await response.text());
  await denied(operator.workflow.createJobOrder(registration(idFor('NORMAL-STAFF').replace('PH1-', 'UAT-'))));
  await denied(glt.workflow.createJobOrder(registration(idFor('NORMAL-JO'))));
  await denied(getDocsFromServer(collection(glt.db, 'jobOrders')));
  const expired = await client('uat-expired', 'operator', [plan.glt[0]], true, true, Date.now() - 1000);
  await denied(expired.workflow.createJobOrder(registration(idFor('EXPIRED').replace('PH1-', 'UAT-'))));
  const results = [];
  await runScenarios(admin.db, { glt, gltPowerTrain, dyno, bench, supervisor: reviewer }, INITIAL_WORKSTATIONS, INITIAL_CHECKSHETS,
    (row) => results.push(row));
  assert.deepEqual(results.filter((row) => row.outcome === 'FAIL'), []);
  assert.equal(results.length, 28);
  assert.equal(new Set(results.map((row) => row.order)).size, 2);
  assert.equal(results.filter((row) => row.at instanceof Timestamp).length, 18);
  assert.equal(admin.auth.currentUser.uid, admin.uid);
}, 30000);

test('account preflight distinguishes role, station grants, profile type and server expiration', async () => {
  const plan = stationPlan(INITIAL_WORKSTATIONS);
  assert.deepEqual(plan, { glt: ['GLT-E', 'GLT-PT'], dyno: ['D1'], bench: ['TB1'], supervisor: [] });
  assert.deepEqual(stationPlan([...INITIAL_WORKSTATIONS].reverse()), plan);
  const valid = await client('verify-glt', 'operator', [plan.glt[0]], true, true);
  const expired = await client('verify-expired', 'operator', [plan.glt[0]], true, true, Date.now() - 1000);
  const check = (actor, asRole = 'glt', required = [plan.glt[0]]) =>
    verifyUatProfile(actor.db, actor.uid, asRole, required, plan.glt[0]);
  assert.ok(await check(valid) instanceof Timestamp);
  await assert.rejects(check(valid, 'supervisor', []), /role must be supervisor/);
  await assert.rejects(check(valid, 'glt', ['WRONG']), /Missing workstation access: WRONG/);
  await assert.rejects(check(operator), /dedicated account/);
  await assert.rejects(check(unprovisioned), /No staff profile/);
  await assert.rejects(check(expired), /Firestore denied.*expiration/);
  assert.equal(admin.auth.currentUser.uid, admin.uid);
}, 15000);

test('different authenticated clients observe received JO and test finishes in live KPI feeds', async () => {
  const { subscribeKpiFeeds } = await import('../src/services/kpiFeeds.ts');
  const { witaDay, witaRange } = await import('../src/services/kpi.ts');
  const day = witaDay(Date.now());
  const id = idFor('KPI-LIVE');
  let stop;
  let last;
  let listener;
  const observe = (predicate) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('realtime report did not converge')), 8000);
    listener = (feed) => {
      if (feed?.error) { clearTimeout(timer); reject(new Error(feed.error)); }
      else if (feed && !feed.cached && !feed.loading && predicate(feed.data)) { clearTimeout(timer); resolve(); }
    };
    listener(last);
  });
  try {
    stop = subscribeKpiFeeds(supervisor.db, witaRange(day, day), (feed) => { last = feed; listener?.(feed); });
    await observe(() => true);
    await operator.workflow.createJobOrder(registration(id));
    await observe((data) => data.received.some((order) => order.id === id));
    await startGlt(id, 0);
    await operator.workflow.submitGltInspection(glt(id, 1));
    await observe((data) => data.attempts.some((attempt) => attempt.joId === id && attempt.finishedAt instanceof Timestamp));
  } finally { stop?.(); }
}, 20000);

test('published digital revisions pin active runs and both UAT tracks use approved sheets', async () => {
  const { importReference, listCatalog, saveDraft } = await import('../src/services/catalog.ts');
  const { publishSheet, bindingId } = await import('../src/services/checksheets.ts');
  const messages = [];
  await importReference(qaMaster.db, (line) => messages.push(line));
  assert.match(messages[0], /169 new drafts/);
  assert.match(messages[1], /17 new drafts/);
  const [products, templates, profiles, relationships] = await Promise.all(
    ['catalogProducts', 'catalogTemplates', 'catalogStandards', 'catalogRelationships']
      .map((name) => listCatalog(admin.db, name)));
  assert.ok([...products, ...templates, ...profiles, ...relationships].every((entry) => entry.status === 'DRAFT'));
  const map = (entries) => new Map(entries.map((entry) => [entry.id, entry]));
  const [productById, templateById, profileById] = [products, templates, profiles].map(map);
  const unsupported = [];
  for (const relationship of relationships) {
    const product = productById.get(relationship.productId);
    const template = templateById.get(relationship.templateId);
    const profile = profileById.get(relationship.profileId);
    assert.ok(product, relationship.id);
    if (!template || !profile) {
      unsupported.push(relationship.id);
      continue;
    }
    assert.equal(product.compGroup, template.compGroup, relationship.id);
    assert.equal(template.process, relationship.process, relationship.id);
    assert.equal(profile.templateId, template.id, relationship.id);
    assert.equal(profile.unitModel, product.unitModel, relationship.id);
    assert.ok(relationship.process !== 'GLT' || product.compGroup !== 'Cylinder', relationship.id);
  }
  assert.deepEqual(unsupported, ['pm-ptppm-pt-wa6003-torqueconverter--Performance']);
  assert.equal(products.filter((product) => product.compGroup === 'Cylinder').length, 38);
  const product = 'pm-engine-hd7857-engineassy';
  const bench = 'pm-ptppm-pt-gd705a5-transmission';
  const gltId = bindingId(product, 'GLT');
  assert.equal((await read(admin.db, 'catalogRelationships', gltId)).status, 'DRAFT');
  await denied(publishSheet(operator.db, operator.uid, gltId));
  await denied(saveDraft(operator.db, 'catalogProducts', 'extra', {}, 0));
  const engine = await read(admin.db, 'catalogProducts', product);
  const draftId = idFor('DRAFT-CATALOG');
  const pending = { ...registration(draftId), productId: product, componentName: engine.component, model: engine.unitModel };
  await assert.rejects(operator.workflow.createJobOrder(pending), /publish the GLT checksheet/);
  await publishSheet(qaMaster.db, qaMaster.uid, gltId);
  await assert.rejects(operator.workflow.createJobOrder(pending), /publish the Performance checksheet/);
  await denied(setDoc(doc(operator.db, 'jobOrders', draftId), {
    id: draftId, ...pending, customer: '', assembler: '', notes: '',
    status: 'In GLT', gltStatus: 'Pending', performanceStatus: 'Waiting',
    assignedStation: null, assignedStationCode: null, queueOrder: 99, createdBy: operator.uid,
    workflowVersion: 0, gltAttempts: 0, performanceAttempts: 0, lastAttemptId: null, openMriId: null,
    receiveDate: serverTimestamp(), updatedAt: serverTimestamp(), createdAt: serverTimestamp(),
  }));
  assert.equal(await job(draftId), undefined);
  await Promise.all([[bench, 'GLT'], [product, 'Performance'], [bench, 'Performance']].map(
    ([productId, process]) => publishSheet(qaMaster.db, qaMaster.uid, bindingId(productId, process))));
  const id = idFor('PINNED');
  await operator.workflow.createJobOrder({ ...registration(id), productId: product, componentName: engine.component, model: engine.unitModel });
  await startGlt(id, 0);
  const pinned = (await job(id)).activeTest.sheetRevisionId;
  assert.equal(pinned, gltId + '--1');
  const old = await read(admin.db, 'sheetRevisions', pinned);
  const profile = await read(admin.db, 'catalogStandards', old.profileId);
  await saveDraft(qaMaster.db, 'catalogStandards', old.profileId, { ...profile, checkingPointStandards: [
    { itemId: old.fields[0].id, mandatory: false },
  ] }, profile.revision);
  await publishSheet(qaMaster.db, qaMaster.uid, gltId);
  await denied(updateDoc(doc(admin.db, 'sheetRevisions', pinned), { name: 'Rewrite' }));
  assert.deepEqual((await read(admin.db, 'sheetRevisions', pinned)).fields, old.fields);
  const answers = Object.fromEntries(old.fields.map((field) => [field.id, 'GOOD']));
  await assert.rejects(operator.workflow.submitDigital({ joId: id, stationCode: 'GLT-E', workflowVersion: 1,
    testType: 'GLT', revisionId: gltId + '--2', answers, notes: '' }), /pinned/);
  const forged = doc(operator.db, 'testingAttempts', idFor('FORGED-DIGITAL'));
  const draft = writeBatch(operator.db);
  const stored = await job(id);
  const measurements = Object.fromEntries(old.fields.map((field, index) => [
    field.id, { value: index === 0 ? 'NG' : 'GOOD', result: 'GOOD', unit: field.unit },
  ]));
  draft.set(forged, { id: forged.id, joId: id, joNumber: id, testType: 'GLT', attemptNumber: 1,
    stationCode: 'GLT-E', stationName: 'GLT Engine Gate', operatorUid: operator.uid, operator: 'operator',
    measurements, overallResult: 'GOOD', failedParameters: [], notes: '', createdAt: serverTimestamp(),
    templateId: old.templateId, templateVersion: String(old.templateRevision), startedAt: stored.activeTest.startedAt,
    finishedAt: serverTimestamp(), retest: null, sheetRevisionId: pinned });
  for (const part of [0, 1]) draft.set(doc(operator.db, 'sheetChecks', forged.id + '--' + part), {
    attemptId: forged.id, part, checkedAt: serverTimestamp(),
  });
  draft.update(doc(operator.db, 'jobOrders', id), {
    status: 'In Performance', gltStatus: 'GOOD', gltInspector: 'operator', gltFinishDate: serverTimestamp(),
    gltAttempts: 1, workflowVersion: 2, lastAttemptId: forged.id, activeTest: null, retest: null,
    lastGltFinishedAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  await denied(draft.commit());
  assert.equal((await job(id)).activeTest.sheetRevisionId, pinned);
  await operator.workflow.submitDigital({ joId: id, stationCode: 'GLT-E', workflowVersion: 1,
    testType: 'GLT', revisionId: pinned, answers, notes: '' });
  assert.equal((await attempts(id))[0].sheetRevisionId, pinned);
  assert.equal(await operator.workflow.autoAllocate(id),'exception'); // individual dyno not yet approved

  await denied(setDoc(doc(admin.db, 'systemConfig', 'checksheets'), { enabled: true }));
  const activation = await fetch(`http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents/systemConfig/checksheets`, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { enabled: { booleanValue: true } } }),
  });
  assert.ok(activation.ok, await activation.text());
  await denied(operator.workflow.createJobOrder(registration(idFor('MISSING-PRODUCT'))));
  const plan = stationPlan(INITIAL_WORKSTATIONS);
  const {approveRoomProposal,referenceProducts}=await import('../src/services/roomMaster.ts');
  for (const [unitModel, component, station] of [['HD785-7','ENGINE ASSY','D1'],['GD705A-5','TRANSMISSION','TB1']]) {
    const productId=referenceProducts.find(p=>p.unitModel===unitModel && p.component===component).id;
    await saveDraft(qaMaster.db,'catalogRelationships','compat-'+productId,
      {kind:'ROOM_COMPATIBILITY_DRAFT',productId,proposedStationCodes:[station]},0);
    await approveRoomProposal(qaMaster.db,productId,1,qaMaster.uid);
  }
  assert.equal(await operator.workflow.autoAllocate(id),'assigned');
  assert.equal((await job(id)).assignedStationCode,'D1');
  assert.equal(await operator.workflow.autoAllocate(id),'not-needed');
  const independentDyno=await client('independent-dyno','operator',['D1']);
  const independentId=await independentDyno.workflow.createJobOrder({...registration(idFor('INDEPENDENT')),productId:product,componentName:engine.component,model:engine.unitModel,receivingStationCode:'D1',independentRetest:true,notes:'Verification after site repair',previousReference:'SITE-REF'});
  const independent=await job(independentId);assert.equal(independent.gltStatus,'Not Applicable');assert.equal(independent.assignedStationCode,null);assert.equal(independent.inspectionPurpose,'Independent Retest');
  await assert.rejects(independentDyno.workflow.startTest({joId:independentId,workflowVersion:0,stationCode:'D1',testType:'Performance'}),/approval|assigned/);
  await supervisor.workflow.allocateWorkstation({joId:independentId,workflowVersion:0,stationCode:'D1',queueOrder:1});
  assert.equal((await job(independentId)).assignedStationCode,'D1');
  assert.equal((await job(independentId)).independentRetestApproval.approvedByUid,supervisor.uid);
  const autoOrder=await operator.workflow.createJobOrder({...registration(idFor('AUTO-QUEUE')),productId:product,componentName:engine.component,model:engine.unitModel});
  await startGlt(autoOrder,0);
  const autoRevision=(await job(autoOrder)).activeTest.sheetRevisionId;
  const autoSheet=await read(admin.db,'sheetRevisions',autoRevision);
  const goodAnswers=Object.fromEntries(autoSheet.fields.map(f=>[f.id,'GOOD']));
  await operator.workflow.submitDigital({joId:autoOrder,stationCode:'GLT-E',workflowVersion:1,testType:'GLT',revisionId:autoRevision,answers:goodAnswers,notes:''});
  await denied(updateDoc(doc(otherDyno.db,'jobOrders',autoOrder),{assignedStation:'Dyno 1',assignedStationCode:'D1',queueOrder:1,workflowVersion:3,updatedAt:serverTimestamp()}));
  assert.equal(await operator.workflow.autoAllocate(autoOrder),'assigned');
  const a=await job(id),b=await job(autoOrder);
  const ready=(await getDocsFromServer(query(collection(supervisor.db,'jobOrders'),where('status','==','In Performance')))).docs.map(d=>({...d.data(),id:d.id})).filter(o=>o.assignedStationCode==='D1'&&!o.activeTest).sort((x,y)=>x.queueOrder-y.queueOrder||(x.receiveDate?.toMillis()??0)-(y.receiveDate?.toMillis()??0)||x.id.localeCompare(y.id));
  const idx=ready.findIndex(o=>o.id===autoOrder);assert.ok(idx>0);
  const previous=ready[idx-1];
  await supervisor.workflow.moveQueue({joId:autoOrder,otherId:previous.id,stationCode:'D1',version:b.workflowVersion,otherVersion:previous.workflowVersion,direction:-1,ordered:ready.map(o=>({id:o.id,version:o.workflowVersion}))});
  assert.ok((await job(autoOrder)).queueOrder<(await job(previous.id)).queueOrder);
  const afterMove=await job(autoOrder);
  await assert.rejects(supervisor.workflow.allocateWorkstation({joId:autoOrder,workflowVersion:afterMove.workflowVersion,stationCode:'D2',queueOrder:1}),/outside the standard/);
  await assert.rejects(supervisor.workflow.allocateWorkstation({joId:autoOrder,workflowVersion:afterMove.workflowVersion,stationCode:'TB1',queueOrder:1,overrideReason:'Fixture verified'}),/incompatible/);
  await supervisor.workflow.allocateWorkstation({joId:autoOrder,workflowVersion:afterMove.workflowVersion,stationCode:'D2',queueOrder:1,overrideReason:'Fixture and actual dyno capacity verified'});
  const switched=await job(autoOrder);assert.equal(switched.assignedStationCode,'D2');assert.equal(switched.allocationOverride.approvedByUid,supervisor.uid);
  await otherDyno.workflow.startTest({joId:autoOrder,workflowVersion:switched.workflowVersion,stationCode:'D2',testType:'Performance'});
  const activeException=await job(autoOrder);assert.equal(activeException.activeTest.stationCode,'D2');
  await assert.rejects(supervisor.workflow.allocateWorkstation({joId:autoOrder,workflowVersion:activeException.workflowVersion,stationCode:'D1',queueOrder:1}),/already started/);
  const perfRevision=activeException.activeTest.sheetRevisionId;const perfSheet=await read(admin.db,'sheetRevisions',perfRevision);
  const perfAnswers=Object.fromEntries(perfSheet.fields.map(f=>[f.id,f.kind==='number'?f.min??f.max??0:f.kind==='dropdown'?f.passing[0]??f.options[0]:'GOOD']));
  await otherDyno.workflow.submitDigital({joId:autoOrder,stationCode:'D2',workflowVersion:activeException.workflowVersion,testType:'Performance',revisionId:perfRevision,answers:perfAnswers,notes:'Close exception regression'});
  const approvedAttempt=(await attempts(autoOrder))[0];
  const review={attemptId:approvedAttempt.id,joId:autoOrder,approvedByUid:supervisor.uid,approvedBy:'supervisor',approvedAt:serverTimestamp()};
  await denied(setDoc(doc(operator.db,'inspectionApprovals',approvedAttempt.id),{...review,approvedByUid:operator.uid,approvedBy:'operator'}));
  await setDoc(doc(supervisor.db,'inspectionApprovals',approvedAttempt.id),review);
  assert.equal((await read(operator.db,'inspectionApprovals',approvedAttempt.id)).approvedBy,'supervisor');
  await denied(updateDoc(doc(supervisor.db,'inspectionApprovals',approvedAttempt.id),{approvedBy:'Changed'}));
  const photoOrder=await operator.workflow.createJobOrder({...registration(idFor('PHOTO')),productId:product,componentName:engine.component,model:engine.unitModel});
  await startGlt(photoOrder,0);const photoRev=(await job(photoOrder)).activeTest.sheetRevisionId;
  const photoSheet=await read(admin.db,'sheetRevisions',photoRev);const badAnswers=Object.fromEntries(photoSheet.fields.map((f,i)=>[f.id,i===0?'NG':'GOOD']));
  await assert.rejects(operator.workflow.submitDigital({joId:photoOrder,stationCode:'GLT-E',workflowVersion:1,testType:'GLT',revisionId:photoRev,answers:badAnswers,notes:''}),/observation/);
  const evidence='data:image/jpeg;base64,/9j/2Q==';
  await operator.workflow.submitDigital({joId:photoOrder,stationCode:'GLT-E',workflowVersion:1,testType:'GLT',revisionId:photoRev,answers:badAnswers,notes:'Photo test',photoEvidence:evidence});
  const photoAttempt=(await attempts(photoOrder))[0];assert.equal(photoAttempt.overallResult,'NG');
  assert.equal((await read(supervisor.db,'attemptEvidence',photoAttempt.id)).image,evidence);
  await denied(getDocFromServer(doc(unprovisioned.db,'attemptEvidence',photoAttempt.id)));
  await denied(updateDoc(doc(operator.db,'attemptEvidence',photoAttempt.id),{image:'other'}));
  const glt = await client('digital-uat-glt', 'operator', [plan.glt[0]], true, true);
  const gltPowerTrain=await client('digital-uat-glt-pt','operator',[plan.glt[1]],true,true);
  const dyno = await client('digital-uat-dyno', 'operator', plan.dyno, true, true);
  const benchClient = await client('digital-uat-bench', 'operator', plan.bench, true, true);
  const reviewer = await client('digital-uat-supervisor', 'supervisor', [], true, true);
  const results = [];
  await runScenarios(admin.db, { glt, gltPowerTrain, dyno, bench: benchClient, supervisor: reviewer }, INITIAL_WORKSTATIONS,
    INITIAL_CHECKSHETS, (row) => results.push(row), true);
  assert.deepEqual(results.filter((row) => row.outcome === 'FAIL'), []);
  assert.equal(results.length, 28);
}, 60000);

test('report listeners exclude UAT before query caps and signal truncated operational history', async () => {
  const { subscribeKpiFeeds, kpiPageSize, loadAttemptOrders } = await import('../src/services/kpiFeeds.ts');
  const { witaRange } = await import('../src/services/kpi.ts');
  const range = witaRange('2025-02-02', '2025-02-02');
  const stamp = (ms) => ({ timestampValue: new Date(range.fromMs + ms).toISOString() });
  const prefix = `projects/${projectId}/databases/(default)/documents`;
  const writes = [];
  const add = (collectionName, id, fields) => writes.push({ update: { name: `${prefix}/${collectionName}/${id}`, fields } });
  for (let i = 0; i < kpiPageSize + 20; i++) {
    const id = `UAT-HISTORY-${i}`;
    add('jobOrders', id, { receiveDate: stamp(60000 + i), completedAt: stamp(90000 + i), status: { stringValue: 'Done' } });
    add('testingAttempts', `UAT-REPORT-ATTEMPT-${i}`, { joId: { stringValue: id }, finishedAt: stamp(90000 + i) });
  }
  for (let i = 0; i < kpiPageSize + 3; i++) {
    const id = `AAAA-REPORT-${i}`;
    add('jobOrders', id, { receiveDate: stamp(i), completedAt: stamp(50000 + i), status: { stringValue: 'Done' } });
    add('testingAttempts', `GENERIC-DOC-ID-${i}`, { joId: { stringValue: id }, finishedAt: stamp(50000 + i) });
  }
  add('jobOrders', 'ZZZZ-REPORT', { receiveDate: stamp(10), completedAt: stamp(12), status: { stringValue: 'Done' } });
  const response = await fetch(`http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents:commit`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ writes }),
  });
  assert.ok(response.ok, await response.text());
  let stop;
  try {
    const result = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('report listeners timed out')), 10000);
      stop = subscribeKpiFeeds(admin.db, range, (feed) => {
        if (feed.error) { clearTimeout(timer); reject(new Error(feed.error)); }
        else if (!feed.loading && !feed.cached) { clearTimeout(timer); resolve(feed); }
      });
    });
    assert.deepEqual(result.truncated.sort(), ['attempts', 'completed', 'received']);
    assert.equal(result.data.received.length, kpiPageSize + 1);
    assert.equal(result.data.completed.length, kpiPageSize + 1);
    assert.equal(result.data.attempts.length, kpiPageSize);
    assert.ok(result.data.completed.some((order) => order.id === 'ZZZZ-REPORT'));
    assert.ok(result.data.attempts.every((entry) => !entry.joId.startsWith('UAT-')));
    const joined = await loadAttemptOrders(admin.db, [...result.data.attempts.map((entry) => entry.joId), 'UAT-HISTORY-0']);
    assert.equal(joined.length, kpiPageSize);
  } finally { stop?.(); }
}, 20000);

test('certificate reads completed approved first-pass and retest attempts with staff-only access', async () => {
  const { loadCertificateEvidence } = await import('../src/services/certificate.ts');
  const productId = 'pm-engine-hd7857-engineassy';
  const product = await read(admin.db, 'catalogProducts', productId);
  async function createAndFinish(id, retest, gltRetest = false) {
    await operator.workflow.createJobOrder({ ...registration(id), productId, componentName: product.component, model: product.unitModel });
    const test = async (testType, stationCode, workflowVersion, ng = false) => {
      const input = { joId: id, testType, stationCode, workflowVersion };
      const tester = testType === 'GLT' ? operator : dynoOperator;
      await tester.workflow.startTest(input);
      const revisionId = (await job(id)).activeTest.sheetRevisionId;
      const sheet = await read(admin.db, 'sheetRevisions', revisionId);
      const answers = Object.fromEntries(sheet.fields.map((field) => [field.id,
        field.kind === 'number' ? field.min ?? field.max ?? 0 : 'GOOD']));
      if (ng) {
        const field = sheet.fields.find((candidate) => candidate.kind === 'number' || candidate.kind === 'judgment');
        answers[field.id] = field.kind === 'judgment' ? 'NG' : field.min !== null ? field.min - 1 : field.max + 1;
      }
      await tester.workflow.submitDigital({ ...input, workflowVersion: workflowVersion + 1, revisionId, answers, notes: 'Local verification' });
    };
    await assert.rejects(loadCertificateEvidence(admin.db, admin.uid, id), /completed/);
    await test('GLT', 'GLT-E', 0, gltRetest);
    if (gltRetest) {
      const correction = { joId: id, workflowVersion: 2, correctiveAction: 'Seal replaced during local verification' };
      await assert.rejects(dynoOperator.workflow.authorizeRetest(correction), /responsible workstation/);
      await operator.workflow.authorizeRetest(correction);
      await test('GLT', 'GLT-E', 3);
    }
    const base = gltRetest ? 3 : 0;
    await supervisor.workflow.allocateWorkstation({ joId: id, workflowVersion: base + 2, stationCode: 'D1', queueOrder: 1 });
    await test('Performance', 'D1', base + 3, retest);
    if (retest) {
      await assert.rejects(loadCertificateEvidence(admin.db, admin.uid, id), /completed/);
      await assert.rejects(otherDyno.workflow.authorizeRetest({joId:id,workflowVersion:base+5,correctiveAction:'Wrong station'}),/responsible workstation/);
      await dynoOperator.workflow.authorizeRetest({ joId: id, workflowVersion: base + 5, correctiveAction: 'Local retest verification' });
      await test('Performance', 'D1', base + 6);
    }
    const result = await loadCertificateEvidence(supervisor.db, supervisor.uid, id);
    assert.equal(result.mode, retest ? 'GOOD after retest' : 'First-pass GOOD');
    assert.equal(result.history.length, 1 + Number(retest) + Number(gltRetest));
    if (gltRetest) assert.equal(result.history.find((attempt) => attempt.retest)?.retest.authorizedByUid, supervisor.uid);
    assert.equal(result.final.id, (await job(id)).lastAttemptId);
    assert.equal(result.final.sheetRevisionId, result.sheet.id);
    assert.equal(result.final.operatorUid, dynoOperator.uid);
    assert.ok(result.leadTimeMs >= 0);
    return result;
  }

  const legacyId = 'CERT-BROWSER-LEGACY';
  const fixture = await fetch(`http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents/jobOrders/${legacyId}`, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: {
      id: { stringValue: legacyId }, joNumber: { stringValue: legacyId }, status: { stringValue: 'Done' },
      group: { stringValue: 'Engine' }, componentName: { stringValue: 'Legacy engine' }, model: { stringValue: 'Legacy' },
      assembler: { stringValue: '' }, performanceStatus: { stringValue: 'GOOD' }, gltStatus: { stringValue: 'GOOD' },
      completedAt: { timestampValue: new Date().toISOString() },
    } }),
  });
  assert.ok(fixture.ok, await fixture.text());
  await assert.rejects(loadCertificateEvidence(admin.db, admin.uid, legacyId), /no linked final attempt/);
  const first = await createAndFinish('CERT-BROWSER-FIRST', false);
  await createAndFinish('CERT-BROWSER-RETEST', true);
  await createAndFinish('CERT-DIGITAL-GLT-RETEST', false, true);
  await assert.rejects(loadCertificateEvidence(unprovisioned.db, unprovisioned.uid, first.joNumber), /active operational/);
  await assert.rejects(loadCertificateEvidence(inactive.db, inactive.uid, first.joNumber), /active operational/);
  await assert.rejects(loadCertificateEvidence(admin.db, admin.uid, 'UAT-EXAMPLE'), /excluded/);
  await denied(getDocFromServer(doc(visitor.db, 'testingAttempts', first.final.id)));
}, 30000);

test('enabling the Core Trial switch outside the staging project cannot authorize a manual JO', async () => {
  const url = `http://${firestoreAddress}/v1/projects/${projectId}/databases/(default)/documents/systemConfig/coreTrial`;
  const headers = {Authorization: 'Bearer owner', 'Content-Type': 'application/json'};
  const result = await fetch(url, {method: 'PATCH', headers, body: JSON.stringify({fields: {enabled: {booleanValue:true}}})});
  assert.ok(result.ok);
  try {
    await denied(operator.workflow.createJobOrder({...registration(idFor('FOREIGN-TRIAL')), expectedManual:true}));
  } finally {
    assert.ok((await fetch(url,{method:'DELETE',headers})).ok);
  }
});

test('receiving requires the matching GLT station in both service and rules', async () => {
  await assert.rejects(supervisor.workflow.createJobOrder(registration(idFor('SPV-RECEIVE'))), /role/);
  await assert.rejects(dynoOperator.workflow.createJobOrder(registration(idFor('DYNO-RECEIVE'))), /GLT station/);
  await assert.rejects(operator.workflow.createJobOrder({...registration(idFor('WRONG-GROUP')),group:'Power Train'}), /GLT station/);
  const productId = 'pm-engine-hd7857-engineassy';
  const product = await read(admin.db, 'catalogProducts', productId);
  const original=await job(await operator.workflow.createJobOrder({ ...registration(idFor('MATCHING-GLT')), productId, componentName: product.component, model: product.unitModel }));
  const id=idFor('DIRECT-BYPASS');
  await denied(setDoc(doc(dynoOperator.db,'jobOrders',id),{...original,id,joNumber:id,createdBy:dynoOperator.uid,
    receiveDate:serverTimestamp(),createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
});


test('read optimization: scoped active feed and bounded UID-specific report reuse',async()=>{
  const statuses=['In GLT','In Performance','MRI Review','Retest Review'];
  const full=await getDocsFromServer(query(collection(supervisor.db,'jobOrders'),where('status','in',statuses)));
  const expected=full.docs.filter(d=>!d.id.startsWith('UAT-')&&d.data().group==='Engine').map(d=>d.id).sort();
  const actual=await new Promise((resolve,reject)=>{
    const stop=subscribeWorkspace(event=>{if('error'in event){stop();reject(Error(event.error));}else if(event.feed==='activeOrders'&&!event.fromCache&&!event.pending){stop();resolve(event.rows.map(j=>j.id).sort());}},operator.db,'operations','activeJobs',{field:'group',value:'Engine'});
  });
  assert.deepEqual(actual,expected);
  const day=witaDay(Date.now());const range=witaRange(day,day);
  const first=loadKpiSnapshot(supervisor.db,range,'operations',supervisor.uid);
  const repeat=loadKpiSnapshot(supervisor.db,range,'operations',supervisor.uid,true);
  assert.equal(first,repeat,'repeat refresh must share the original request');
  const result=await first;assert.equal(result.loading,false);assert.equal(result.cached,false);
  const distinct=loadKpiSnapshot(admin.db,range,'operations',admin.uid);
  assert.notEqual(first,distinct);await distinct;
},20000);
