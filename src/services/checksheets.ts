import { doc, getDocFromServer, runTransaction, serverTimestamp, type Firestore } from 'firebase/firestore';
import type { ComponentGroup, TestMeasurementRecord } from '../types';

export type Process = 'GLT' | 'Performance';
export type Field = {
  id: string;
  label: string;
  kind: 'number' | 'judgment' | 'text' | 'dropdown';
  required: boolean;
  unit: string;
  min: number | null;
  max: number | null;
  options: string[];
  passing: string[];
};
export type Product = { id: string; group: ComponentGroup; compGroup: string; unitModel: string; component: string; active: boolean };
export type Sheet = {
  id: string; productId: string; process: Process; templateId: string; templateRevision: number;
  profileId: string; profileRevision: number; relationshipId: string; relationshipRevision: number;
  name: string; fields: Field[];
};

export const bindingId = (id: string, process: Process) => `${id}--${process}`;
export function resolveProduct(products: Product[], group: ComponentGroup, model: string, component: string) {
  const norm = (value: string) => value.trim().toUpperCase().replace(/\s+/g, ' ');
  const matches = products.filter((p) => p.active && p.group === group &&
    norm(p.unitModel) === norm(model) && norm(p.component) === norm(component));
  return matches.length === 1 ? matches[0] : undefined;
}

export function evaluateSheet(sheet: Sheet, answers: Record<string, unknown>) {
  const measurements: Record<string, TestMeasurementRecord> = {};
  for (const field of sheet.fields) {
    const raw = answers[field.id];
    const absent = raw === undefined || raw === null || (typeof raw === 'string' && !raw.trim());
    if (absent) {
      if (field.required) throw new Error(`${field.label} is required.`);
      continue;
    }
    let value: number | string;
    let passed = true;
    if (field.kind === 'number') {
      if (typeof raw !== 'number' && (typeof raw !== 'string' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()))) {
        throw new Error(`${field.label} requires a finite number.`);
      }
      value = Number(raw);
      if (!Number.isFinite(value) || Math.abs(value) > 1e12) throw new Error(`${field.label} requires a finite number within the supported range.`);
      passed = (field.min === null || value >= field.min) && (field.max === null || value <= field.max);
    } else {
      if (typeof raw !== 'string') throw new Error(`${field.label} requires text.`);
      value = raw.trim();
      if (value.length > 1000) throw new Error(`${field.label} is too long.`);
      if (field.kind === 'judgment') {
        if (!['GOOD', 'NG'].includes(value)) throw new Error(`Select GOOD or NG for ${field.label}.`);
        passed = value === 'GOOD';
      }
      if (field.kind === 'dropdown') {
        if (!field.options.includes(value)) throw new Error(`Select a valid value for ${field.label}.`);
        passed = field.passing.length === 0 || field.passing.includes(value);
      }
    }
    measurements[field.id] = { value, result: passed ? 'GOOD' : 'NG', unit: field.unit,
      ...(field.min === null ? {} : { min: field.min }), ...(field.max === null ? {} : { max: field.max }) };
  }
  const failed = Object.keys(measurements).filter((id) => measurements[id].result === 'NG');
  if (!Object.keys(measurements).length) throw new Error('Record at least one measurement.');
  return { measurements, failed, result: failed.length ? 'NG' as const : 'GOOD' as const };
}

export async function loadSheet(db: Firestore, id: string) {
  const snapshot = await getDocFromServer(doc(db, 'sheetRevisions', id));
  if (!snapshot.exists()) throw new Error('The approved checksheet revision is missing.');
  return snapshot.data() as Sheet;
}

