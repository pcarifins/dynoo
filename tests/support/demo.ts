import { Timestamp } from 'firebase/firestore';
import { INITIAL_WORKSTATIONS } from '../../src/data/initialTemplates';
import { evaluateSheet, type Field, type Process, type Sheet } from '../../src/services/checksheets';
import type { CertificateEvidence } from '../../src/services/certificate';
import type { JobOrder, RetestAuthorization, TestingAttempt, TestMeasurementRecord } from '../../src/types';

export const demoRoles = ['Admin', 'Supervisor', 'GLT Operator', 'Dyno Operator', 'Bench Operator', 'QA Master'] as const;
export type DemoRole = typeof demoRoles[number];
export const demoProducts = [
  { id: 'demo-engine', group: 'Engine', component: 'Engine Assembly', model: 'HD785-7', station: 'D1', gate: 'GLT-E' },
  { id: 'demo-bench', group: 'Power Train', component: 'Transmission', model: 'GD705A-5', station: 'TB1', gate: 'GLT-PT' },
] as const;

export const demoStations = INITIAL_WORKSTATIONS.map(({ activeJoId, ...station }) => ({ ...station, status: 'Idle' as const }));
export const demoStorageKey = 'dynodyn:simulation:v1';
const stamp = Timestamp.fromMillis;

type Run = { process: Process; started: number; operator: DemoRole; station: string; sheet: Sheet };
type Authorization = { at: number; role: DemoRole; action: string };
type Attempt = Run & { id: string; number: number; finished: number; result: 'GOOD' | 'NG'; measurements: Record<string, TestMeasurementRecord>; authorization?: Authorization; previousId?: string; previousFinished?: number };
export type DemoOrder = {
  id: string; productId: string; serial: string; received: number; stage: JobOrder['status'];
  assigned?: string; running?: Run; authorization?: Authorization; attempts: Attempt[];
};
export type DemoState = { version: 1; orders: DemoOrder[]; revision: number };

export function demoProduct(id: string) {
  const product = demoProducts.find((entry) => entry.id === id);
  if (!product) throw new Error('Select a demo product.');
  return product;
}

export function demoSheet(productId: string, process: Process, revision: number): Sheet {
  const product = demoProduct(productId);
  const field = (id: string, label: string, kind: Field['kind'], extra: Partial<Field> = {}): Field =>
    ({ id, label, kind, required: true, unit: '', min: null, max: null, options: [], passing: [], ...extra });
  const templateId = `${productId}-${process}`;
  return {
    id: `${templateId}-r${revision}`, productId, process, templateId, templateRevision: revision,
    profileId: `${productId}-simulation-standard`, profileRevision: revision,
    relationshipId: templateId, relationshipRevision: revision, name: `${product.component} ${process} demonstration`,
    fields: process === 'GLT'
      ? [field('seal', 'Seal inspection', 'judgment'), field('pressure', 'Static pressure', 'number', { unit: 'kPa', min: 95, max: 110 })]
      : [field('pressure', 'Operating pressure', 'number', { unit: 'MPa', min: 18, max: 22 }),
        field('temperature', 'Oil temperature', 'number', { unit: '°C', min: 65, max: revision % 2 ? 95 : 90 }),
        field('noise', 'Noise/vibration', 'judgment'),
        field('stability', 'Load stability', 'dropdown', { options: ['Stable', 'Unstable'], passing: ['Stable'] }),
        field('note', 'Operator observation', 'text', { required: false })],
  };
}

export function demoAnswers(sheet: Sheet, pass = true) {
  return Object.fromEntries(sheet.fields.map((field) => [field.id, field.kind === 'number'
    ? field.id === 'pressure' && !pass ? field.min! - 3 : (field.min! + field.max!) / 2
    : field.kind === 'judgment' ? 'GOOD' : field.kind === 'dropdown' ? field.options[0] : 'Simulated observation']));
}

type Action = { type: 'receive'; id: string; productId: string; serial: string }
  | { type: 'assign' | 'start'; id: string }
  | { type: 'finish'; id: string; answers: Record<string, unknown> }
  | { type: 'authorize'; id: string; correction: string }
  | { type: 'revise' };

export function canRunDemo(order: DemoOrder, role: DemoRole) {
  const product = demoProduct(order.productId);
  return order.stage === 'In GLT' ? role === 'GLT Operator' :
    order.stage === 'In Performance' && order.assigned === product.station &&
    role === (product.group === 'Engine' ? 'Dyno Operator' : 'Bench Operator');
}

