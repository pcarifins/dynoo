import { documentId, query, where, type Query, type QueryConstraint } from 'firebase/firestore';

// The successor of the ASCII prefix UAT- is UAT. Both bounds are applied by
// Firestore before the page size, so test records never consume report slots.
export function operationalSlices(source: Query, field: ReturnType<typeof documentId> | string, constraints: QueryConstraint[]) {
  return [
    query(source, where(field, '<', 'UAT-'), ...constraints),
    query(source, where(field, '>=', 'UAT.'), ...constraints),
  ];
}
