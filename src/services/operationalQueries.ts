import { documentId, query, where, type Query, type QueryConstraint } from 'firebase/firestore';

export type OrderScope = 'operations' | 'manual';
export function inScope(id: string, scope: OrderScope = 'operations') {
  return !id.startsWith('UAT-');
}

export function operationalSlices(source: Query, field: ReturnType<typeof documentId> | string, constraints: QueryConstraint[], scope: OrderScope = 'operations') {
  return [
    query(source, where(field, '<', 'UAT-'), ...constraints),
    query(source, where(field, '>=', 'UAT.'), ...constraints),
  ];
}