export function updateDemo(state: DemoState, role: DemoRole, action: Action, now = Date.now()): DemoState {
  const dispatch = role === 'Admin' || role === 'Supervisor';
  if (action.type === 'revise') {
    if (role !== 'QA Master' && role !== 'Admin') throw new Error('Switch to QA Master or Demo Admin.');
    return { ...state, revision: state.revision + 1 };
  }
  if (action.type === 'receive') {
    if (role === 'QA Master') throw new Error('Switch to a receiving role.');
    demoProduct(action.productId);
    const id = action.id.trim().toUpperCase();
    if (!/^DEMO-[A-Z0-9_-]{1,50}$/.test(id) || !action.serial.trim()) throw new Error('Enter a DEMO- job number and a simulated serial number.');
    if (state.orders.some((order) => order.id === id)) throw new Error('That demo JO already exists.');
    return { ...state, orders: [{ id, productId: action.productId, serial: action.serial.trim(), received: now, stage: 'In GLT', attempts: [] }, ...state.orders] };
  }
  const order = state.orders.find((entry) => entry.id === action.id);
  if (!order) throw new Error('Demo order is unavailable.');
  const product = demoProduct(order.productId);
  const last = order.attempts.at(-1);
  const at = Math.max(now, order.received, last?.finished ?? 0, order.running?.started ?? 0, order.authorization?.at ?? 0);
  let updated: DemoOrder;
  switch (action.type) {
    case 'assign':
      if (!dispatch || order.stage !== 'In Performance' || order.running || order.assigned) throw new Error('Only an unassigned Performance order can be allocated.');
      updated = { ...order, assigned: product.station };
      break;
    case 'start': {
      if (!canRunDemo(order, role) || order.running) throw new Error('Use the assigned operator role on a waiting order.');
      const process = order.stage === 'In GLT' ? 'GLT' : 'Performance';
      updated = { ...order, running: { process, started: at, operator: role,
        station: process === 'GLT' ? product.gate : product.station, sheet: demoSheet(product.id, process, state.revision) } };
      break;
    }
    case 'finish': {
      const run = order.running;
      if (!run || run.operator !== role || !canRunDemo(order, role)) throw new Error('The starting operator role must finish this attempt.');
      const evaluated = evaluateSheet(run.sheet, action.answers);
      const number = order.attempts.filter((attempt) => attempt.process === run.process).length + 1;
      const attempt = { ...run, id: `${order.id}-${run.process}-${number}`, number,
        finished: at, measurements: evaluated.measurements, result: evaluated.result,
        ...(order.authorization && last ? { authorization: order.authorization, previousId: last.id, previousFinished: last.finished } : {}) };
      updated = { ...order, attempts: [...order.attempts, attempt], running: undefined, authorization: undefined,
        stage: evaluated.result === 'NG' ? 'Retest Review' : run.process === 'GLT' ? 'In Performance' : 'Done' };
      break;
    }
    case 'authorize':
      if (!dispatch || order.stage !== 'Retest Review' || !last || !action.correction.trim()) throw new Error('A supervisor or admin must record corrective action on an NG order.');
      updated = { ...order, stage: last.process === 'GLT' ? 'In GLT' : 'In Performance',
        authorization: { at, role, action: action.correction.trim() } };
      break;
  }
  return { ...state, orders: state.orders.map((entry) => entry === order ? updated : entry) };
}

export function seedDemo(now = Date.now()): DemoState {
  let state: DemoState = { version: 1, orders: [], revision: 1 };
  const receive = (id: string, productId: string, minutes: number) => {
    state = updateDemo(state, 'Admin', { type: 'receive', id, productId, serial: id + '-SYNTH' }, now - minutes * 60000);
  };
  const id = 'DEMO-2410001';
  receive(id, 'demo-engine', 110);
  for (const [process, role, start, finish] of [['GLT', 'GLT Operator', 105, 95], ['Performance', 'Dyno Operator', 80, 48]] as const) {
    if (process === 'Performance') state = updateDemo(state, 'Supervisor', { type: 'assign', id }, now - 90 * 60000);
    state = updateDemo(state, role, { type: 'start', id }, now - start * 60000);
    state = updateDemo(state, role, { type: 'finish', id, answers: demoAnswers(state.orders[0].running!.sheet) }, now - finish * 60000);
  }
  receive('DEMO-2410002', 'demo-bench', 26);
  receive('DEMO-2410003', 'demo-engine', 12);
  return state;
}

