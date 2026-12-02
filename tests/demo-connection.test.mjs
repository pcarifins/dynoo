import assert from 'node:assert/strict';
import { test } from 'node:test';
import { manualStaging, firestoreTransport } from '../src/services/deployment.ts';
import { connectionFailure } from '../src/services/connection.ts';
import { demoAnswers, demoCertificate, demoJob, demoStorageKey, restoreDemo, seedDemo, updateDemo } from './support/demo.ts';

test('device enrollment requires the explicit flag, staging hostname and project, and default database', () => {
  const env = { VITE_DYNODYN_MANUAL_ACCESS: 'true', VITE_FIREBASE_PROJECT_ID: 'dynodyn-staging' };
  const origin = 'https://dynodyn-staging.pages.dev';
  assert.equal(manualStaging(env, origin), true);
  assert.equal(manualStaging({ ...env, VITE_FIREBASE_FIRESTORE_DATABASE_ID: '(default)' }, origin), true);
  for (const config of [{ VITE_DYNODYN_MANUAL_ACCESS: undefined }, { VITE_DYNODYN_MANUAL_ACCESS: 'false' },
    { VITE_FIREBASE_PROJECT_ID: 'dynodyn-prod' }, { VITE_FIREBASE_FIRESTORE_DATABASE_ID: 'other-database' }]) {
    assert.equal(manualStaging({ ...env, ...config }, origin), false);
  }
  for (const site of ['http://dynodyn-staging.pages.dev', 'https://preview.dynodyn-staging.pages.dev', 'https://dynodyn.pages.dev']) {
    assert.equal(manualStaging(env, site), false);
  }
});

test('Firestore transport settings are mutually exclusive, and network diagnostics can retry', () => {
  assert.deepEqual(firestoreTransport('true'), { experimentalForceLongPolling: true, experimentalAutoDetectLongPolling: false });
  assert.deepEqual(firestoreTransport(undefined), { experimentalAutoDetectLongPolling: true });
  assert.equal(connectionFailure({ code: 'unavailable' }).retry, true);
  assert.match(connectionFailure({ code: 'permission-denied', message: 'unsafe details' }).message, /denied/);
  assert.match(connectionFailure({ code: 'unauthenticated' }).message, /sign in again/);
  assert.equal(connectionFailure({ code: 'permission-denied' }).retry, false);
});

test('local simulation enforces roles and transitions, pins revisions and keeps retest history across refresh', () => {
  let state = seedDemo(1796182800000);
  const id = 'DEMO-UNIT';
  const order = () => state.orders.find((item) => item.id === id);
  let time = 1796182900000;
  const act = (role, action) => { state = updateDemo(state, role, { id, ...action }, time += 1000); };
  act('Admin', { type: 'receive', productId: 'demo-bench', serial: 'SIMULATED' });
  assert.throws(() => act('Admin', { type: 'receive', productId: 'demo-bench', serial: 'SIMULATED' }), /already exists/);
  assert.throws(() => act('Admin', { type: 'start' }), /assigned operator/);
  act('GLT Operator', { type: 'start' });
  assert.throws(() => act('GLT Operator', { type: 'start' }), /waiting order/);
  act('GLT Operator', { type: 'finish', answers: demoAnswers(order().running.sheet, false) });
  assert.throws(() => demoCertificate(order()), /Performance GOOD/);
  assert.throws(() => act('GLT Operator', { type: 'authorize', correction: 'Simulated reseal' }), /supervisor/);
  act('Supervisor', { type: 'authorize', correction: 'Simulated reseal' });
  act('GLT Operator', { type: 'start' });
  act('GLT Operator', { type: 'finish', answers: demoAnswers(order().running.sheet) });
  act('Supervisor', { type: 'assign' });
  assert.throws(() => act('Dyno Operator', { type: 'start' }), /assigned operator/);
  act('Bench Operator', { type: 'start' });
  act('QA Master', { type: 'revise' });
  assert.equal(order().running.sheet.templateRevision, 1);
  act('Bench Operator', { type: 'finish', answers: demoAnswers(order().running.sheet, false) });
  act('Supervisor', { type: 'authorize', correction: 'Simulated valve adjustment' });
  act('Bench Operator', { type: 'start' });
  state = restoreDemo({ getItem: (key) => { assert.equal(key, demoStorageKey); return JSON.stringify(state); } });
  assert.equal(order().running.sheet.templateRevision, 2);
  act('Bench Operator', { type: 'finish', answers: demoAnswers(order().running.sheet) });
  assert.throws(() => act('Bench Operator', { type: 'finish', answers: {} }), /starting operator/);
  const evidence = demoCertificate(order());
  assert.equal(evidence.mode, 'GOOD after retest');
  assert.equal(evidence.history.length, 3);
  assert.equal(evidence.final.retest.previousAttemptId, evidence.history.at(-1).id);
  assert.equal(demoJob(order()).assignedStationCode, 'TB1');
  assert.ok(evidence.leadTimeMs > 0);
});
