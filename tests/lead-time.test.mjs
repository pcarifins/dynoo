import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Timestamp } from 'firebase/firestore';
import { durationBetween, formatDuration } from '../src/services/leadTime.ts';

test('durations require both official endpoints and display zero and long runs correctly', () => {
  const earlier = Timestamp.fromMillis(10000);
  const later = Timestamp.fromMillis(36160000);
  assert.equal(durationBetween(undefined, later), undefined);
  assert.equal(durationBetween(later, earlier), undefined);
  assert.equal(formatDuration(durationBetween(earlier, earlier)), '00:00:00');
  assert.equal(formatDuration(durationBetween(earlier, later)), '10:02:30');
});
