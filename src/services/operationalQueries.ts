import { documentId, query, where, type Query, type QueryConstraint } from 'firebase/firestore';

export type OrderScope = 'operations' | 'manual';
export function inScope(id: string, scope: OrderScope = 'operations') {
  return scope === 'manual' ? id.startsWith('TEST-') : !id.startsWith('UAT-') && !id.startsWith('TEST-');
}

export function operationalSlices(source: Query, field: ReturnType<typeof documentId> | string, constraints: QueryConstraint[], scope: OrderScope = 'operations') {
  if (scope === 'manual') return [query(source, where(field, '>=', 'TEST-'), where(field, '<', 'TEST.'), ...constraints)];
  return [
    query(source, where(field, '<', 'TEST-'), ...constraints),
    query(source, where(field, '>=', 'TEST.'), where(field, '<', 'UAT-'), ...constraints),
    query(source, where(field, '>=', 'UAT.'), ...constraints),
  ];
}
