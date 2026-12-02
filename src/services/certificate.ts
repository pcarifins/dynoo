import {
  collection, runTransaction, doc, documentId, getDocFromServer, getDocsFromServer, limit, orderBy, query, startAfter, Timestamp, where,
  type DocumentData, type Firestore, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { evaluateSheet, type Sheet } from './checksheets';
import { readStaffProfile } from './workflow';
import type { TestingAttempt, TestMeasurementRecord } from '../types';

export class CertificateUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CertificateUnavailable';
  }
}

type ApprovedSheet = Sheet & { approvedAt?: Timestamp; approvedBy?: string };
type SavedAttempt = TestingAttempt & { failedParameters?: string[] };

export type CertificateEvidence = {
  joNumber: string;
  component: string;
  model: string;
  serial: string;
  customer?: string;
  receivedAt: Timestamp;
  finishedAt: Timestamp;
  final: SavedAttempt & { startedAt: Timestamp; finishedAt: Timestamp };
  sheet: ApprovedSheet;
  history: SavedAttempt[];
  leadTimeMs: number;
  mode: 'First-pass GOOD' | 'GOOD after retest';
};

function requireEvidence(value: unknown, detail: string): asserts value {
  if (!value) throw new CertificateUnavailable(detail);
}

const recorded = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const timestamp = (value: unknown): value is Timestamp => value instanceof Timestamp;
const compare = (a: Timestamp, b: Timestamp) => a.seconds - b.seconds || a.nanoseconds - b.nanoseconds;
const sameTime = (a: unknown, b: Timestamp) => timestamp(a) && a.isEqual(b);

function verifyMeasurements(sheet: Sheet, saved?: Record<string, TestMeasurementRecord>) {
  requireEvidence(Array.isArray(sheet.fields) && sheet.fields.length &&
    new Set(sheet.fields.map((field) => field.id)).size === sheet.fields.length &&
    sheet.fields.every((field) => recorded(field.id) && recorded(field.label) &&
      ['number', 'judgment', 'dropdown', 'text'].includes(field.kind)), 'The approved snapshot has invalid measurement definitions.');
  requireEvidence(saved && Object.keys(saved).length > 0, 'The final attempt has no recorded measurements.');
  let assessed: ReturnType<typeof evaluateSheet>;
  try {
    assessed = evaluateSheet(sheet, Object.fromEntries(Object.entries(saved).map(([id, item]) => [id, item?.value])));
  } catch {
    throw new CertificateUnavailable('A required measurement is missing or invalid for the pinned approved revision.');
  }
  requireEvidence(Object.keys(assessed.measurements).length === Object.keys(saved).length &&
    Object.entries(assessed.measurements).every(([id, recalculated]) => {
      const measure = saved[id];
      return measure && measure.value === recalculated.value && measure.result === recalculated.result &&
        measure.unit === recalculated.unit && measure.min === recalculated.min && measure.max === recalculated.max;
    }), 'The saved measurements or their individual judgments disagree with the approved revision.');
  requireEvidence(assessed.result === 'GOOD', 'Recalculation against the pinned approved revision did not yield GOOD.');
}

