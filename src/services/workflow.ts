import { receivingGroup, testingStations } from './stationAccess';
import { standardRoomCodes } from './roomMaster';
import { bindingId, evaluateSheet, type Sheet } from './checksheets';
import { collection, doc, getDocFromServer, getDocsFromServer, query, where, runTransaction, serverTimestamp, type DocumentData, type DocumentReference, type Firestore, type Transaction } from 'firebase/firestore';
import { INITIAL_CHECKSHETS, INITIAL_WORKSTATIONS } from '../data/initialTemplates';
import type { ComponentGroup, PriorityLevel, StaffProfile, StaffRole, TestMeasurementRecord } from '../types';

export function readStaffProfile(data?: DocumentData): StaffProfile | null {
  if (!data || data.active !== true ||
      !['operator', 'supervisor', 'qaMaster', 'admin','monitoring'].includes(data.role) ||
      typeof data.displayName !== 'string' || !data.displayName.trim() || data.displayName.length > 120 ||
      !Array.isArray(data.stationCodes) || !data.stationCodes.every((code) => typeof code === 'string')) {
    return null;
  }
  if (data.role === 'operator' && (!data.stationCodes.length || data.stationCodes.length>10 ||
      (data.manualOnly===true && data.stationCodes.length!==1) ||
      !data.stationCodes.every((code:string)=>testingStations.includes(code)))) return null;
  return { active: true, role: data.role, displayName: data.displayName, stationCodes: data.stationCodes };
}

interface NewOrder {
  expectedManual?: boolean;
  independentRetest?: boolean;
  previousReference?: string;
  receivingStationCode?: string;
  productId?: string;
  assemblyDate?: string;
  joNumber: string;
  group: ComponentGroup;
  componentName: string;
  model: string;
  serialNumber: string;
  customer?: string;
  assembler?: string;
  priority: PriorityLevel;
  notes?: string;
}

interface GateSubmission {
  joId: string;
  workflowVersion: number;
  stationCode: string;
  notes: string;
  photoEvidence?: string;
}

const gltItems = ['fuel', 'water', 'combustion', 'lubrication'] as const;
type GltChecks = Record<typeof gltItems[number], boolean>;
const canDispatch: StaffRole[] = ['supervisor', 'admin'];

