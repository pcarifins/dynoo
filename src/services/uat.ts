import { evaluateSheet, loadSheet, resolveProduct, type Product, type Process, type Sheet } from './checksheets';
import { listCatalog } from './catalog';
import { deleteApp, initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, signInWithEmailAndPassword, type Auth } from 'firebase/auth';
import {
  collection, deleteDoc, doc, getDocFromServer, getDocsFromServer, initializeFirestore,
  limit, query, terminate, Timestamp, updateDoc, where, type Firestore, type DocumentData,
} from 'firebase/firestore';
import { getFirebase } from './firebase';
import { firestoreTransport } from './deployment';
import { createWorkflow, readStaffProfile } from './workflow';
import { durationBetween } from './leadTime';
import type { ChecksheetTemplate, TestMeasurementRecord, Workstation } from '../types';

export const actors = ['glt', 'dyno', 'bench', 'supervisor'] as const;
export const actorLabels = { glt: 'GLT', dyno: 'Dyno', bench: 'Bench', supervisor: 'Supervisor' } as const;
export type Actor = typeof actors[number];
export type Credentials = Record<Actor, { email: string; password: string }>;
export type Result = { order: string; step: string; outcome: 'PASS' | 'FAIL'; detail?: string; at?: Timestamp };
type Workflow = ReturnType<typeof createWorkflow>;
export type Session = { flow: Workflow; db: Firestore; uid: string };

export const isUatOrder = (id: string) => id.startsWith('UAT-');
export function stagingEnabled(flag: unknown, project: unknown, origin: string) {
  return flag === 'true' && project === 'dynodyn-staging' && origin === 'https://dynodyn-staging.pages.dev';
}
export function stagingPage() {
  return stagingEnabled(import.meta.env.VITE_DYNODYN_UAT_ENABLED, import.meta.env.VITE_FIREBASE_PROJECT_ID, location.origin) &&
    ['', '(default)'].includes(import.meta.env.VITE_FIREBASE_FIRESTORE_DATABASE_ID?.trim() ?? '');
}

export function stationPlan(stations: Workstation[]) {
  function find(category: Workstation['category'], group: 'Engine' | 'Power Train', preferredCode: string) {
    const candidates = stations.filter((station) => station.category === category &&
      station.status !== 'Maintenance' && station.compatibleGroups.includes(group));
    const found = candidates.find((station) => station.code === preferredCode) ??
      candidates.sort((left, right) => left.code.localeCompare(right.code))[0];
    if (!found) throw new Error(`No available ${category} station for ${group}.`);
    return found.code;
  }
  return {
    glt: [...new Set([find('GLT Inspection Gates', 'Engine', 'GLT-E'), find('GLT Inspection Gates', 'Power Train', 'GLT-PT')])],
    dyno: [find('Engine Dynamometer Bays', 'Engine', 'D1')],
    bench: [find('Power Train & Bench Stations', 'Power Train', 'TB1')],
    supervisor: [],
  };
}