export function verifyCertificate(orderId: string, order: DocumentData, final: SavedAttempt | undefined,
  sheet: ApprovedSheet | undefined, history: SavedAttempt[]): CertificateEvidence {
  requireEvidence(order.inspectionMode !== 'manual', 'Manual judgment has no digital measurement evidence.');
  requireEvidence(order.status === 'Done' && order.performanceStatus === 'GOOD' && order.gltStatus === 'GOOD' &&
    !order.activeTest && !order.retest && !order.openMriId, 'The order does not have a completed Performance GOOD workflow.');
  requireEvidence(order.id === orderId && order.joNumber === orderId && recorded(order.componentName) &&
    recorded(order.model) && recorded(order.serialNumber), 'The job order identity, component, model or serial number is incomplete.');
  requireEvidence(final && order.lastAttemptId === final.id && final.joId === orderId && final.joNumber === order.joNumber &&
    final.testType === 'Performance' && final.overallResult === 'GOOD', 'The final Performance GOOD attempt is missing or does not match this order.');
  requireEvidence(recorded(final.operatorUid) && recorded(final.operator) && final.operator === order.perfTester,
    'The final attempt operator identity is missing or does not match the completed order.');
  requireEvidence(recorded(final.stationCode) && recorded(final.stationName) && final.stationCode === order.assignedStationCode &&
    final.stationName === order.assignedStation, 'The final test station is missing or does not match the completed order.');
  const { startedAt, finishedAt } = final;
  requireEvidence(timestamp(order.receiveDate) && timestamp(startedAt) && timestamp(finishedAt) &&
    sameTime(order.completedAt, finishedAt) && sameTime(order.perfFinishDate, finishedAt) &&
    sameTime(order.lastPerformanceFinishedAt, finishedAt) && sameTime(final.createdAt, finishedAt) &&
    timestamp(order.gltFinishDate) && compare(order.receiveDate, order.gltFinishDate) <= 0 &&
    compare(order.gltFinishDate, startedAt) <= 0 && compare(startedAt, finishedAt) <= 0,
  'Confirmed receiving, GLT GOOD, Performance start and completion timestamps are missing or inconsistent.');
  requireEvidence(recorded(order.productId) && recorded(final.sheetRevisionId) && sheet &&
    sheet.id === final.sheetRevisionId && sheet.productId === order.productId && sheet.process === 'Performance' &&
    recorded(sheet.name) && recorded(sheet.templateId) && recorded(sheet.profileId) &&
    Number.isSafeInteger(sheet.templateRevision) && sheet.templateRevision > 0 &&
    Number.isSafeInteger(sheet.profileRevision) && sheet.profileRevision > 0 &&
    final.templateId === sheet.templateId && final.templateVersion === String(sheet.templateRevision) &&
    recorded(sheet.approvedBy) && timestamp(sheet.approvedAt) && compare(sheet.approvedAt, startedAt) <= 0,
  'A matching approved checksheet and engineering-standard revision was not pinned at test start.');
  requireEvidence(Array.isArray(final.failedParameters) && !final.failedParameters.length,
    'The recorded final attempt is missing its failure list or includes failed parameters.');
  verifyMeasurements(sheet, final.measurements);
  requireEvidence(Number.isSafeInteger(final.attemptNumber) && final.attemptNumber > 0 &&
    final.attemptNumber === order.performanceAttempts, 'The final attempt sequence does not match the completed order.');
  const annex = history.filter((entry) => entry.id !== final.id && entry.joId === orderId &&
    entry.joNumber === order.joNumber && ['GLT', 'Performance'].includes(entry.testType));
  const performanceHistory = annex.filter((entry) => entry.testType === 'Performance');
  requireEvidence(!performanceHistory.some((entry) => entry.attemptNumber >= final.attemptNumber),
    'The saved Performance history conflicts with the final attempt.');
  if (final.attemptNumber === 1) {
    requireEvidence(!final.retest && !performanceHistory.length, 'First-pass status conflicts with recorded retest history.');
  } else {
    const retest = final.retest;
    const previous = performanceHistory.find((entry) => entry.id === retest?.previousAttemptId);
    requireEvidence(retest && previous?.overallResult === 'NG' && previous.attemptNumber === final.attemptNumber - 1 &&
      timestamp(previous.finishedAt) && sameTime(retest.previousFinishedAt, previous.finishedAt) &&
      timestamp(retest.authorizedAt) && compare(previous.finishedAt, retest.authorizedAt) <= 0 &&
      compare(retest.authorizedAt, startedAt) <= 0 && recorded(retest.authorizedByUid) &&
      recorded(retest.authorizedBy) && recorded(retest.correctiveAction),
    'The previous NG attempt or matching supervisor retest authorization is missing or inconsistent.');
  }

  return {
    joNumber: order.joNumber, component: order.componentName, model: order.model, serial: order.serialNumber,
    ...(recorded(order.customer) ? { customer: order.customer } : {}),
    receivedAt: order.receiveDate, finishedAt, final: { ...final, startedAt, finishedAt }, sheet,
    history: annex.sort((a, b) => (timestamp(a.finishedAt) ? a.finishedAt.toMillis() : 0) -
      (timestamp(b.finishedAt) ? b.finishedAt.toMillis() : 0) || a.id.localeCompare(b.id)),
    leadTimeMs: finishedAt.toMillis() - order.receiveDate.toMillis(),
    mode: final.attemptNumber === 1 ? 'First-pass GOOD' : 'GOOD after retest',
  };
}

