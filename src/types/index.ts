import type { Timestamp } from 'firebase/firestore';

export type ComponentGroup = 'Engine' | 'Power Train';

export type JobOrderStatus = 'In GLT' | 'In Performance' | 'Done' | 'MRI Review' | 'Retest Review';

export type GateResult = 'Pending' | 'GOOD' | 'NG';

export type StaffRole = 'operator' | 'supervisor' | 'qaMaster' | 'admin' | 'monitoring';

export interface StaffProfile {
  role: StaffRole;
  active: boolean;
  displayName: string;
  stationCodes: string[];
}

export type PriorityLevel = 'Normal' | 'Urgent';

export interface RetestAuthorization {
  previousAttemptId: string;
  previousFinishedAt: Timestamp | null;
  authorizedAt: Timestamp;
  authorizedByUid: string;
  authorizedBy: string;
  correctiveAction: string;
}

export interface ActiveTest {
  sheetRevisionId?: string;
  testType: 'GLT' | 'Performance';
  startedAt: Timestamp | null;
  operatorUid: string;
  stationCode: string;
}

export interface AllocationOverride {stationCode:string;reason:string;approvedByUid:string;approvedBy:string;approvedAt:Timestamp;}
export interface InspectionApproval {attemptId:string;joId:string;approvedByUid:string;approvedBy:string;approvedAt:Timestamp;}

export interface JobOrder {
  allocationOverride?: AllocationOverride | null;
  inspectionMode?: 'manual';
  productId?: string;
  receivedAt?: Timestamp;
  gltGoodAt?: Timestamp;
  finalGoodAt?: Timestamp;
  firstGltStartedAt?: Timestamp | null;
  firstPerformanceStartedAt?: Timestamp | null;
  activeTest?: ActiveTest | null;
  retest?: RetestAuthorization | null;
  pendingTiming?: boolean;
  id: string; // e.g. "2410007251"
  joNumber: string;
  group: ComponentGroup;
  componentName: string;
  model: string;
  serialNumber: string;
  customer: string;
  assembler: string;
  status: JobOrderStatus;
  gltStatus: GateResult | 'Not Applicable';
  route?: 'Direct Cylinder' | 'Performance Only';
  inspectionPurpose?: 'Independent Retest';
  retestReceivingStation?: string;
  previousReference?: string;
  independentRetestApproval?: {approvedByUid:string;approvedBy:string;approvedAt:Timestamp;stationCode:string};
  compatibilityRequired?: true;
  componentModel?: string;
  performanceStatus: GateResult | 'Waiting' | 'Ongoing';
  assignedStation: string | null; // e.g. "Dyno 1", "Bench 1"
  assignedStationCode: string | null; // e.g. "D1", "TB1"
  queueOrder: number;
  priority: PriorityLevel;
  receiveDate: string; // Display-normalized ISO timestamp
  assemblyDate: string;
  gltFinishDate?: string | null;
  perfFinishDate?: string | null;
  completedAt?: string | null;
  gltInspector?: string | null;
  perfTester?: string | null;
  notes?: string;
  createdAt: any;
  updatedAt: any;
  workflowVersion?: number;
  gltAttempts?: number;
  performanceAttempts?: number;
  openMriId?: string | null;
}

export interface ChecksheetItem {
  id: string;
  label: string;
  unit?: string;
  type: 'number' | 'boolean' | 'options';
  min?: number;
  max?: number;
  standardText?: string;
  description?: string;
  required: boolean;
}

export interface ChecksheetSection {
  name: string;
  items: ChecksheetItem[];
}

export interface ChecksheetTemplate {
  id: string;
  categoryKey: string;
  title: string;
  group: ComponentGroup;
  modelFamilies: string[];
  sections: ChecksheetSection[];
  version: string;
  updatedAt?: any;
}

export interface TestMeasurementRecord {
  value: number | string | boolean;
  min?: number;
  max?: number;
  unit?: string;
  result: 'GOOD' | 'NG' | 'NA';
}

export interface TestingAttempt {
  inspectionMode?: 'manual';
  sheetRevisionId?: string;
  startedAt?: Timestamp;
  finishedAt?: Timestamp;
  retest?: RetestAuthorization | null;
  id: string;
  joId: string;
  joNumber: string;
  testType: 'GLT' | 'Performance';
  attemptNumber: number;
  stationCode: string;
  stationName: string;
  operator: string;
  operatorUid?: string;
  templateId?: string | null;
  templateVersion?: string | null;
  measurements: Record<string, TestMeasurementRecord>;
  overallResult: 'GOOD' | 'NG';
  notes?: string;
  evidencePhotoUrl?: string | null;
  createdAt: any;
}

export interface MriRecord {
  id: string;
  joId: string;
  joNumber: string;
  componentName: string;
  model: string;
  mriType: 'MRI-A' | 'MRI-B'; // MRI-A = GLT, MRI-B = Performance
  failedParameters: string[];
  findings: string;
  correctiveAction?: string;
  pic: string;
  status: 'Open' | 'In Progress' | 'Resolved';
  approvedBy?: string;
  createdAt: any;
  resolvedAt?: any;
}

export interface Workstation {
  id: string;
  code: string; // e.g. D1, TB1, SPV
  name: string; // e.g. Dyno 1
  category: 'Command & Governance' | 'Engine Dynamometer Bays' | 'GLT Inspection Gates' | 'Power Train & Bench Stations';
  roleTag: string; // e.g. OPR-DYNO-1, QC-SUPERVISOR
  description: string;
  compatibleGroups: ComponentGroup[];
  status: 'Idle' | 'Testing' | 'Maintenance';
  activeJoId?: string | null;
}

export interface AuditEvent {
  id: string;
  action: string;
  targetId: string;
  user: string;
  details: string;
  timestamp: any;
}
