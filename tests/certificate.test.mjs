import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { verifyCertificate } from '../src/services/certificate.ts';
import { buildCertificatePdf, certificateTime } from '../src/services/certificatePdf.ts';
import { certificateFixture } from './fixtures/certificate.mjs';

const check = ({ id, order, final, sheet, history }) => verifyCertificate(id, order, final, sheet, history);
const fonts = Object.fromEntries(['regular', 'bold'].map((weight) => [weight,
  readFileSync(new URL(`../src/assets/certificate/NotoSans-${weight[0].toUpperCase() + weight.slice(1)}.ttf`, import.meta.url)).toString('base64')]));

test('first-pass GOOD and NG-to-retest GOOD use confirmed, matching evidence and WITA dates', () => {
  const first = check(certificateFixture());
  const retry = check(certificateFixture(true));
  assert.equal(first.mode, 'First-pass GOOD');
  assert.equal(retry.mode, 'GOOD after retest');
  assert.equal(first.leadTimeMs, 50 * 60000);
  assert.match(certificateTime(first.receivedAt), /02 Oct 2026.*00:00:00 WITA/);
  assert.equal(certificateTime('2026-10-01'), 'Unrecorded');
  assert.equal(retry.history.length, 2);
});

test('incomplete, NG, mismatched, unsigned-source or altered measurement evidence cannot issue', () => {
  const fixture = certificateFixture();
  assert.throws(() => check({ ...fixture, order: { ...fixture.order, status: 'In Performance' } }), /completed/);
  assert.throws(() => check({ ...fixture, final: { ...fixture.final, overallResult: 'NG' } }), /final Performance GOOD/);
  assert.throws(() => check({ ...fixture, final: undefined }), /final Performance GOOD/);
  assert.throws(() => check({ ...fixture, final: { ...fixture.final, operatorUid: '' } }), /operator/);
  assert.throws(() => check({ ...fixture, final: { ...fixture.final, stationCode: 'WRONG' } }), /station/);
  assert.throws(() => check({ ...fixture, order: { ...fixture.order, receiveDate: 'legacy date' } }), /timestamps/);
  assert.throws(() => check({ ...fixture, sheet: { ...fixture.sheet, id: 'other-revision' } }), /approved checksheet/);
  assert.throws(() => check({ ...fixture, sheet: { ...fixture.sheet, approvedAt: undefined } }), /approved checksheet/);
  assert.throws(() => check({ ...fixture, final: { ...fixture.final, measurements: {
    ...fixture.final.measurements, speed: { ...fixture.final.measurements.speed, value: 2 },
  } } }), /measurements or.*judgments/);
  assert.throws(() => check({ ...certificateFixture(true), history: [] }), /previous NG/);
});

test('PDF is A4 and paginates recorded annex rows with long values', () => {
  const fixture = certificateFixture(true);
  const glt = fixture.history[0];
  fixture.history.push(...Array.from({ length: 27 }, (_, index) => ({
    ...glt, id: 'sample-annex-' + index, attemptNumber: index + 2,
    notes: 'Recorded example text used to verify row wrapping and pagination. '.repeat(6),
  })));
  const pdf = buildCertificatePdf(check(fixture), fonts, new Date('2026-10-01T17:00Z'), true);
  assert.ok(pdf.getNumberOfPages() >= 3);
  assert.equal(Math.round(pdf.internal.pageSize.getWidth()), 210);
  assert.equal(Math.round(pdf.internal.pageSize.getHeight()), 297);
  assert.ok(pdf.output().startsWith('%PDF-'));
});
