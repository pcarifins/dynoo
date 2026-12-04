import test from 'node:test';
import assert from 'node:assert/strict';
import {bulkHeader,parseStaffRoster,initialStaffPassword,workshopPreset,workshopRoster,authLogin,normalizeUsername} from '../src/services/bulkStaff.ts';
test('standard workshop preset contains ten isolated operator stations and three nonoperator accounts',()=>{
  const rows=parseStaffRoster(workshopRoster());
  assert.deepEqual(rows,workshopPreset);
  assert.equal(rows.length,13);
  assert.equal(new Set(rows.filter(r=>r.role==='operator').flatMap(r=>r.stationCodes)).size,10);
  assert.ok(rows.filter(r=>r.role==='operator').every(r=>r.stationCodes.length===1));
  assert.ok(rows.filter(r=>r.role!=='operator').every(r=>!r.stationCodes.length));
  assert.equal(authLogin(' OPT-GLT-ENG '),'opt-glt-eng@dynodyn.invalid');
  assert.equal(authLogin('admin@example.test'),'admin@example.test');
});
test('roster rejects invalid roles, usernames, duplicate usernames and station scopes',()=>{
  const rows=parseStaffRoster(bulkHeader+'\nOperator A\tOpt-A\toperator\tGLT-E;D1\nSupervisor B\tspv-b\tsupervisor\t');
  assert.deepEqual(rows,[{name:'Operator A',username:'opt-a',role:'operator',stationCodes:['GLT-E','D1']},{name:'Supervisor B',username:'spv-b',role:'supervisor',stationCodes:[]}]);
  for(const row of ['A\topt-a\tadmin\t','A\topt-a\toperator\t','A\topt-a\toperator\tSPV','A\topt-a\tmonitoring\tD1','A\ta@example.test\toperator\tD1','A\topt-a\toperator\tD1\nB\tOPT-A\toperator\tD2'])assert.throws(()=>parseStaffRoster(row));
  assert.throws(()=>normalizeUsername(''));
  const passwords=Array.from({length:10},initialStaffPassword);
  assert.equal(new Set(passwords).size,10);assert.ok(passwords.every(p=>/^Qa-\d{4}-\d{4}-\d{4}$/.test(p)));
});
