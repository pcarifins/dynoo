import test from 'node:test';
import assert from 'node:assert/strict';
import {bulkHeader,parseStaffRoster,initialStaffPassword} from '../src/services/bulkStaff.ts';
test('bulk roster validates exact roles, email uniqueness, station scopes and optional Excel header',()=>{
  const rows=parseStaffRoster(bulkHeader+'\nOperator A\tA@example.test\toperator\tGLT-E;D1\nSupervisor B\tb@example.test\tsupervisor\t');
  assert.deepEqual(rows,[{name:'Operator A',email:'a@example.test',role:'operator',stationCodes:['GLT-E','D1']},{name:'Supervisor B',email:'b@example.test',role:'supervisor',stationCodes:[]}]);
  for(const row of ['A\ta@example.test\tadmin\t','A\ta@example.test\toperator\t','A\ta@example.test\toperator\tSPV','A\ta@example.test\tmonitoring\tD1','A\tbad\toperator\tD1','A\ta@example.test\toperator\tD1\nB\tA@example.test\toperator\tD2'])assert.throws(()=>parseStaffRoster(row));
  const passwords=Array.from({length:10},initialStaffPassword);
  assert.equal(new Set(passwords).size,10);assert.ok(passwords.every(p=>p.length===28));
});