function ensure(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function rejected(operation: Promise<unknown>, matches: (error: unknown) => boolean) {
  try { await operation; }
  catch (error) {
    if (matches(error)) return;
    throw error;
  }
  throw new Error('Unexpectedly accepted an operation that should have been rejected.');
}

export async function runScenarios(admin: Firestore, users: Record<Actor, Session>, stations: Workstation[],
  templates: ChecksheetTemplate[], emit: (result: Result) => void, digital = false) {
  const plan = stationPlan(stations);
  const products = digital ? await listCatalog(admin, 'catalogProducts') as Product[] : [];
  for (const actor of ['dyno', 'bench'] as const) {
    const order = `UAT-${actor.toUpperCase()}-${crypto.randomUUID().toUpperCase()}`;
    let step = 'Load checksheet';
    const isDyno = actor === 'dyno';
    const group: 'Engine' | 'Power Train' = isDyno ? 'Engine' : 'Power Train';
    const template = templates.find((item) => item.group === group && item.categoryKey === (isDyno ? 'engine_assy' : 'transmission'));
    const glt = users.glt.flow;
    const supervisor = users.supervisor.flow;
    const performance = users[actor].flow;
    const stationCode = plan[actor][0];
    const gltCode = plan.glt.find((code) => stations.some((station) => station.code === code && station.compatibleGroups.includes(group)))!;
    const ref = doc(admin, 'jobOrders', order);
    const read = async () => (await getDocFromServer(ref)).data();
    async function check(name: string, action: () => Promise<Timestamp | void>) {
      step = name;
      const at = await action();
      emit({ order, step, outcome: 'PASS', ...(at ? { at } : {}) });
    }
    try {
      const product = digital ? resolveProduct(products, group, isDyno ? 'HD785-7' : 'GD705A-5', isDyno ? 'ENGINE ASSY' : 'TRANSMISSION') : undefined;
      ensure(!digital || product, 'The approved UAT reference product is missing.');
      ensure(digital || template, 'The saved legacy UAT template is missing.');
      function synthetic(sheet: Sheet, ng: boolean) {
        const answers: Record<string, string | number> = {};
        for (const field of sheet.fields) {
          answers[field.id] = field.kind === 'number' ? field.min ?? field.max ?? 0 :
            field.kind === 'judgment' ? 'GOOD' : field.kind === 'dropdown' ? field.passing[0] ?? field.options[0] : 'Synthetic UAT';
        }
        if (ng) {
          const field = sheet.fields.find((item) => item.kind === 'judgment' ||
            (item.kind === 'number' && (item.min !== null || item.max !== null)) ||
            (item.kind === 'dropdown' && item.passing.length && item.options.some((option) => !item.passing.includes(option))));
          ensure(field, 'The approved Performance sheet has no rule that can generate an NG result.');
          answers[field.id] = field.kind === 'judgment' ? 'NG' : field.kind === 'number'
            ? (field.max !== null ? field.max + 1 : field.min! - 1)
            : field.options.find((option) => !field.passing.includes(option))!;
        }
        ensure(evaluateSheet(sheet, answers).result === (ng ? 'NG' : 'GOOD'), 'Synthetic values did not exercise the intended judgment.');
        return answers;
      }
      const digitalRuns = new Map<number, Parameters<Workflow['submitDigital']>[0]>();
      async function submission(flow: Workflow, process: Process, version: number, code: string, ng = false) {
        let payload = digitalRuns.get(version);
        if (!payload) {
          const revisionId = (await read())?.activeTest?.sheetRevisionId;
          ensure(revisionId, 'No published revision is pinned to this run.');
          const sheet = await loadSheet(admin, revisionId);
          payload = { joId: order, workflowVersion: version, stationCode: code, testType: process,
            revisionId, answers: synthetic(sheet, ng), notes: 'Synthetic staging UAT' };
          digitalRuns.set(version, payload);
        }
        await flow.submitDigital(payload);
      }
      const received = { joNumber: order, group, ...(product ? { productId: product.id } : {}), componentName: product?.component ?? template?.title ?? '',
        model: product?.unitModel ?? template?.modelFamilies[0] ?? 'UAT', serialNumber: order, priority: 'Normal' as const, notes: 'AUTOMATED STAGING UAT' };
      const pass: Record<string, TestMeasurementRecord> = {};
      for (const item of (template?.sections ?? []).flatMap((section) => section.items)) {
        pass[item.id] = { value: item.type === 'number' ? item.min ?? item.max ?? 0 : 'Synthetic satisfactory reading',
          result: 'GOOD', ...(item.unit ? { unit: item.unit } : {}) };
      }
      const failedKey = Object.keys(pass)[0];
      ensure(digital || failedKey, 'Saved legacy checksheet contains no measurements.');
      const fail = { ...pass, [failedKey]: { ...pass[failedKey], result: 'NG' as const } };
      const good = { fuel: true, water: true, combustion: true, lubrication: true };
      const startGlt = { joId: order, workflowVersion: 0, stationCode: gltCode, testType: 'GLT' as const };
      const finishGlt = { ...startGlt, workflowVersion: 1, notes: 'Synthetic GLT', checks: good };
      const startPerf = { joId: order, workflowVersion: 3, stationCode, testType: 'Performance' as const };
      const finishPerf = { joId: order, workflowVersion: 4, stationCode, measurements: fail, overallResult: 'NG' as const,
        notes: 'Synthetic NG for retest', templateId: template?.id ?? '', templateVersion: template?.version ?? '' };
      const duplicate = (error: unknown) => error instanceof Error && /changed|already exists/.test(error.message);

      await check('JO receiving', async () => { await glt.createJobOrder(received); return (await read())!.receiveDate; });
      await check('Reject duplicate JO', () => rejected(glt.createJobOrder(received), duplicate));
      await check('GLT start', async () => { await glt.startTest(startGlt); return (await read())!.activeTest.startedAt; });
      await check('Reject duplicate start', () => rejected(glt.startTest(startGlt), duplicate));
      await check('GLT GOOD', async () => { await (digital ? submission(glt, 'GLT', 1, gltCode) : glt.submitGltInspection(finishGlt)); return (await read())!.gltFinishDate; });
      await check('Reject duplicate finish', () => rejected(digital ? submission(glt, 'GLT', 1, gltCode) : glt.submitGltInspection(finishGlt), duplicate));
      await check('Performance allocation', async () => {
        await supervisor.allocateWorkstation({ joId: order, workflowVersion: 2, stationCode, queueOrder: 99 });
        return (await read())!.updatedAt;
      });
      await check('Performance start', async () => { await performance.startTest(startPerf); return (await read())!.activeTest.startedAt; });
      await check('Performance NG', async () => { await (digital ? submission(performance, 'Performance', 4, stationCode, true) : performance.submitPerformanceTest(finishPerf)); return (await read())!.lastPerformanceFinishedAt; });
      await check('Supervisor retest authorization', async () => {
        await supervisor.authorizeRetest({ joId: order, workflowVersion: 5, correctiveAction: 'Synthetic correction' });
        return (await read())!.retest.authorizedAt;
      });
      await check('Retest start', async () => {
        await performance.startTest({ ...startPerf, workflowVersion: 6 }); return (await read())!.activeTest.startedAt;
      });
      await check('Retest GOOD', async () => {
        if (digital) await submission(performance, 'Performance', 7, stationCode);
        else await performance.submitPerformanceTest({ ...finishPerf, workflowVersion: 7, measurements: pass, overallResult: 'GOOD', notes: 'Synthetic GOOD' });
        return (await read())!.completedAt;
      });
      step = 'Verify persisted history and Lead Time';
      const job = await read();
      const history = (await getDocsFromServer(query(collection(admin, 'testingAttempts'), where('joId', '==', order), limit(10))))
        .docs.map((snapshot) => snapshot.data());
      const initial = history.find((attempt) => attempt.testType === 'GLT');
      const ng = history.find((attempt) => attempt.testType === 'Performance' && attempt.overallResult === 'NG');
      const retest = history.find((attempt) => attempt.testType === 'Performance' && attempt.overallResult === 'GOOD');
      ensure(job?.status === 'Done' && history.length === 3 && initial && ng && retest, 'Expected one GLT and two Performance attempts.');
      ensure(initial.operatorUid === users.glt.uid && ng.operatorUid === users[actor].uid && retest.operatorUid === users[actor].uid &&
        initial.overallResult === 'GOOD' && retest.retest.authorizedByUid === users.supervisor.uid &&
        retest.retest.previousAttemptId === ng.id && retest.retest.previousFinishedAt.isEqual(ng.finishedAt) &&
        initial.finishedAt.isEqual(job.gltFinishDate) && retest.finishedAt.isEqual(job.completedAt), 'Saved attempt links or identities differ.');
      ensure(!digital || history.every((attempt) => typeof attempt.sheetRevisionId === 'string'), 'A digital attempt is missing its pinned revision.');
      const points = [job.receiveDate, initial.startedAt, initial.finishedAt, ng.startedAt, ng.finishedAt, retest.startedAt, retest.finishedAt];
      ensure(points.every((point) => point instanceof Timestamp), 'An official timestamp is missing.');
      const phases = points.slice(1).map((point, index) => durationBetween(points[index], point));
      const total = durationBetween(job.receiveDate, job.completedAt);
      ensure(total !== undefined && phases.every((phase) => phase !== undefined) &&
        Math.abs(phases.reduce<number>((sum, phase) => sum + (phase ?? 0), 0) - total) < 0.01, 'Lead Time intervals do not reconcile.');
      emit({ order, step, outcome: 'PASS', detail: ['GLT waiting', 'GLT process', 'Testing waiting', 'Testing process', 'Retest waiting', 'Retest process']
        .map((name, i) => `${name} ${phases[i]?.toFixed(1)} ms`).concat(`Total ${total.toFixed(1)} ms`).join(' · ') });
      await check('Reject history edit and delete', async () => {
        const attempt = doc(admin, 'testingAttempts', retest.id);
        const denied = (error: unknown) => (error as { code?: string }).code === 'permission-denied';
        await rejected(updateDoc(attempt, { notes: 'UAT immutability probe' }), denied);
        await rejected(deleteDoc(attempt), denied);
      });
    } catch (error) {
      emit({ order, step, outcome: 'FAIL', detail: error instanceof Error ? error.message : String(error) });
    }
  }
}

export function validateUatProfile(raw: DocumentData | undefined, actor: Actor, requiredStations: string[]) {
  ensure(raw, 'No staff profile exists for this Firebase Auth UID.');
  ensure(raw.active === true, 'The staff profile is inactive.');
  ensure(raw.uatOnly === true, 'Use a dedicated account with uatOnly set to true.');
  const role = actor === 'supervisor' ? 'supervisor' : 'operator';
  ensure(raw.role === role, `The staff role must be ${role}.`);
  const profile = readStaffProfile(raw);
  ensure(profile, 'Check displayName and the stationCodes string array.');
  ensure(raw.uatExpiresAt instanceof Timestamp, 'Set uatExpiresAt to a Firestore timestamp.');
  const missing = requiredStations.filter((code) => !profile.stationCodes.includes(code));
  ensure(!missing.length, `Missing workstation access: ${missing.join(', ')}.`);
  return raw.uatExpiresAt as Timestamp;
}

export async function verifyUatProfile(testDb: Firestore, uid: string, actor: Actor, requiredStations: string[], probeStation: string) {
  const raw = (await getDocFromServer(doc(testDb, 'staff', uid))).data();
  const expiry = validateUatProfile(raw, actor, requiredStations);
  // The workstation read requires activeStaff, including expiration against request.time.
  try {
    const station = await getDocFromServer(doc(testDb, 'workstations', `ws-${probeStation.toLowerCase()}`));
    ensure(station.exists() && station.data().status !== 'Maintenance', 'A planned workstation is missing or in maintenance. Reload master data.');
  } catch (error) {
    if ((error as { code?: string }).code === 'permission-denied') {
      throw new Error('Firestore denied the staff access check. Check the UAT expiration and active profile in Firebase Console.');
    }
    throw error;
  }
  return expiry;
}

async function requireStagingAdmin(auth: Auth, db: Firestore, expectedUid?: string) {
  const uid = auth.currentUser?.uid;
  ensure(stagingPage() && auth.app.options.projectId === 'dynodyn-staging' && uid, 'UAT is available only on authorized staging.');
  ensure(!expectedUid || uid === expectedUid, 'The administrator session changed. Sign in again.');
  const raw = (await getDocFromServer(doc(db, 'staff', uid))).data();
  ensure(readStaffProfile(raw)?.role === 'admin' && raw?.uatOnly !== true, 'An active administrator is required.');
  ensure((await getDocFromServer(doc(db, 'systemConfig', 'uat'))).data()?.enabled === true, 'The staging Firestore UAT switch is disabled. Ask the project administrator to check systemConfig/uat.');
  return uid;
}

function signInFailure(error: unknown) {
  switch ((error as { code?: string }).code) {
    case 'auth/invalid-email': return 'Enter a valid email address.';
    case 'auth/user-disabled': return 'This Firebase Authentication account is disabled.';
    case 'auth/too-many-requests': return 'Firebase temporarily blocked sign-in attempts. Try again later.';
    case 'auth/network-request-failed': return 'Firebase Authentication could not be reached.';
    default: return 'Sign-in failed. Check the email and temporary password in the staging project.';
  }
}

export type AccountResult = { actor: Actor; outcome: 'PASS' | 'FAIL'; detail: string };

async function withVerifiedAccounts(
  credentials: Partial<Credentials>,
  emit: (row: AccountResult) => void,
  action?: (db: Firestore, sessions: Record<Actor, Session>, stations: Workstation[]) => Promise<void>,
) {
  const { auth, db } = getFirebase();
  const adminUid = await requireStagingAdmin(auth, db);
  const stations = (await getDocsFromServer(collection(db, 'workstations'))).docs.map((snapshot) => snapshot.data() as Workstation);
  const plan = stationPlan(stations);
  const apps: { app: ReturnType<typeof initializeApp>; db?: Firestore }[] = [];
  const sessions = {} as Record<Actor, Session>;
  try {
    for (const actor of actors) {
      const credential = credentials[actor];
      if (!credential) continue;
      try {
        const app = initializeApp(auth.app.options, `uat-${actor}-${crypto.randomUUID()}`);
        const tracked: typeof apps[number] = { app };
        apps.push(tracked);
        const testAuth = initializeAuth(app, { persistence: inMemoryPersistence });
        const testDb = initializeFirestore(app, firestoreTransport(import.meta.env.VITE_FIRESTORE_FORCE_LONG_POLLING));
        tracked.db = testDb;
        const { user } = await signInWithEmailAndPassword(testAuth, credential.email.trim(), credential.password)
          .catch((error) => { throw new Error(signInFailure(error)); });
        ensure(user.uid !== adminUid, 'Use a dedicated UAT account. The administrator account cannot run this role.');
        ensure(!Object.values(sessions).some((session) => session.uid === user.uid), 'This account is already assigned to another UAT role.');
        const expiry = await verifyUatProfile(testDb, user.uid, actor, plan[actor], plan[actor][0] ?? plan.glt[0]);
        sessions[actor] = { flow: createWorkflow(testDb, user.uid), db: testDb, uid: user.uid };
        emit({ actor, outcome: 'PASS', detail: `Server access verified. Expires ${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Makassar' }).format(expiry.toDate())} WITA.` });
      } catch (error) {
        emit({ actor, outcome: 'FAIL', detail: error instanceof Error ? error.message : 'Account verification failed.' });
      }
    }
    if (action && actors.every((actor) => sessions[actor])) {
      await requireStagingAdmin(auth, db, adminUid);
      await action(db, sessions, stations);
    }
  } finally {
    await Promise.allSettled(apps.map(async ({ app, db: testDb }) => {
      try { if (testDb) await terminate(testDb); } finally { await deleteApp(app); }
    }));
  }
}

export function verifyStagingUatAccount(actor: Actor, credential: Credentials[Actor], emit: (row: AccountResult) => void) {
  return withVerifiedAccounts({ [actor]: credential }, emit);
}

export function runStagingUat(credentials: Credentials, templates: ChecksheetTemplate[], reportAccount: (row: AccountResult) => void, emit: (row: Result) => void) {
  return withVerifiedAccounts(credentials, reportAccount, (db, sessions, stations) => runScenarios(db, sessions, stations, templates, emit, true));
}