export function restoreDemo(storage: Pick<Storage, 'getItem'>) {
  try {
    const raw = storage.getItem(demoStorageKey);
    if (raw) {
      const data = JSON.parse(raw) as DemoState;
      if (data.version === 1 && Number.isSafeInteger(data.revision) && data.revision > 0 && Array.isArray(data.orders) &&
          data.orders.every((order) => demoProducts.some((product) => product.id === order.productId) &&
            order.id.startsWith('DEMO-') && Number.isFinite(order.received) && Array.isArray(order.attempts))) return data;
    }
  } catch { /* Local storage can be unavailable. The simulation still runs in memory. */ }
  return seedDemo();
}

function retest(attempt: Attempt): RetestAuthorization | null {
  return attempt.authorization && attempt.previousId && attempt.previousFinished !== undefined ? {
    authorizedAt: stamp(attempt.authorization.at), authorizedByUid: 'demo-' + attempt.authorization.role,
    authorizedBy: 'Demo ' + attempt.authorization.role, correctiveAction: attempt.authorization.action,
    previousAttemptId: attempt.previousId, previousFinishedAt: stamp(attempt.previousFinished),
  } : null;
}

export function demoJob(order: DemoOrder): JobOrder {
  const p = demoProduct(order.productId);
  const glt = order.attempts.filter((a) => a.process === 'GLT');
  const perf = order.attempts.filter((a) => a.process === 'Performance');
  const toTimestamp = (time?: number) => time === undefined ? undefined : stamp(time);
  return {
    id: order.id, joNumber: order.id, model: p.model, componentName: p.component, group: p.group, productId: p.id,
    serialNumber: order.serial, customer: 'Demo customer', assembler: '', status: order.stage,
    assignedStationCode: order.assigned ?? null, assignedStation: demoStations.find((station) => station.code === order.assigned)?.name ?? null,
    priority: 'Normal', queueOrder: 99, receiveDate: new Date(order.received).toISOString(), assemblyDate: '',
    createdAt: stamp(order.received), updatedAt: stamp(order.attempts.at(-1)?.finished ?? order.received),
    receivedAt: stamp(order.received), gltGoodAt: toTimestamp(glt.find((a) => a.result === 'GOOD')?.finished),
    finalGoodAt: order.stage === 'Done' ? toTimestamp(perf.at(-1)?.finished) : undefined,
    gltStatus: glt.at(-1)?.result ?? 'Pending', performanceStatus: perf.at(-1)?.result ?? 'Waiting',
    firstGltStartedAt: toTimestamp(glt[0]?.started ?? (order.running?.process === 'GLT' ? order.running.started : undefined)),
    firstPerformanceStartedAt: toTimestamp(perf[0]?.started),
    activeTest: order.running ? { testType: order.running.process, startedAt: stamp(order.running.started),
      stationCode: order.running.station, operatorUid: 'demo-' + order.running.operator } : null,
  };
}

export function demoHistory(order: DemoOrder): TestingAttempt[] {
  return order.attempts.map((attempt) => ({
    id: attempt.id, joId: order.id, joNumber: order.id, testType: attempt.process, attemptNumber: attempt.number,
    stationCode: attempt.station, stationName: demoStations.find((station) => station.code === attempt.station)?.name ?? attempt.station,
    operator: 'Demo ' + attempt.operator, operatorUid: 'demo-' + attempt.operator.toLowerCase().replaceAll(' ', '-'),
    templateId: attempt.sheet.templateId, templateVersion: String(attempt.sheet.templateRevision), sheetRevisionId: attempt.sheet.id,
    startedAt: stamp(attempt.started), finishedAt: stamp(attempt.finished), createdAt: stamp(attempt.finished),
    overallResult: attempt.result, measurements: attempt.measurements, retest: retest(attempt), notes: 'Simulated data',
  }));
}

export function demoCertificate(order: DemoOrder): CertificateEvidence {
  const history = demoHistory(order);
  const final = history.pop();
  const job = demoJob(order);
  if (order.stage !== 'Done' || final?.testType !== 'Performance' || final.overallResult !== 'GOOD' || !final.startedAt || !final.finishedAt) {
    throw new Error('Finish a simulated Performance GOOD attempt before downloading a demo PDF.');
  }
  return { joNumber: job.id, component: job.componentName, model: job.model, serial: job.serialNumber, customer: job.customer,
    receivedAt: stamp(order.received), finishedAt: final.finishedAt, final: { ...final, startedAt: final.startedAt, finishedAt: final.finishedAt },
    sheet: order.attempts.at(-1)!.sheet, history, leadTimeMs: final.finishedAt.toMillis() - order.received,
    mode: final.attemptNumber === 1 ? 'First-pass GOOD' : 'GOOD after retest' };
}