export function createWorkflow(db: Firestore, uid: string) {
  const actorRef = doc(db, 'staff', uid);
  const orderRef = (id: string) => doc(db, 'jobOrders', id);
  const stationRef = (code: string) => doc(db, 'workstations', `ws-${code.toLowerCase()}`);
  const occupancyRef=(code:string,joId:string)=>doc(db,'stationLocks',(joId.startsWith('UAT-')?'UAT-':'OPS-')+code);

  async function authorized(tx: Transaction, roles: StaffRole[]) {
    const staff = readStaffProfile((await tx.get(actorRef)).data());
    if (!staff || !roles.includes(staff.role)) throw new Error('Your staff role cannot perform this action.');
    return staff;
  }

  async function currentOrder(tx: Transaction, id: string, version: number, status: string) {
    const order = (await tx.get(orderRef(id))).data();
    if (!order || order.status !== status || (order.workflowVersion ?? 0) !== version) {
      throw new Error('This job order changed. Reopen it to see the current workflow state.');
    }
    return order;
  }

  async function stationFor(tx: Transaction, code: string, group: string, gate: 'GLT' | 'Performance') {
    if (!/^[A-Z0-9-]{1,32}$/.test(code)) throw new Error('Invalid workstation code.');
    const station = (await tx.get(stationRef(code))).data();
    const categories = gate === 'GLT'
      ? ['GLT Inspection Gates']
      : ['Engine Dynamometer Bays', 'Power Train & Bench Stations'];
    if (!station || station.code !== code || station.status === 'Maintenance' ||
        !categories.includes(station.category) || !station.compatibleGroups.includes(group)) {
      throw new Error('This workstation is unavailable or incompatible with the job order.');
    }
    return station;
  }

  async function requireRoom(tx:Transaction, productId:string, stationCode:string, knownProduct?:DocumentData, directComponent?:string) {
    // The only possible approved Cylinder room is TB-CYL. Avoid another read for
    // standard cylinders; a nonstandard direct route still requires approval.
    if(stationCode==='TB-CYL' && ((knownProduct?.compGroup==='Cylinder' &&
      standardRoomCodes({active:knownProduct.active,compGroup:knownProduct.compGroup,unitModel:knownProduct.unitModel,component:knownProduct.component}).includes(stationCode)) ||
      (directComponent && /CYLINDER|SUSPENSION/.test(directComponent))))return;
    const approval=(await tx.get(doc(db,'roomApprovals',productId))).data();
    if(approval){
      if(approval.productId===productId && Array.isArray(approval.stationCodes) && approval.stationCodes.includes(stationCode))return;
    }else{
      const product=knownProduct ?? (await tx.get(doc(db,'catalogProducts',productId))).data();
      const relation=product?.compGroup==='Cylinder'?undefined:(await tx.get(doc(db,'catalogRelationships',productId+'--Performance'))).data();
      if(product && standardRoomCodes({active:product.active,compGroup:product.compGroup,unitModel:product.unitModel,component:product.component},relation).includes(stationCode))return;
    }
    throw new Error('This product is outside the standard workstation mapping or needs an exception approval in Room Master.');
  }

  async function createJobOrder(input: NewOrder) {
    const id = input.joNumber.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(id)) throw new Error('Use 1–64 letters, digits, hyphens or underscores for the JO number.');
    if (!input.componentName.trim() || !input.model.trim()) {
      throw new Error('Component and model are required.');
    }

    await runTransaction(db, async (tx) => {
      const receiver = await authorized(tx, ['operator']);
      const receiverStation=input.receivingStationCode ?? (receiver.stationCodes.length===1?receiver.stationCodes[0]:'');
      const independent=input.independentRetest===true;
      const direct=receiverStation==='TB-CYL';
      const validRetestStation=direct?input.group==='Power Train':input.group==='Engine'?['D1','D2','D3'].includes(receiverStation):['TB1','TB2','TB3','MB'].includes(receiverStation);
      if(independent&&(!input.productId||!validRetestStation||!input.notes?.trim()||input.notes.trim().length>4000||(input.previousReference?.trim().length??0)>160||id.startsWith('UAT-')))throw Error('Independent retest requires a product, performance station and reason.');
      if (!receiver.stationCodes.includes(receiverStation) || (independent?!validRetestStation:receivingGroup([receiverStation]) !== input.group)) {
        throw new Error('Receive JO at the GLT station for this component group.');
      }
      const ref = orderRef(id);
      if ((await tx.get(ref)).exists()) throw new Error(`Job order "${id}" already exists.`);
      const manual = (input.expectedManual ?? !input.productId) && !id.startsWith('UAT-') &&
        (await tx.get(doc(db,'systemConfig','coreTrial'))).data()?.enabled === true;
      if (input.expectedManual !== undefined && manual !== input.expectedManual) {
        throw new Error('The trial configuration changed. Reopen JO receiving.');
      }
      if (!manual && !input.serialNumber.trim()) throw new Error('Serial number required.');
      const governed=!!input.productId;
      // Preserve the historical assemblyDate field; new receiving records include time.
      const finish=input.assemblyDate && (/^\d{4}-\d{2}-\d{2}$/.test(input.assemblyDate)?input.assemblyDate+'T00:00':input.assemblyDate);
      const assembly=finish?new Date(finish+':00+08:00'):undefined;
      if(assembly&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(finish!)||!Number.isFinite(assembly.getTime())||new Date(assembly.getTime()+28800000).toISOString().slice(0,16)!==finish||assembly.getTime()>Date.now()))throw new Error('Enter the actual Finish Assembly date and time in WITA.');
      if(direct && !governed)throw new Error('Cylinder receiving requires a registered product.');
      let componentModel:string|undefined;
      let assignedStation:string|null=null;
      if (input.productId) {
        const product = (await tx.get(doc(db, 'catalogProducts', input.productId))).data();
        if (!product?.active || product.group !== input.group || product.component !== input.componentName.trim() ||
          product.unitModel !== input.model.trim()) throw new Error('The selected product no longer matches the job order.');
        const family=direct?'Cylinder':input.group==='Engine'?'Engine':'PT-PPM';
        if(product.compGroup!==family)throw new Error('Product is outside this receiving station route.');
        if(governed){
          if(direct&&!independent)await requireRoom(tx,input.productId,'TB-CYL',product);
          componentModel=product.modelName ?? product.component;
          if(direct&&!independent)assignedStation=(await stationFor(tx,'TB-CYL','Engine','Performance')).name;
        }
        if(!manual) for (const process of (direct||independent?['Performance'] as const:['GLT','Performance'] as const)) {
          const binding = (await tx.get(doc(db, 'sheetBindings', bindingId(input.productId, process)))).data();
          if (!binding?.sheetId || binding.productId !== input.productId || binding.process !== process) {
            throw new Error(`Quality Engineering must publish the ${process} checksheet for this product before JO receiving.`);
          }
        }
      }
      tx.set(ref, {
        ...(manual ? {inspectionMode:'manual'} : {}),
        ...(input.productId ? { productId: input.productId } : {}),
        ...(governed ? {compatibilityRequired:true,componentModel} : {}),
        ...(assembly ? {assemblyDate:assembly} : {}),
        ...(direct ? {route:'Direct Cylinder'} : independent?{route:'Performance Only'}:{}),
        ...(independent?{inspectionPurpose:'Independent Retest',retestReceivingStation:receiverStation,previousReference:input.previousReference?.trim()??''}:{}),
        id, joNumber: id, group: input.group,
        componentName: input.componentName.trim(), model: input.model.trim(),
        serialNumber: input.serialNumber.trim(), customer: input.customer?.trim() ?? '',
        assembler: input.assembler?.trim() ?? '', notes: input.notes?.trim() ?? '',
        status: direct||independent?'In Performance':'In GLT', gltStatus: direct||independent?'Not Applicable':'Pending', performanceStatus: 'Waiting',
        assignedStation, assignedStationCode: direct&&!independent?'TB-CYL':null, queueOrder: 99,
        priority: input.priority, createdBy: uid, workflowVersion: 0,
        gltAttempts: 0, performanceAttempts: 0, lastAttemptId: null, openMriId: null,
        receiveDate: serverTimestamp(), createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
      });
    });
    return id;
  }

  async function allocateWorkstation(input: { joId: string; workflowVersion: number; stationCode: string; queueOrder: number; overrideReason?:string }) {
    if (!Number.isInteger(input.queueOrder) || input.queueOrder < 1 || input.queueOrder > 999) {
      throw new Error('Queue position must be between 1 and 999.');
    }
    await runTransaction(db, async (tx) => {
      const actor=await authorized(tx, canDispatch);
      const order = await currentOrder(tx, input.joId, input.workflowVersion, 'In Performance');
      if (order.activeTest) throw new Error('Testing has already started.');
      if(order.route==='Direct Cylinder' && input.stationCode!=='TB-CYL')throw new Error('Cylinder requires TB-CYL.');
      const station = await stationFor(tx, input.stationCode, order.route==='Direct Cylinder'?'Engine':order.group, 'Performance');
      const reason=input.overrideReason?.trim();
      if(reason&&(order.route==='Direct Cylinder'||input.stationCode==='TB-CYL'||!order.compatibilityRequired||reason.length>500||reason.length<5))throw Error('Exception requires a governed non-cylinder JO and a 5–500 character technical reason.');
      if(order.compatibilityRequired&&!reason)await requireRoom(tx,order.productId,input.stationCode,undefined,order.route==='Direct Cylinder'?order.componentName:undefined);
      tx.update(orderRef(input.joId), {
        ...(order.inspectionPurpose==='Independent Retest'&&!order.assignedStationCode?{independentRetestApproval:{approvedByUid:uid,approvedBy:actor.displayName,approvedAt:serverTimestamp(),stationCode:station.code}}:{}),
        ...(reason?{allocationOverride:{stationCode:station.code,reason,approvedByUid:uid,approvedBy:actor.displayName,approvedAt:serverTimestamp()}}:order.allocationOverride?{allocationOverride:null}:{}),
        assignedStation: station.name, assignedStationCode: station.code,
        queueOrder: input.queueOrder, workflowVersion: input.workflowVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  }

  // One-time auto routing: after GLT GOOD, never overwrites a supervisor decision.
  // Separate from the committed GLT result; offline/exception routing does not undo the inspection.
  async function autoAllocate(joId:string){
    if(joId.startsWith('UAT-'))return 'exception';
    const initial=(await getDocFromServer(orderRef(joId))).data();
    if(!initial||initial.status!=='In Performance'||initial.gltStatus!=='GOOD'||initial.assignedStationCode||!initial.compatibilityRequired||!initial.productId)return 'not-needed';
    const [lower,upper]=await Promise.all([getDocsFromServer(query(collection(db,'jobOrders'),where('status','==','In Performance'),where('joNumber','<','UAT-'))),getDocsFromServer(query(collection(db,'jobOrders'),where('status','==','In Performance'),where('joNumber','>=','UAT.')))]);
    const queued=[...lower.docs,...upper.docs].map(d=>d.data()).filter(d=>d.assignedStationCode);
    return runTransaction(db,async tx=>{
      const actor=await authorized(tx,['operator','supervisor','admin']);
      const order=(await tx.get(orderRef(joId))).data();
      if(!order||order.status!=='In Performance'||order.gltStatus!=='GOOD'||order.activeTest||order.assignedStationCode||!order.compatibilityRequired||!order.productId)return 'not-needed';
      if(actor.role==='operator'&&!actor.stationCodes.includes(order.group==='Engine'?'GLT-E':'GLT-PT'))throw Error('Auto route requires the matching GLT operator.');
      const product=(await tx.get(doc(db,'catalogProducts',order.productId))).data();
      if(!product?.active||product.unitModel!==order.model||product.component!==order.componentName||product.group!==order.group)return 'exception';
      const approval=(await tx.get(doc(db,'roomApprovals',order.productId))).data();
      if(product.compGroup==='Engine'&&!approval)return 'exception'; // individual dyno capability must be approved once
      const relation=approval?undefined:(await tx.get(doc(db,'catalogRelationships',order.productId+'--Performance'))).data();
      const codes:string[]=approval&&approval.productId===order.productId&&Array.isArray(approval.stationCodes)?approval.stationCodes:approval?[]:standardRoomCodes({active:product.active,unitModel:product.unitModel,component:product.component,compGroup:product.compGroup},relation);
      const validCodes=[...new Set(codes)].filter(c=>['D1','D2','D3','TB1','TB2','TB3','MB'].includes(c));
      const stations=await Promise.all(validCodes.map(async c=>(await tx.get(stationRef(c))).data()));
      const candidates=stations.filter((st):st is DocumentData=>!!st&&st.status!=='Maintenance'&&['Engine Dynamometer Bays','Power Train & Bench Stations'].includes(st.category)&&Array.isArray(st.compatibleGroups)&&st.compatibleGroups.includes(order.group));
      const load=(c:string)=>queued.filter(q=>q.assignedStationCode===c).length;
      candidates.sort((a,b)=>load(a.code)-load(b.code)||String(a.code).localeCompare(String(b.code)));
      const station=candidates[0];if(!station)return 'exception';
      const max=Math.max(0,...queued.filter(q=>q.assignedStationCode===station.code).map(q=>Number(q.queueOrder)||0));
      if(max>=999)return 'exception';
      tx.update(orderRef(joId),{assignedStation:station.name,assignedStationCode:station.code,queueOrder:max+1,workflowVersion:(order.workflowVersion??0)+1,updatedAt:serverTimestamp()});
      return 'assigned';
    });
  }

  // Atomically swap adjacent queue members. Stable queue keys are not the displayed rank.
  async function moveQueue(input:{joId:string;otherId:string;stationCode:string;version:number;otherVersion:number;direction:-1|1;ordered:{id:string;version:number}[]}){
    await runTransaction(db,async tx=>{
      await authorized(tx,canDispatch);
      if(input.joId===input.otherId)throw Error('Select a different queue member.');
      const entries=await Promise.all(input.ordered.map(async r=>({id:r.id,version:r.version,data:(await tx.get(orderRef(r.id))).data()})));
      if(entries.some(e=>!e.data||e.data.status!=='In Performance'||e.data.activeTest||e.data.assignedStationCode!==input.stationCode||(e.data.workflowVersion??0)!==e.version))throw Error('Queue changed. Review the current queue.');
      const a=entries.findIndex(e=>e.id===input.joId),b=entries.findIndex(e=>e.id===input.otherId);
      if(a<0||b!==a+input.direction||entries[a].version!==input.version||entries[b].version!==input.otherVersion)throw Error('Queue changed. Review the current queue.');
      if(entries.length>450)throw Error('Queue exceeds the safe transaction size. Narrow the operational backlog before reordering.');
      [entries[a],entries[b]]=[entries[b],entries[a]];
      entries.forEach((e,i)=>{if(e.data!.queueOrder!==i+1)tx.update(orderRef(e.id),{queueOrder:i+1,workflowVersion:e.version+1,updatedAt:serverTimestamp()});});
    });
  }

  async function startTest(input: Omit<GateSubmission, 'notes'> & { testType: 'GLT' | 'Performance' }) {
    await runTransaction(db, async (tx) => {
      const staff = await authorized(tx, ['operator']);
      const glt = input.testType === 'GLT';
      const order = await currentOrder(tx, input.joId, input.workflowVersion, glt ? 'In GLT' : 'In Performance');
      if (order.activeTest) throw new Error('Testing has already started.');
      if (!staff.stationCodes.includes(input.stationCode)) throw new Error('You are not assigned to this workstation.');
      const station = await stationFor(tx, input.stationCode, order.route==='Direct Cylinder'?'Engine':order.group, input.testType);
      if(!glt&&order.inspectionPurpose==='Independent Retest'&&!order.independentRetestApproval)throw Error('SPV approval and workstation assignment required.');
      if (!glt && ((order.gltStatus !== 'GOOD' && order.route!=='Direct Cylinder' && order.route!=='Performance Only') || order.assignedStationCode !== station.code)) {
        throw new Error('This job order must pass GLT and be assigned to your workstation.');
      }
      if (!glt && order.compatibilityRequired && !(order.allocationOverride?.stationCode===input.stationCode && order.route!=='Direct Cylinder' && input.stationCode!=='TB-CYL')) await requireRoom(tx,order.productId,input.stationCode,undefined,order.route==='Direct Cylinder'?order.componentName:undefined);
      const sheet = order.productId && order.inspectionMode!=='manual'
        ? (await tx.get(doc(db, 'sheetBindings', bindingId(order.productId, input.testType)))).data()
        : undefined;
      if (order.productId && order.inspectionMode!=='manual' && !sheet?.sheetId) throw new Error('Quality Engineering must publish a checksheet for this product and process.');
      const lock=glt?undefined:occupancyRef(input.stationCode,input.joId);
      if(lock&&(await tx.get(lock)).exists())throw Error('Workstation already has an active test. Finish that JO first.');
      const count = glt ? 'gltAttempts' : 'performanceAttempts';
      const first = glt ? 'firstGltStartedAt' : 'firstPerformanceStartedAt';
      if(lock)tx.set(lock,{joId:input.joId,stationCode:input.stationCode,operatorUid:uid,startedAt:serverTimestamp()});
      tx.update(orderRef(input.joId), {
        activeTest: { testType: input.testType, startedAt: serverTimestamp(), operatorUid: uid, stationCode: station.code,
          ...(sheet ? { sheetRevisionId: sheet.sheetId } : {}) },
        ...((order[count] ?? 0) === 0 ? { [first]: serverTimestamp() } : {}),
        workflowVersion: input.workflowVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  }

  async function submitTest(
    input: GateSubmission,
    testType: 'GLT' | 'Performance',
    measurements: Record<string, TestMeasurementRecord>,
    overallResult: 'GOOD' | 'NG',
    failedParameters: string[],
    template?: { id: string; version: string },
    digital?: { revisionId: string; answers: Record<string, unknown> },
  ) {
    const attempt = doc(collection(db, 'testingAttempts'));
    await runTransaction(db, async (tx) => {
      const staff = await authorized(tx, ['operator']);
      if (!staff.stationCodes.includes(input.stationCode)) throw new Error('You are not assigned to this workstation.');
      const glt = testType === 'GLT';
      const order = await currentOrder(tx, input.joId, input.workflowVersion, glt ? 'In GLT' : 'In Performance');
      const station = await stationFor(tx, input.stationCode, order.route==='Direct Cylinder'?'Engine':order.group, testType);
      if (!glt && ((order.gltStatus !== 'GOOD' && order.route!=='Direct Cylinder' && order.route!=='Performance Only') || order.assignedStationCode !== input.stationCode)) {
        throw new Error('This job order must pass GLT and be assigned to your workstation.');
      }
      const active = order.activeTest;
      if (!active?.startedAt || active.testType !== testType || active.operatorUid !== uid ||
          active.stationCode !== input.stationCode) {
        throw new Error('Start this test at your workstation before submitting its checksheet.');
      }
      if (!glt && order.compatibilityRequired && !(order.allocationOverride?.stationCode===input.stationCode && order.route!=='Direct Cylinder' && input.stationCode!=='TB-CYL')) await requireRoom(tx,order.productId,input.stationCode,undefined,order.route==='Direct Cylinder'?order.componentName:undefined);
      let digitalParts = 0;
      if (order.productId && order.inspectionMode!=='manual') {
        if (!digital || digital.revisionId !== active.sheetRevisionId) throw new Error('Submit the approved revision pinned to this run.');
        const sheet = (await tx.get(doc(db, 'sheetRevisions', digital.revisionId))).data() as Sheet | undefined;
        if (!sheet || sheet.productId !== order.productId || sheet.process !== testType) throw new Error('Invalid checksheet revision.');
        const judged = evaluateSheet(sheet, digital.answers);
        digitalParts = Math.ceil(sheet.fields.length / 4);
        measurements = judged.measurements;
        overallResult = judged.result;
        failedParameters = judged.failed;
        template = { id: sheet.templateId, version: String(sheet.templateRevision) };
      } else if (digital) {
        throw new Error('This job order uses the legacy checksheet.');
      } else if (template) {
        const saved = (await tx.get(doc(db, 'checksheetTemplates', template.id))).data();
        if (!saved || saved.version !== template.version || saved.group !== order.group) {
          throw new Error('The checksheet template changed. Reopen the job order.');
        }
      }

      const lock=occupancyRef(input.stationCode,input.joId);
      // Legacy GLT locks may be left by a pre-cutover client; only the owning JO can remove one.
      const occupancy=(await tx.get(lock)).data();
      if(!glt&&occupancy&&(occupancy.joId!==input.joId||occupancy.operatorUid!==uid))throw Error('Workstation occupancy does not match this active test. Contact your supervisor.');
      const attemptCount = glt ? 'gltAttempts' : 'performanceAttempts';
      const attemptNumber = (order[attemptCount] ?? 0) + 1;
      const failed = overallResult === 'NG';
      const notes = input.notes.trim();
      if(failed&&digital&&!notes)throw new Error('Add an observation for NG.');
      const photo=input.photoEvidence;
      if(photo&&(!failed||photo.length>120000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo)))throw new Error('Invalid NG photo evidence.');
      const failures = failed && failedParameters.length === 0 ? ['Operator review'] : failedParameters;
      if(occupancy?.joId===input.joId&&occupancy.operatorUid===uid)tx.delete(lock);
      tx.set(attempt, {
        id: attempt.id, joId: input.joId, joNumber: order.joNumber, testType, attemptNumber,
        stationCode: station.code, stationName: station.name, operatorUid: uid, operator: staff.displayName,
        ...(order.inspectionMode === 'manual' ? {inspectionMode:'manual'} : {}),
        measurements, overallResult, failedParameters: failures, notes, createdAt: serverTimestamp(),
        startedAt: active.startedAt, finishedAt: serverTimestamp(), retest: order.retest ?? null,
        ...(digital ? { sheetRevisionId: digital.revisionId } : {}),
        templateId: template?.id ?? null, templateVersion: template?.version ?? null,
      });

      if(photo)tx.set(doc(db,'attemptEvidence',attempt.id),{attemptId:attempt.id,joId:input.joId,operatorUid:uid,image:photo,createdAt:serverTimestamp()});
      for (let part = 0; part < digitalParts; part++) {
        tx.set(doc(db, 'sheetChecks', `${attempt.id}--${part}`), { attemptId: attempt.id, part, checkedAt: serverTimestamp() });
      }

      const gateFields = glt
        ? { lastGltFinishedAt: serverTimestamp(), gltStatus: overallResult, gltInspector: staff.displayName, ...(failed ? {} : { gltFinishDate: serverTimestamp() }) }
        : { lastPerformanceFinishedAt: serverTimestamp(), performanceStatus: overallResult, perfTester: staff.displayName,
            ...(failed ? {} : { perfFinishDate: serverTimestamp(), completedAt: serverTimestamp() }) };
      tx.update(orderRef(input.joId), {
        ...gateFields,
        status: failed ? 'Retest Review' : glt ? 'In Performance' : 'Done',
        [attemptCount]: attemptNumber, lastAttemptId: attempt.id,
        activeTest: null, retest: null, workflowVersion: input.workflowVersion + 1,
        updatedAt: serverTimestamp(),
      });
    });
  }

  function submitGltInspection(input: GateSubmission & { checks: GltChecks }) {
    if (gltItems.some((key) => typeof input.checks[key] !== 'boolean')) {
      throw new Error('Complete all four GLT checks.');
    }
    const failed = gltItems.filter((key) => !input.checks[key]);
    const measurements = Object.fromEntries(gltItems.map((key) => [
      key, { value: input.checks[key], result: input.checks[key] ? 'GOOD' : 'NG' },
    ])) as Record<string, TestMeasurementRecord>;
    return submitTest(input, 'GLT', measurements, failed.length ? 'NG' : 'GOOD', failed);
  }

  function submitPerformanceTest(input: GateSubmission & {
    measurements: Record<string, TestMeasurementRecord>;
    overallResult: 'GOOD' | 'NG';
    templateId: string;
    templateVersion: string;
  }) {
    const items = Object.entries(input.measurements);
    if (!items.length || items.some(([, measurement]) => measurement.result === 'NA')) {
      throw new Error('Complete all required performance measurements.');
    }
    const failed = items.filter(([, measurement]) => measurement.result === 'NG').map(([key]) => key);
    if (failed.length && input.overallResult === 'GOOD') throw new Error('A failed measurement cannot be submitted as GOOD.');
    if (!failed.length && input.overallResult === 'NG' && !input.notes.trim()) {
      throw new Error('Add a reason for the NG decision.');
    }
    return submitTest(input, 'Performance', input.measurements, input.overallResult, failed, {
      id: input.templateId, version: input.templateVersion,
    });
  }

  function submitDigital(input: GateSubmission & { testType: 'GLT' | 'Performance'; revisionId: string; answers: Record<string, unknown> }) {
    return submitTest(input, input.testType, {}, 'GOOD', [], undefined, input);
  }

  async function authorizeRetest(input: { joId: string; workflowVersion: number; correctiveAction: string }) {
    const correctiveAction = input.correctiveAction.trim();
    if (!correctiveAction) throw new Error('A corrective action is required.');
    await runTransaction(db, async (tx) => {
      const staff = await authorized(tx, [...canDispatch,'operator']);
      const ref = orderRef(input.joId);
      const order = (await tx.get(ref)).data();
      if (!order || !['Retest Review', 'MRI Review'].includes(order.status) || !order.lastAttemptId ||
          (order.workflowVersion ?? 0) !== input.workflowVersion ||
          (order.status === 'MRI Review' && order.openMriId !== order.lastAttemptId)) throw new Error('This order is no longer awaiting retest authorization.');
      const previous = (await tx.get(doc(db, 'testingAttempts', order.lastAttemptId))).data();
      if (!previous || previous.joId !== input.joId || previous.overallResult !== 'NG') {
        throw new Error('The failed attempt could not be verified.');
      }
      if(staff.role==='operator'&&(!staff.stationCodes.includes(previous.stationCode)||(previous.testType==='Performance'&&order.assignedStationCode!==previous.stationCode)))throw Error('Only the responsible workstation can confirm this retest.');
      tx.update(ref, {
        ...(previous.testType === 'GLT'
          ? { status: 'In GLT', gltStatus: 'Pending' }
          : { status: 'In Performance', performanceStatus: 'Waiting' }),
        openMriId: null,
        retest: {
          previousAttemptId: order.lastAttemptId, previousFinishedAt: previous.finishedAt ?? null,
          authorizedAt: serverTimestamp(), authorizedByUid: uid, authorizedBy: staff.displayName,
          correctiveAction,
        },
        workflowVersion: input.workflowVersion + 1, updatedAt: serverTimestamp(),
      });
    });
  }

  async function createMissing(tx: Transaction, records: { ref: DocumentReference; data: DocumentData }[]) {
    const existing = await Promise.all(records.map(({ ref }) => tx.get(ref)));
    const missing = records.filter((_, index) => !existing[index].exists());
    for (const { ref, data } of missing) tx.set(ref, data);
    return missing.length;
  }

  async function initializeMasterData() {
    const { templateCount } = await runTransaction(db, async (tx) => {
      await authorized(tx, ['qaMaster', 'admin']);
      const templateCount = await createMissing(tx, INITIAL_CHECKSHETS.map((template) => ({
        ref: doc(db, 'checksheetTemplates', template.id), data: { ...template, updatedAt: serverTimestamp() },
      })));
      return { templateCount };
    });

    const workstationCount = await runTransaction(db, async (tx) => {
      await authorized(tx, ['admin','qaMaster']);
      return createMissing(tx, INITIAL_WORKSTATIONS.map((station) => {
        const { activeJoId: _demoJo, ...definition } = station;
        return { ref: doc(db, 'workstations', station.id), data: { ...definition, status: 'Idle' } };
      }));
    });
    return templateCount + workstationCount;
  }

  function submitManual(input: GateSubmission & {testType:'GLT'|'Performance'; result:'GOOD'|'NG'}) {
    return submitTest(input,input.testType,{},input.result,[]);
  }
  return { submitManual, submitDigital, createJobOrder, allocateWorkstation, autoAllocate, moveQueue, submitGltInspection, submitPerformanceTest, startTest, authorizeRetest, initializeMasterData };
}