export function compileFields(template: { sections: { items: Record<string, any>[] }[] },
  profile: { checkingPointStandards?: Record<string, any>[] }): Field[] {
  const overlays = profile.checkingPointStandards ?? [];
  const definitions = template.sections.flatMap((section) => section.items).filter((item) => item.active !== false);
  if (overlays.some((overlay) => !definitions.some((item) => item.id === overlay.itemId))) {
    throw new Error('The profile references checksheet items outside this template.');
  }
  const fields = definitions.map((item): Field => {
    const rule = overlays.find((overlay) => overlay.itemId === item.id);
    const kind = ({ NUMERIC: 'number', 'GOOD / NOT GOOD': 'judgment', TEXT: 'text', DROPDOWN: 'dropdown' } as const)[String(item.inputType).toUpperCase()];
    if (!kind) throw new Error(`Unsupported input type for ${item.itemName}.`);
    const validation = rule?.validationType ?? item.validation ?? 'NONE';
    const lower = rule?.minimumValue ?? item.minimumValue ?? null;
    const upper = rule?.maximumValue ?? item.maximumValue ?? null;
    const target = rule?.targetValue ?? item.targetValue;
    const tolerance = rule?.toleranceValue ?? item.toleranceValue ?? 0;
    let min = ['RANGE', 'MINIMUM'].includes(validation) ? lower : null;
    let max = ['RANGE', 'MAXIMUM'].includes(validation) ? upper : null;
    if (['EXACT', 'TOLERANCE', 'TARGET'].includes(validation)) {
      if (typeof target !== 'number' || typeof tolerance !== 'number' || tolerance < 0) throw new Error('Invalid target or tolerance.');
      min = target - tolerance; max = target + tolerance;
    }
    if (kind === 'number' && (!['RANGE','MINIMUM','MAXIMUM','EXACT','TOLERANCE','TARGET'].includes(validation) ||
        (validation === 'RANGE' && (min === null || max === null)) ||
        (validation === 'MINIMUM' && min === null) || (validation === 'MAXIMUM' && max === null) ||
        [min,max].some((v) => v !== null && !Number.isFinite(v)) || (min !== null && max !== null && min > max))) {
      throw new Error(`Review numeric limits for ${item.itemName}.`);
    }
    const options = item.options ?? [];
    const passing = item.passingOptions ?? [];
    if (kind === 'dropdown' && (!Array.isArray(options) || !options.length || !Array.isArray(passing) ||
      options.some((option) => typeof option !== 'string' || !option.trim()) || passing.some((option) => !options.includes(option)))) {
      throw new Error(`Review dropdown options for ${item.itemName}.`);
    }
    return { id: item.id, label: item.itemName, kind, required: rule?.mandatory ?? item.mandatory ?? false,
      unit: rule?.unit ?? item.unit ?? '', min, max, options, passing };
  });
  if (!fields.length || fields.length > 8 || new Set(fields.map((field) => field.id)).size !== fields.length ||
      fields.some((field) => !/^[A-Za-z0-9_-]{1,120}$/.test(field.id) || !field.label?.trim())) {
    throw new Error('An approved sheet requires 1–8 uniquely identified fields.');
  }
  return fields;
}

export async function publishSheet(db: Firestore, uid: string, relationshipId: string) {
  await runTransaction(db, async (tx) => {
    const rel = (await tx.get(doc(db, 'catalogRelationships', relationshipId))).data();
    if (!rel || !['GLT', 'Performance'].includes(rel.process)) throw new Error('Select a configured relationship.');
    const [product, template, profile] = await Promise.all([
      tx.get(doc(db, 'catalogProducts', rel.productId)),
      tx.get(doc(db, 'catalogTemplates', rel.templateId)),
      tx.get(doc(db, 'catalogStandards', rel.profileId)),
    ]).then((snapshots) => snapshots.map((snapshot) => snapshot.data()));
    if (!product?.active || !template || !profile || profile.templateId !== rel.templateId ||
        profile.unitModel !== product.unitModel || template.process !== rel.process ||
        template.compGroup !== product.compGroup) throw new Error('Review the product, process, template and model-specific standard links.');
    const binding = doc(db, 'sheetBindings', bindingId(rel.productId, rel.process));
    const current = (await tx.get(binding)).data()?.revision ?? 0;
    const revision = current + 1;
    const id = `${binding.id}--${revision}`;
    const fields = compileFields({ sections: template.sections }, profile);
    tx.set(doc(db, 'sheetRevisions', id), { id, revision, bindingId: binding.id, productId: rel.productId,
      process: rel.process, name: template.name, templateId: rel.templateId, templateRevision: template.revision,
      profileId: rel.profileId, profileRevision: profile.revision, relationshipId,
      relationshipRevision: rel.revision, fields, fieldIds: fields.map((field) => field.id), approvedBy: uid, approvedAt: serverTimestamp() });
    tx.set(binding, { revision, sheetId: id, productId: rel.productId, process: rel.process, updatedAt: serverTimestamp() });
  });
}
