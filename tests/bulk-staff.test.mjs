import test from 'node:test';
import assert from 'node:assert/strict';
import {bulkHeader,parseStaffRoster,initialStaffPassword,minimumStaffPasswordLength,staffPasswordTable,workshopPreset,workshopRoster,authLogin,normalizeUsername} from '../src/services/bulkStaff.ts';
test('standard workshop preset contains ten isolated operator stations and two nonoperator accounts',()=>{
  const rows=parseStaffRoster(workshopRoster());
  assert.deepEqual(rows,workshopPreset);
  assert.equal(rows.length,12);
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
  const passwords=Array.from({length:20},()=>initialStaffPassword());
  assert.equal(new Set(passwords).size,20);assert.ok(passwords.every(p=>/^Qa[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(p)));
});

test('privileged passwords use a longer random suffix and export excludes failures',()=>{
  assert.match(initialStaffPassword(true),/^Qa[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/);
  assert.equal(staffPasswordTable([{username:'opt-a',password:'test-only',status:'Created'},{username:'opt-b',password:'excluded',status:'Failed'}]),'Username\tInitial password\nopt-a\ttest-only');
});

test('password length policy is consistent for all account forms',()=>{
  assert.equal(minimumStaffPasswordLength(false),8);
  assert.equal(minimumStaffPasswordLength(true),12);
  assert.equal(initialStaffPassword(false).length,10);
  assert.equal(initialStaffPassword(true).length,14);
});