const canonicalId = (id: unknown): id is string => recorded(id) && !id.includes('/') && id !== '.' && id !== '..';

export async function verifyCertificateStaff(db: Firestore, uid: string) {
  const staff = (await getDocFromServer(doc(db, 'staff', uid))).data();
  if (staff?.manualOnly === true) {
    // Master reads require a currently authorized device, including server-side switch and expiry.
    await runTransaction(db, (tx) => tx.get(doc(db, 'systemConfig', 'checksheets')));
  }
  requireEvidence(readStaffProfile(staff) && staff?.uatOnly !== true, 'An active operational staff account is required.');
}

export async function loadCertificateEvidence(db: Firestore, uid: string, orderId: string) {
  await verifyCertificateStaff(db, uid);
  requireEvidence(canonicalId(orderId), 'The job order ID is invalid.');
  requireEvidence(!orderId.startsWith('UAT-'), 'UAT orders are excluded from operational certificate issuance.');
  const orderSnap = await getDocFromServer(doc(db, 'jobOrders', orderId));
  const order = orderSnap.data();
  requireEvidence(!orderSnap.metadata.hasPendingWrites && order, 'No confirmed job order was found.');
  requireEvidence(order.inspectionMode !== 'manual', 'Manual judgment has no digital measurement evidence.');
  requireEvidence(order.status === 'Done' && order.performanceStatus === 'GOOD' && !order.activeTest,
    'The order does not have a completed Performance GOOD workflow.');
  requireEvidence(canonicalId(order.lastAttemptId), 'The completed order has no linked final attempt.');
  const finalSnap = await getDocFromServer(doc(db, 'testingAttempts', order.lastAttemptId));
  const final = finalSnap.data() as SavedAttempt | undefined;
  requireEvidence(final && final.id === finalSnap.id && !finalSnap.metadata.hasPendingWrites &&
    final.joId === orderId && final.testType === 'Performance' && final.overallResult === 'GOOD',
  'The linked final Performance GOOD attempt is missing, unconfirmed or belongs to another order.');
  requireEvidence(canonicalId(final.sheetRevisionId), 'The final attempt has no pinned approved checksheet revision.');
  const sheetSnap = await getDocFromServer(doc(db, 'sheetRevisions', final.sheetRevisionId));
  requireEvidence(sheetSnap.exists() && !sheetSnap.metadata.hasPendingWrites, 'The pinned approved revision is missing or unconfirmed.');
  const attempts = collection(db, 'testingAttempts');
  const history: SavedAttempt[] = [];
  let cursor: QueryDocumentSnapshot | undefined;
  // Ordering by document ID includes legacy attempts without a createdAt field.
  do {
    const page = await getDocsFromServer(query(attempts, where('joId', '==', orderId), orderBy(documentId()),
      ...(cursor ? [startAfter(cursor)] : []), limit(50)));
    requireEvidence(!page.metadata.hasPendingWrites, 'Attempt history is still being confirmed by Firestore.');
    history.push(...page.docs.map((item) => ({ ...item.data(), id: item.id } as SavedAttempt)));
    cursor = page.size === 50 ? page.docs[page.docs.length - 1] : undefined;
  } while (cursor);
  return verifyCertificate(orderId, order, final, sheetSnap.data() as ApprovedSheet, history);
}
