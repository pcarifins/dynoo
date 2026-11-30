import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  runTransaction,
  where,
  Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, ensureAuth } from './firebase';
import { JobOrder, Workstation, ChecksheetTemplate, TestingAttempt, MriRecord, TestMeasurementRecord } from '../types';
import { INITIAL_CHECKSHETS, INITIAL_WORKSTATIONS, INITIAL_JOB_ORDERS } from '../data/initialTemplates';

const COLL_JOB_ORDERS = 'jobOrders';
const COLL_WORKSTATIONS = 'workstations';
const COLL_TEMPLATES = 'checksheetTemplates';
const COLL_ATTEMPTS = 'testingAttempts';
const COLL_MRI = 'mriRecords';

// Helper to format timestamps for display (Matches '18 Oct 2026, 19:06')
export function formatFirestoreTimestamp(ts: any): string {
  if (!ts) return '-';
  let d: Date | null = null;
  if (ts instanceof Timestamp) {
    d = ts.toDate();
  } else if (typeof ts === 'string' || typeof ts === 'number') {
    const parsed = new Date(ts);
    if (!isNaN(parsed.getTime())) d = parsed;
  }
  if (!d) return String(ts);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = d.getDate();
  const month = months[d.getMonth()];
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes}`;
}

// Calculate elapsed aging time in hours / days matching Screenshot 32 and Screenshot 29
export function calculateAging(dateStrOrTs: any): { text: string; hours: number; isOverdue: boolean } {
  if (!dateStrOrTs) return { text: '0m', hours: 0, isOverdue: false };
  let date: Date;
  if (dateStrOrTs instanceof Timestamp) {
    date = dateStrOrTs.toDate();
  } else {
    date = new Date(dateStrOrTs);
  }
  if (isNaN(date.getTime())) return { text: '0m', hours: 0, isOverdue: false };
  
  // Reference epoch matching prototype screenshot timestamp (25 Oct 2026 11:06)
  const refTime = new Date('2026-10-25T11:06:00.000Z').getTime();
  const nowMs = Math.max(Date.now(), refTime);
  const diffMs = Math.max(0, nowMs - date.getTime());
  const diffHours = diffMs / (1000 * 60 * 60);

  if (diffHours < 1) {
    const mins = Math.floor(diffMs / (1000 * 60));
    return { text: `${mins}m`, hours: diffHours, isOverdue: false };
  } else if (diffHours < 24) {
    const hours = Math.floor(diffHours);
    const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    return { text: `${hours}h ${mins}m`, hours: diffHours, isOverdue: diffHours > 4 };
  } else {
    const days = Math.floor(diffHours / 24);
    return { text: `${days} days`, hours: diffHours, isOverdue: true };
  }
}

// --- SUBSCRIPTIONS ---

export function subscribeJobOrders(callback: (jobs: JobOrder[]) => void) {
  const q = query(collection(db, COLL_JOB_ORDERS));
  return onSnapshot(
    q,
    (snapshot) => {
      const jobs: JobOrder[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        jobs.push({
          ...(data as any),
          id: docSnap.id,
        });
      });
      // Sort in-memory to handle mixed timestamp formats safely
      jobs.sort((a, b) => {
        const timeA = a.receiveDate ? new Date(a.receiveDate).getTime() : 0;
        const timeB = b.receiveDate ? new Date(b.receiveDate).getTime() : 0;
        return timeB - timeA;
      });
      callback(jobs);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, COLL_JOB_ORDERS);
    }
  );
}

export function subscribeWorkstations(callback: (stations: Workstation[]) => void) {
  const q = query(collection(db, COLL_WORKSTATIONS));
  return onSnapshot(
    q,
    (snapshot) => {
      const stations: Workstation[] = [];
      snapshot.forEach((docSnap) => {
        stations.push({
          ...(docSnap.data() as Workstation),
          id: docSnap.id,
        });
      });
      callback(stations);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, COLL_WORKSTATIONS);
    }
  );
}

export function subscribeChecksheets(callback: (templates: ChecksheetTemplate[]) => void) {
  const q = query(collection(db, COLL_TEMPLATES));
  return onSnapshot(
    q,
    (snapshot) => {
      const templates: ChecksheetTemplate[] = [];
      snapshot.forEach((docSnap) => {
        templates.push({
          ...(docSnap.data() as ChecksheetTemplate),
          id: docSnap.id,
        });
      });
      callback(templates);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, COLL_TEMPLATES);
    }
  );
}

export function subscribeTestingAttempts(callback: (attempts: TestingAttempt[]) => void) {
  const q = query(collection(db, COLL_ATTEMPTS));
  return onSnapshot(
    q,
    (snapshot) => {
      const attempts: TestingAttempt[] = [];
      snapshot.forEach((docSnap) => {
        attempts.push({
          ...(docSnap.data() as TestingAttempt),
          id: docSnap.id,
        });
      });
      callback(attempts);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, COLL_ATTEMPTS);
    }
  );
}

export function subscribeMriRecords(callback: (records: MriRecord[]) => void) {
  const q = query(collection(db, COLL_MRI));
  return onSnapshot(
    q,
    (snapshot) => {
      const records: MriRecord[] = [];
      snapshot.forEach((docSnap) => {
        records.push({
          ...(docSnap.data() as MriRecord),
          id: docSnap.id,
        });
      });
      records.sort((a, b) => {
        const timeA = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : 0;
        const timeB = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : 0;
        return timeB - timeA;
      });
      callback(records);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, COLL_MRI);
    }
  );
}

// --- DATABASE OPERATIONS ---

export async function createJobOrder(data: {
  joNumber: string;
  group: 'Engine' | 'Power Train';
  componentName: string;
  model: string;
  serialNumber?: string;
  customer?: string;
  assembler?: string;
  priority: 'Normal' | 'Urgent';
  notes?: string;
}): Promise<string> {
  await ensureAuth();
  const normalizedJoNumber = data.joNumber.trim();

  // Validate duplicate JO number by document ID lookup (fast & non-blocking)
  try {
    const docRef = doc(db, COLL_JOB_ORDERS, normalizedJoNumber);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      throw new Error(`Job Order number "${normalizedJoNumber}" already exists in the system.`);
    }
  } catch (err: any) {
    if (err.message && err.message.includes('already exists')) {
      throw err;
    }
  }

  const id = normalizedJoNumber;
  const now = new Date().toISOString();

  const newJo: Record<string, any> = {
    id,
    joNumber: normalizedJoNumber,
    group: data.group,
    componentName: data.componentName,
    model: data.model,
    serialNumber: (data.serialNumber && data.serialNumber.trim()) || `SN-${data.model}-${Math.floor(1000 + Math.random() * 9000)}`,
    customer: (data.customer && data.customer.trim()) || 'PT Komatsu Reman Asia',
    assembler: (data.assembler && data.assembler.trim()) || 'Floor Operator',
    status: 'In GLT',
    gltStatus: 'Pending',
    performanceStatus: 'Waiting',
    assignedStation: null,
    assignedStationCode: null,
    queueOrder: 99,
    priority: data.priority,
    receiveDate: now,
    assemblyDate: now,
    notes: data.notes || '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, COLL_JOB_ORDERS, id), newJo);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLL_JOB_ORDERS}/${id}`);
    throw error;
  }
}

