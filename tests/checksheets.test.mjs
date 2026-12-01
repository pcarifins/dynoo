import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compileFields, evaluateSheet, resolveProduct } from '../src/services/checksheets.ts';

test('product selection matches exact normalized group, model and component and rejects ambiguous or inactive entries', () => {
  const product = { id: 'engine', group: 'Engine', unitModel: 'HD785-7', component: 'ENGINE ASSY', active: true };
  assert.equal(resolveProduct([product], 'Engine', 'hd785-7 ', 'engine  assy'), product);
  assert.equal(resolveProduct([product], 'Engine', 'HD785', 'ENGINE ASSY'), undefined);
  assert.equal(resolveProduct([product, { ...product, id: 'duplicate' }], 'Engine', 'HD785-7', 'ENGINE ASSY'), undefined);
  assert.equal(resolveProduct([{ ...product, active: false }], 'Engine', 'HD785-7', 'ENGINE ASSY'), undefined);
});

test('approved profile limits take precedence and mandatory, numeric, judgment, dropdown and text inputs validate', () => {
  const fields = compileFields({ sections: [{ items: [
    { id: 'pressure', itemName: 'Pressure', inputType: 'NUMERIC', validation: 'RANGE', minimumValue: 1, maximumValue: 5, unit: 'bar', mandatory: true },
    { id: 'seal', itemName: 'Seal', inputType: 'GOOD / NOT GOOD', mandatory: true },
    { id: 'condition', itemName: 'Condition', inputType: 'DROPDOWN', options: ['A', 'B'], passingOptions: ['A'], mandatory: true },
    { id: 'note', itemName: 'Note', inputType: 'TEXT' },
  ] }] }, { checkingPointStandards: [{ itemId: 'pressure', validationType: 'RANGE', minimumValue: 2, maximumValue: 4 }] });
  const sheet = { fields };
  const good = { pressure: '4', seal: 'GOOD', condition: 'A', note: 'Sample' };
  assert.equal(evaluateSheet(sheet, good).result, 'GOOD');
  const result = evaluateSheet(sheet, { ...good, pressure: 5, seal: 'NG', condition: 'B' });
  assert.deepEqual(result.failed, ['pressure', 'seal', 'condition']);
  assert.equal(result.measurements.pressure.unit, 'bar');
  assert.throws(() => evaluateSheet(sheet, { ...good, pressure: '' }), /required/);
  assert.throws(() => evaluateSheet(sheet, { ...good, pressure: '4 bananas' }), /finite number/);
  assert.throws(() => evaluateSheet(sheet, { ...good, condition: 'C' }), /valid value/);
});