export async function submitGltInspection(params: {
  joId: string;
  joNumber: string;
  operator: string;
  overallResult: 'GOOD' | 'NG';
  checks: Record<string, boolean>;
  notes: string;
  photoUrl?: string;
}): Promise<void> {
  await ensureAuth();
  const attemptId = `ATT-GLT-${params.joNumber}-${Date.now()}`;
  const now = new Date().toISOString();

  const measurements: Record<string, TestMeasurementRecord> = {};
  for (const [key, passed] of Object.entries(params.checks)) {
    measurements[key] = {
      value: passed ? 'Good' : 'Not Good',
      result: passed ? 'GOOD' : 'NG',
    };
  }

  const attemptRecord: TestingAttempt = {
    id: attemptId,
    joId: params.joId,
    joNumber: params.joNumber,
    testType: 'GLT',
    attemptNumber: 1,
    stationCode: 'GLT',
    stationName: 'GLT Inspection Gate',
    operator: params.operator,
    measurements,
    overallResult: params.overallResult,
    notes: params.notes,
    evidencePhotoUrl: params.photoUrl || null,
    createdAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (transaction) => {
      const joRef = doc(db, COLL_JOB_ORDERS, params.joId);
      const joDoc = await transaction.get(joRef);
      if (!joDoc.exists()) throw new Error('Job Order not found');

      const attemptRef = doc(db, COLL_ATTEMPTS, attemptId);
      transaction.set(attemptRef, attemptRecord);

      if (params.overallResult === 'GOOD') {
        transaction.update(joRef, {
          gltStatus: 'GOOD',
          status: 'In Performance',
          gltFinishDate: now,
          gltInspector: params.operator,
          updatedAt: serverTimestamp(),
        });
      } else {
        // NG enters MRI-A
        const mriId = `MRI-A-${params.joNumber}-${Date.now().toString().slice(-4)}`;
        const mriRecord: MriRecord = {
          id: mriId,
          joId: params.joId,
          joNumber: params.joNumber,
          componentName: joDoc.data().componentName,
          model: joDoc.data().model,
          mriType: 'MRI-A',
          failedParameters: Object.keys(params.checks).filter((k) => !params.checks[k]),
          findings: params.notes || 'Leakage anomaly detected during GLT Gate test.',
          pic: params.operator,
          status: 'Open',
          createdAt: serverTimestamp(),
        };

        const mriRef = doc(db, COLL_MRI, mriId);
        transaction.set(mriRef, mriRecord);

        transaction.update(joRef, {
          gltStatus: 'NG',
          status: 'MRI Review',
          gltInspector: params.operator,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLL_JOB_ORDERS}/${params.joId}`);
    throw error;
  }
}

export async function allocateWorkstation(params: {
  joId: string;
  stationCode: string;
  stationName: string;
  queueOrder: number;
}): Promise<void> {
  await ensureAuth();
  const joRef = doc(db, COLL_JOB_ORDERS, params.joId);

  try {
    await updateDoc(joRef, {
      assignedStation: params.stationName,
      assignedStationCode: params.stationCode,
      queueOrder: params.queueOrder,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLL_JOB_ORDERS}/${params.joId}`);
    throw error;
  }
}

export async function submitPerformanceTest(params: {
  joId: string;
  joNumber: string;
  stationCode: string;
  stationName: string;
  operator: string;
  measurements: Record<string, TestMeasurementRecord>;
  overallResult: 'GOOD' | 'NG';
  notes: string;
  attemptNumber: number;
}): Promise<void> {
  await ensureAuth();
  const attemptId = `ATT-PERF-${params.joNumber}-${Date.now()}`;
  const now = new Date().toISOString();

  const attemptRecord: TestingAttempt = {
    id: attemptId,
    joId: params.joId,
    joNumber: params.joNumber,
    testType: 'Performance',
    attemptNumber: params.attemptNumber,
    stationCode: params.stationCode,
    stationName: params.stationName,
    operator: params.operator,
    measurements: params.measurements,
    overallResult: params.overallResult,
    notes: params.notes,
    createdAt: serverTimestamp(),
  };

  try {
    await runTransaction(db, async (transaction) => {
      const joRef = doc(db, COLL_JOB_ORDERS, params.joId);
      const joDoc = await transaction.get(joRef);
      if (!joDoc.exists()) throw new Error('Job Order not found');

      const attemptRef = doc(db, COLL_ATTEMPTS, attemptId);
      transaction.set(attemptRef, attemptRecord);

      if (params.overallResult === 'GOOD') {
        transaction.update(joRef, {
          performanceStatus: 'GOOD',
          status: 'Done',
          perfFinishDate: now,
          completedAt: now,
          perfTester: params.operator,
          updatedAt: serverTimestamp(),
        });
      } else {
        // NG enters MRI-B
        const failedParams: string[] = [];
        for (const [key, meas] of Object.entries(params.measurements)) {
          if (meas.result === 'NG') failedParams.push(key);
        }

        const mriId = `MRI-B-${params.joNumber}-${Date.now().toString().slice(-4)}`;
        const mriRecord: MriRecord = {
          id: mriId,
          joId: params.joId,
          joNumber: params.joNumber,
          componentName: joDoc.data().componentName,
          model: joDoc.data().model,
          mriType: 'MRI-B',
          failedParameters: failedParams.length > 0 ? failedParams : ['Performance Specification Out of Tolerance'],
          findings: params.notes || 'Parameter measured outside acceptable engineering specifications.',
          pic: params.operator,
          status: 'Open',
          createdAt: serverTimestamp(),
        };

        const mriRef = doc(db, COLL_MRI, mriId);
        transaction.set(mriRef, mriRecord);

        transaction.update(joRef, {
          performanceStatus: 'NG',
          status: 'MRI Review',
          perfTester: params.operator,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLL_JOB_ORDERS}/${params.joId}`);
    throw error;
  }
}

export async function resolveMriRecord(params: {
  mriId: string;
  joId: string;
  correctiveAction: string;
  supervisor: string;
  retestGate: 'GLT' | 'Performance';
}): Promise<void> {
  await ensureAuth();
  try {
    await runTransaction(db, async (transaction) => {
      const mriRef = doc(db, COLL_MRI, params.mriId);
      const joRef = doc(db, COLL_JOB_ORDERS, params.joId);

      transaction.update(mriRef, {
        status: 'Resolved',
        correctiveAction: params.correctiveAction,
        approvedBy: params.supervisor,
        resolvedAt: serverTimestamp(),
      });

      // Unlock JO for retesting at the designated gate
      if (params.retestGate === 'GLT') {
        transaction.update(joRef, {
          status: 'In GLT',
          gltStatus: 'Pending',
          updatedAt: serverTimestamp(),
        });
      } else {
        transaction.update(joRef, {
          status: 'In Performance',
          performanceStatus: 'Waiting',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `${COLL_MRI}/${params.mriId}`);
    throw error;
  }
}

export async function updatePriority(joId: string, priority: 'Normal' | 'Urgent'): Promise<void> {
  await ensureAuth();
  const joRef = doc(db, COLL_JOB_ORDERS, joId);
  try {
    await updateDoc(joRef, {
      priority,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${COLL_JOB_ORDERS}/${joId}`);
    throw error;
  }
}

// Seed all 15 Komatsu checksheet categories and baseline workstations if database is empty
export async function seedInitialDatabaseIfEmpty(): Promise<void> {
  await ensureAuth();
  try {
    const tmplSnap = await getDocs(collection(db, COLL_TEMPLATES));
    if (tmplSnap.empty) {
      console.log('Seeding 15 Komatsu checksheet templates to Firestore...');
      for (const t of INITIAL_CHECKSHETS) {
        await setDoc(doc(db, COLL_TEMPLATES, t.id), {
          ...t,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const wsSnap = await getDocs(collection(db, COLL_WORKSTATIONS));
    if (wsSnap.empty) {
      console.log('Seeding 11 workstations to Firestore...');
      for (const ws of INITIAL_WORKSTATIONS) {
        await setDoc(doc(db, COLL_WORKSTATIONS, ws.id), ws);
      }
    }

    const joSnap = await getDocs(collection(db, COLL_JOB_ORDERS));
    if (joSnap.empty || joSnap.docs.length < 20) {
      console.log('Seeding baseline Job Orders to Firestore...');
      for (const jo of INITIAL_JOB_ORDERS) {
        await setDoc(doc(db, COLL_JOB_ORDERS, jo.id), {
          ...jo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }
    }

    const mriSnap = await getDocs(collection(db, COLL_MRI));
    if (mriSnap.empty) {
      const initMri: MriRecord = {
        id: 'MRI-A-2410007280-01',
        joId: '2410007280',
        joNumber: '2410007280',
        componentName: 'Engine Assy',
        model: 'PC1250-8',
        mriType: 'MRI-A',
        failedParameters: ['fuel', 'combustion'],
        findings: 'Fuel line leak test failed during GLT inspection. Minor diesel seep on high-pressure joint.',
        pic: 'Agus',
        status: 'Open',
        createdAt: Timestamp.fromDate(new Date('2026-10-23T10:15:00.000Z')),
      };
      await setDoc(doc(db, COLL_MRI, initMri.id), initMri);
    }
  } catch (err) {
    console.error('Error verifying or seeding initial data:', err);
  }
}
