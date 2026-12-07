import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const capture = process.env.DYNODYN_SCREENSHOTS;
const scratch = mkdtempSync(join(tmpdir(), 'dynodyn-browser-'));
const browserBuild = join(scratch, 'dist');
const projectId = 'demo-dynodyn-phase1';
const authOrigin = 'http://127.0.0.1:49110';
const dataOrigin = 'http://127.0.0.1:49111';
const normalOrigin = 'http://127.0.0.1:4173';
const browserOrigin = 'http://127.0.0.1:4183';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:49111');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:49110');
assert.equal(process.env.GCLOUD_PROJECT, projectId);
const password = crypto.randomUUID();
const label = crypto.randomUUID().slice(0, 8);
const orderId = 'BROWSER-' + label.toUpperCase();

Object.assign(process.env, {
  VITE_FIREBASE_API_KEY: 'AIza' + 'a'.repeat(35),
  VITE_FIREBASE_AUTH_DOMAIN: projectId + '.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_APP_ID: '1:1:web:abc123',
  VITE_FIREBASE_FIRESTORE_DATABASE_ID: '(default)',
});

await build({
  root,
  build: { outDir: browserBuild, emptyOutDir: true },
  plugins: [{
    name: 'connect local demo emulators for the browser smoke test',
    enforce: 'pre',
    transform(source, id) {
      if (id !== root + '/src/services/firebase.ts') return;
      assert(source.includes('auth: getAuth(app),'));
      return "import { connectAuthEmulator } from 'firebase/auth'; import { connectFirestoreEmulator } from 'firebase/firestore';\n" +
        source.replace("options.projectId !== 'dynodyn-staging'", "options.projectId !== 'demo-dynodyn-phase1'").replace("  return {\n    auth: getAuth(app),\n    db: databaseId === '(default)'\n      ? initializeFirestore(app, settings)\n      : initializeFirestore(app, settings, databaseId),\n  };",
          "  const auth = getAuth(app); const db = initializeFirestore(app, settings);\n" +
          "  if (options.projectId !== 'demo-dynodyn-phase1') throw new Error('Test Firebase project mismatch');\n" +
          "  connectAuthEmulator(auth, 'http://127.0.0.1:49110', {disableWarnings: true});\n" +
          "  connectFirestoreEmulator(db, '127.0.0.1', 49111);\n" +
          "  return { auth, db };");
    },
  }],
});

const normal = await preview({ root, configFile: false, preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
const instrumented = await preview({ root, configFile: false, build: { outDir: browserBuild }, preview: { host: '127.0.0.1', port: 4183, strictPort: true } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium', args: ['--no-sandbox', '--disable-background-networking'] });
const errors = [];

async function pageAt(origin) {
  const context = await browser.newContext({ viewport: { width: 1480, height: 920 }, serviceWorkers: 'block' });
  const allowed = new Set([origin, ...(origin === browserOrigin ? [authOrigin, dataOrigin] : [])]);
  await context.route('**/*', (route) => allowed.has(new URL(route.request().url()).origin) ? route.continue() : route.abort('blockedbyclient'));
  await context.routeWebSocket('**/*', (route) => route.close());
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(origin + '/');
  return { page, context };
}

async function provision(role, stationCodes = []) {
  const email = `browser-${role}-${label}-${crypto.randomUUID().slice(0,8)}@example.test`;
  const signup = await fetch(authOrigin + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(signup.status, 200, await signup.clone().text());
  const { localId } = await signup.json();
  if (role !== 'unprovisioned') {
    const response = await fetch(dataOrigin + `/v1/projects/${projectId}/databases/(default)/documents/staff?documentId=${localId}`, {
      method: 'POST',
      headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: {
        role: { stringValue: role }, active: { booleanValue: true }, displayName: { stringValue: 'Browser ' + role },
        stationCodes: { arrayValue: { values: stationCodes.map((code) => ({ stringValue: code })) } },
      } }),
    });
    assert.equal(response.status, 200, await response.text());
  }
  return { email, localId };
}

async function login(page, email) {
  await page.getByRole('heading', { name: 'Staff sign-in' }).waitFor();
  await page.getByLabel('Username or existing email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

try {
  const { page: missing } = await pageAt(normalOrigin);
  await missing.getByRole('alert').filter({ hasText: /Missing or invalid Firebase configuration/ }).waitFor();
  assert.equal(await missing.getByRole('button', { name: 'Sign in' }).count(), 0);
  console.log('PASS production build fails visibly and safely with missing Firebase configuration');

  const unprovisioned = await provision('unprovisioned');
  const admin = await provision('admin');
  const operator = await provision('operator', ['GLT-E']);
  const { page: out } = await pageAt(browserOrigin);
  const hub=out.getByRole('region',{name:'Quality Gate Hub'});
  await hub.waitFor();
  assert.equal(await out.getByRole('heading',{name:'DynoDyn',exact:true}).count(),1);
  assert.equal(await out.title(),'DynoDyn');
  assert.equal(await out.getByText('V2.1',{exact:true}).count(),0);
  assert.equal(await hub.getByRole('button').count(),12);
  const cylinder=hub.getByRole('region',{name:'Engine Test Stations'}).getByRole('button',{name:'Select TB-CYL',exact:true});
  await cylinder.click();
  assert.equal(await out.getByLabel('Username or existing email').inputValue(),'opt-tb-cyl');
  assert.equal(await out.getByLabel('Password',{exact:true}).inputValue(),'');
  assert.equal(await hub.getByRole('region',{name:'Power Train & Bench Stations'}).getByRole('button').count(),4);
  assert.equal(await hub.getByRole('region',{name:'GLT Inspection Gates'}).getByRole('button').count(),2);
  console.log('PASS Quality Gate Hub groups and username-only selection');
  await login(out, unprovisioned.email);
  await out.getByRole('alert').filter({ hasText: /no active staff profile/ }).waitFor();
  await out.getByRole('button', { name: 'Sign out' }).click();
  await out.getByRole('heading', { name: 'Staff sign-in' }).waitFor();
  console.log('PASS staff-only browser sign-in and sign-out');

  const { page: adminPage } = await pageAt(browserOrigin);
  await login(adminPage, admin.email);
  await adminPage.getByText('Connected · synced', { exact: true }).waitFor();
  await adminPage.getByText(/Report snapshot · manual refresh/).waitFor();
  const refreshReport=adminPage.getByRole('button',{name:'Refresh report',exact:true});
  await refreshReport.waitFor();
  const snapshotTime=await adminPage.getByText(/Report requested/).textContent();
  await refreshReport.click();
  await adminPage.getByText(/Report snapshot · manual refresh/).waitFor();
  assert.equal(await adminPage.getByText(/Report requested/).textContent(),snapshotTime,'immediate report refresh reuses confirmed snapshot');
  if(await adminPage.getByText('Detailed analytics',{exact:true}).count()) await adminPage.getByText('Detailed analytics',{exact:true}).click();
  await adminPage.getByRole('heading', { name: 'Lead Time and quality' }).waitFor();
  if (capture) await adminPage.screenshot({path:join(capture,'admin.png')});
  await adminPage.getByRole('button',{name:'Capacity',exact:true}).click();
  await adminPage.getByLabel('Station group').selectOption('Power Train');
  assert.equal(await adminPage.locator('.capacity-grid article').count(),4);
  for (const [width,height] of [[1920,1080],[3840,2160]]) {
    await adminPage.setViewportSize({width,height});
    await adminPage.getByRole('button',{name:'Fullscreen',exact:true}).click();
    const board=adminPage.locator('.capacity-board:fullscreen');
    await board.getByRole('button',{name:'Exit fullscreen'}).waitFor();
    assert.equal(await board.locator('article').count(),10);
    for(const [name,codes] of [
      ['GLT Inspection Gates',['GLT-E','GLT-PT']],
      ['Engine Test Stations',['D1','D2','D3','TB-CYL']],
      ['Power Train & Bench Stations',['TB1','TB2','TB3','MB']]
    ]){
      const lane=board.getByRole('region',{name,exact:true});
      assert.equal(await lane.getByRole('article').count(),codes.length);
      for(const code of codes) await lane.getByRole('article',{name:code,exact:true}).waitFor();
    }
    const positions=await board.locator('.capacity-lane').evaluateAll(nodes=>nodes.map(n=>({x:n.getBoundingClientRect().x,y:n.getBoundingClientRect().y})));
    assert.ok(positions[0].x<positions[1].x&&positions[1].x<positions[2].x);
    assert.ok(Math.abs(positions[0].y-positions[2].y)<2);

    const dims=await board.evaluate(el=>[el.scrollWidth,el.clientWidth,el.scrollHeight,el.clientHeight,window.innerWidth,window.innerHeight]);
    assert.ok(dims[0]<=dims[1] && dims[2]<=dims[3],JSON.stringify(dims));
    if(capture && width===1920) await adminPage.screenshot({path:join(capture,'tv.png')});
    await adminPage.getByRole('button',{name:'Exit fullscreen'}).click();
  }
  await adminPage.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Dashboard'}).click();
  assert.equal(await adminPage.getByRole('button',{name:'UAT Assistant'}).count(),0);
  if(await adminPage.getByText('Detailed analytics',{exact:true}).count()) await adminPage.getByText('Detailed analytics',{exact:true}).click();
  for (const width of [390, 768]) {
    await adminPage.setViewportSize({width, height: 870});
    await adminPage.getByRole('heading', { name: 'Active JO aging' }).waitFor();

    const dimensions = await adminPage.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    assert.equal(dimensions.scroll, dimensions.width, `Page overflow at ${width}px`);
  }
  await adminPage.setViewportSize({width: 1480, height: 920});
  await adminPage.getByLabel('Reporting month').fill(new Date(Date.now()+8*3600000).toISOString().slice(0,7));
  assert.equal(await adminPage.getByLabel('Trend breakdown').count(),0);
  assert.equal(await adminPage.getByRole('heading',{name:'Weekly performance first-pass yield (%)',exact:true}).count(),0);
  await adminPage.getByRole('heading',{name:'Weekly evaluation'}).waitFor();
  await adminPage.getByRole('heading',{name:'Weekly testing achievement'}).waitFor();
  console.log('PASS dashboard reporting controls and mobile/tablet layouts');
  await adminPage.getByRole('button', { name: 'JO Pipeline' }).click();
  for (const [id, expected] of [['CERT-BROWSER-FIRST', 'First-pass GOOD'], ['CERT-BROWSER-RETEST', 'GOOD after retest']]) {
    await adminPage.getByRole('button', { name: id, exact: true }).click();
    const download = adminPage.waitForEvent('download');
    await adminPage.getByRole('button', { name: 'Download PDF' }).click();
    const file = await download;
    assert.equal(file.suggestedFilename(), `DynoDyn-Testing-Certificate-${id}.pdf`);
    const path = join(scratch, id + '.pdf');
    await file.saveAs(path);
    const text = execFileSync('pdftotext', ['-layout', path, '-'], {encoding: 'utf8'});
    const metadata = execFileSync('pdfinfo', [path], {encoding: 'utf8'});
    assert(text.includes(expected) && text.includes('Final Performance measurements') &&
      text.includes('Approved engineering standard') && text.includes('WITA'));
    assert.match(metadata, /Page size:.*A4/);
    assert(Number(metadata.match(/Pages:\s+(\d+)/)[1]) >= 2);
    if (id.endsWith('RETEST')) assert(text.includes('Final retest authorization') && text.includes('Local retest verification'));
    await adminPage.getByRole('button', { name: 'Close', exact: true }).click();
  }
  await adminPage.getByRole('button', { name: 'CERT-BROWSER-LEGACY', exact: true }).click();
  await adminPage.getByRole('button', { name: 'Download PDF' }).click();
  await adminPage.getByRole('alert').filter({hasText: /Certificate unavailable.*no linked final attempt/}).waitFor();
  await adminPage.getByRole('button', { name: 'Close', exact: true }).click();
  console.log('PASS browser downloads verified first-pass and retest A4 PDFs with annex; legacy order blocked');
  await adminPage.getByRole('button', { name: 'Initialize master data' }).click();
  await adminPage.getByRole('status').filter({ hasText: /already initialized|Created .* master-data records/ }).waitFor();

  await adminPage.getByRole('button', { name: 'Admin Center' }).click();
  await adminPage.getByRole('heading', { name: 'Admin Center' }).waitFor();
  await adminPage.getByLabel('Filter master records').fill('pm-engine-hd7857-engineassy');
  await adminPage.getByRole('button', {name: /ENGINE ASSY HD785-7/}).first().waitFor();
  await adminPage.getByRole('button', { name: 'Staff and User Management' }).click();
  await adminPage.getByRole('link', { name: 'Open Firebase Authentication users' }).waitFor();
  await adminPage.getByRole('button',{name:'Load standard workshop accounts (12)'}).click();
  await adminPage.getByText('12 valid rows · Review before creating').waitFor();
  await adminPage.getByLabel('Paste staff roster').fill('OPT GLT Eng\topt-glt-eng\toperator\tGLT-E');
  await adminPage.getByRole('button',{name:'Validate roster',exact:true}).click();
  adminPage.once('dialog',d=>d.accept());
  await adminPage.getByRole('button',{name:'Create 1 staff accounts',exact:true}).click();
  await adminPage.getByText('1 created · 0 failed',{exact:true}).waitFor();
  await adminPage.getByRole('button',{name:'Show all passwords',exact:true}).click();
  const initialPassword=await adminPage.locator('code.select-all').textContent();
  assert.match(initialPassword??'',/^Qa[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/);
  assert.equal(await adminPage.getByRole('button',{name:'Copy all credentials',exact:true}).count(),1);
  await adminPage.getByRole('button',{name:'Hide all passwords',exact:true}).click();
  assert.equal(await adminPage.locator('code.select-all').count(),0);
  await adminPage.getByRole('button',{name:'Change initial password',exact:true}).click();
  const edited='Qa'+crypto.randomUUID().replaceAll('-','').slice(0,6);
  await adminPage.getByLabel('New initial password',{exact:true}).fill(edited);
  await adminPage.getByLabel('Confirm initial password',{exact:true}).fill(edited);
  await adminPage.getByRole('button',{name:'Save initial password',exact:true}).click();
  await adminPage.getByRole('button',{name:'Save initial password',exact:true}).waitFor({state:'hidden'});
  await adminPage.getByRole('button',{name:'Show all passwords',exact:true}).click();
  const stationPassword=await adminPage.locator('code.select-all').textContent();
  assert.equal(stationPassword,edited);
  const {page:stationUser}=await pageAt(browserOrigin);
  await stationUser.getByLabel('Username or existing email').fill('opt-glt-eng');
  await stationUser.getByLabel('Password',{exact:true}).fill(stationPassword);
  await stationUser.getByRole('button',{name:'Sign in',exact:true}).click();
  await stationUser.getByText('Connected · synced',{exact:true}).waitFor();
  await stationUser.getByText('operator account',{exact:true}).click();
  await stationUser.getByRole('button',{name:'Change password',exact:true}).click();
  await stationUser.getByLabel('Current password',{exact:true}).fill(stationPassword);
  await stationUser.getByRole('button',{name:'Generate easy-to-type password',exact:true}).click();
  const rotated=await stationUser.getByLabel('New password',{exact:true}).inputValue();
  assert.notEqual(rotated,stationPassword);
  await stationUser.getByRole('button',{name:'Update password',exact:true}).click();
  await stationUser.getByText('Password changed. Use your new password on every device.',{exact:true}).waitFor();
  const {page:rotatedUser}=await pageAt(browserOrigin);
  await rotatedUser.getByLabel('Username or existing email').fill('opt-glt-eng');
  await rotatedUser.getByLabel('Password',{exact:true}).fill(rotated);
  await rotatedUser.getByRole('button',{name:'Sign in',exact:true}).click();
  await rotatedUser.getByText('Connected · synced',{exact:true}).waitFor();
  console.log('PASS workstation preset, bulk username provisioning, password rotation and username sign-in from another device');
  console.log('PASS Admin Center shows imported products and console staff management');
  const { page: operatorPage, context: operatorContext } = await pageAt(browserOrigin);
  await login(operatorPage, operator.email);
  await operatorPage.getByText('Connected · synced', { exact: true }).waitFor();
  assert.equal(await operatorPage.locator('header').getByText('DynoDyn',{exact:true}).count(),1);
  assert.equal(await operatorPage.getByText('V2.1',{exact:true}).count(),0);
  const toggle=operatorPage.getByRole('button',{name:'Switch to Carbon Black',exact:true});
  await toggle.click();
  await operatorPage.locator('[data-dynodyn-theme="carbon"]').waitFor();
  assert.equal(await operatorPage.locator('[data-dynodyn-theme="carbon"]').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(8, 11, 13)');
  await operatorPage.reload();
  await operatorPage.getByText('Connected · synced',{exact:true}).waitFor();
  await operatorPage.locator('[data-dynodyn-theme="carbon"]').waitFor();
  await operatorPage.getByRole('button',{name:'Switch to Classic Navy',exact:true}).click();
  await operatorPage.locator('[data-dynodyn-theme="classic"]').waitFor();
  console.log('PASS optional Carbon Black theme persists locally and restores Classic Navy');

  assert.equal(await operatorPage.getByRole('button', { name: 'Initialize master data' }).count(), 0);

  await operatorPage.getByRole('button', { name: 'JO Pipeline' }).click();
  const openOrder = operatorPage.getByRole('button', { name: /receive|new/i }).first();
  await openOrder.click();
  await operatorPage.getByRole('heading', { name: 'Receive Job Order' }).waitFor();
  await operatorPage.getByLabel('Unit Model',{exact:true}).selectOption('HD785-7');
  await operatorPage.getByLabel('Product Master',{exact:true}).selectOption('pm-engine-hd7857-engineassy');
  await operatorPage.getByPlaceholder(/241000/).fill(orderId);
  await operatorPage.getByPlaceholder('e.g. SAA12V140E-3-10842').fill('BROWSER-SERIAL-1');
  await operatorPage.getByLabel('Finish Assembly (WITA)').fill('2020-01-01T14:35');
  await operatorPage.getByRole('button', { name: 'Register Job Order' }).click();
  await operatorPage.getByRole('button', { name: orderId, exact: true }).waitFor();

  await adminPage.getByRole('button', { name: 'JO Pipeline' }).click();
  await adminPage.getByRole('button', { name: orderId, exact: true }).waitFor();
  const pipelineDownload=adminPage.waitForEvent('download');
  await adminPage.getByRole('button',{name:/Download CSV/}).click();
  assert.equal((await pipelineDownload).suggestedFilename(),'DynoDyn-JO-Pipeline.csv');
  await operatorPage.getByRole('row').filter({ hasText: orderId }).getByText('In GLT', { exact: true }).click();
  await operatorPage.getByRole('button', { name: 'Start GLT', exact: true }).click();
  await operatorPage.getByText(/Process elapsed · \d{2}:\d{2}:\d{2}/).waitFor();
  const { page: secondOperator } = await pageAt(browserOrigin);
  await login(secondOperator, operator.email);
  await secondOperator.getByText('Connected · synced', { exact: true }).waitFor();
  await secondOperator.getByRole('button', { name: 'JO Pipeline' }).click();
  await secondOperator.getByRole('row').filter({ hasText: orderId }).getByText('In GLT', { exact: true }).click();
  await secondOperator.getByText(/Process elapsed · \d{2}:\d{2}:\d{2}/).waitFor();
  assert.equal(await secondOperator.getByRole('button', { name: 'Start GLT', exact: true }).count(), 0);
  await operatorPage.reload();
  await operatorPage.getByText('Connected · synced', { exact: true }).waitFor();
  await operatorPage.getByRole('button', { name: 'JO Pipeline' }).click();
  await operatorPage.getByRole('row').filter({ hasText: orderId }).getByText('In GLT', { exact: true }).click();
  await operatorPage.getByText(/Process elapsed · \d{2}:\d{2}:\d{2}/).waitFor();
  console.log('PASS server-aligned GLT timer restored after reload and on a second signed-in device');
  const digital = operatorPage.getByRole('dialog');
  await digital.getByText(/template r1 · standard r2/).waitFor();
  await digital.getByText(/Required checks/).waitFor();
  const fields = digital.locator('[role="group"]');
  assert.ok(await fields.count()>0);
  for(let index=0;index<await fields.count();index++)await fields.nth(index).getByRole('button',{name:'GOOD',exact:true}).click();
  await digital.getByText('Judgment · GOOD').waitFor();
  await digital.getByLabel('Observation').fill('Autosave recovery check');
  await digital.getByRole('button',{name:'Close',exact:true}).click();
  await operatorPage.reload();
  await operatorPage.getByText('Connected · synced',{exact:true}).waitFor();
  await operatorPage.getByRole('region',{name:'Active GLT'}).getByText(orderId,{exact:true}).locator('../..').getByRole('button',{name:'Continue testing',exact:true}).click();
  await digital.getByText('Draft restored',{exact:true}).waitFor();
  assert.equal(await digital.getByLabel('Observation').inputValue(),'Autosave recovery check');
  await digital.getByText('Judgment · GOOD').waitFor();
  operatorPage.once('dialog',d=>d.accept());
  await digital.getByRole('button', { name: 'Submit GOOD',exact:true }).click();
  console.log('PASS product-selected GLT evaluates and submits the pinned digital checksheet');
  await adminPage.getByRole('row').filter({ hasText: orderId }).getByText('In Performance', { exact: true }).waitFor();
  await adminPage.getByRole('button', { name: 'Allocation' }).click();
  const approvalPath=dataOrigin+'/v1/projects/'+projectId+'/databases/(default)/documents/roomApprovals';
  const approvalId='pm-engine-hd7857-engineassy';
  const approvalHeaders={Authorization:'Bearer owner','Content-Type':'application/json'};
  const existingApproval=await fetch(approvalPath+'/'+approvalId,{headers:approvalHeaders});
  if(existingApproval.status===404){
    const created=await fetch(approvalPath+'?documentId='+approvalId,{method:'POST',headers:approvalHeaders,body:JSON.stringify({fields:{productId:{stringValue:approvalId},stationCodes:{arrayValue:{values:[{stringValue:'D1'}]}}}})});
    assert.ok(created.ok,await created.text());
  }else{
    assert.ok(existingApproval.ok,await existingApproval.clone().text());
    const existing=await existingApproval.json();
    const codes=existing.fields?.stationCodes?.arrayValue?.values?.map(v=>v.stringValue)??[];
    assert.ok(codes.includes('D1'),'Seeded engine room approval must include D1');
  }
  const stationSelect = adminPage.getByRole('combobox', { name: `Workstation for ${orderId}` });
  await stationSelect.locator('option[value="D1"]').waitFor({state:'attached'});
  await stationSelect.selectOption('D1');
  await adminPage.getByLabel('Queue for '+orderId,{exact:true}).waitFor();
  const assign=stationSelect.locator('..').getByRole('button',{name:'Assign',exact:true});if(await assign.isEnabled())await assign.click();
  await stationSelect.locator('../../..').getByText('HD785-7 · Dyno 1', { exact: true }).waitFor();
  const qm=await provision('qaMaster');
  const {page:qmPage}=await pageAt(browserOrigin);
  await login(qmPage,qm.email);
  await qmPage.getByText('Connected · synced',{exact:true}).waitFor();
  const qmNav=qmPage.getByRole('navigation',{name:'Master data'});
  await qmNav.waitFor();
  assert.deepEqual(await qmNav.getByRole('button').allTextContents(),['Product Master','Checksheet','Assembler Master']);
  await qmNav.getByRole('button',{name:'Checksheet',exact:true}).click();
  const manager=qmPage.getByRole('region',{name:'Checksheet management'});
  await manager.getByLabel('Product / Unit Model').selectOption('pm-engine-hd7857-engineassy');
  await manager.getByRole('heading',{name:'Inspection items & engineering limits'}).waitFor();
  await manager.getByRole('button',{name:'Dyno & TB',exact:true}).click();
  await manager.getByLabel('Product / Unit Model').selectOption('pm-engine-hd7857-engineassy');
  await manager.getByRole('heading',{name:'Inspection items & engineering limits'}).waitFor();
  await manager.getByRole('heading',{name:'Edit checksheet',exact:true}).waitFor();
  await manager.getByRole('button',{name:'Edit acceptance limits',exact:true}).click();
  await qmPage.getByRole('heading',{name:'Engineering standard details',exact:true}).waitFor();
  await qmPage.getByLabel('Standard profile name',{exact:true}).waitFor();
  assert.equal(await qmPage.getByLabel('Record fields (JSON)',{exact:true}).count(),0);
  await qmPage.getByLabel('Notes',{exact:true}).fill('Browser regression draft review');
  await qmPage.getByRole('button',{name:'Save draft',exact:true}).click();
  await qmPage.getByRole('status').filter({hasText:'Draft saved.'}).waitFor();
  await manager.getByRole('button',{name:'Edit acceptance limits',exact:true}).click();
  assert.equal(await qmPage.getByRole('textbox',{name:'Notes',exact:true}).inputValue(),'Browser regression draft review');
  await qmPage.getByRole('button',{name:'Cancel',exact:true}).click();
  await manager.getByRole('button',{name:'Edit inspection items',exact:true}).click();
  await qmPage.getByRole('heading',{name:'Checksheet details',exact:true}).waitFor();
  assert.ok(await qmPage.getByLabel('Inspection item',{exact:true}).count()>0);
  await qmPage.getByRole('button',{name:'Cancel',exact:true}).click();
  await qmNav.getByRole('button',{name:'Product Master',exact:true}).click();
  await qmPage.getByLabel('Filter master records').fill('pm-engine-hd7857-engineassy');
  await qmPage.getByRole('button',{name:/ENGINE ASSY HD785-7/}).first().click();
  await qmPage.getByRole('heading',{name:'Product details',exact:true}).waitFor();
  assert.equal(await qmPage.getByLabel('Unit model',{exact:true}).inputValue(),'HD785-7');
  assert.equal(await qmPage.getByLabel('Record fields (JSON)',{exact:true}).count(),0);
  await qmPage.getByRole('button',{name:'Save draft',exact:true}).click();
  await qmPage.getByRole('status').filter({hasText:'Draft saved.'}).waitFor();
  assert.deepEqual(await qmNav.getByRole('button').allTextContents(),['Product Master','Checksheet','Assembler Master']);
  console.log('PASS QA Master three-category navigation, GLT and Dyno & TB linked standards and contextual editing');
  await qmPage.getByRole('button',{name:'Capacity',exact:true}).click();
  await qmPage.locator('.capacity-grid').waitFor();
  assert.equal(await qmPage.locator('.capacity-grid article').count(),10);
  await qmPage.getByText('qaMaster account',{exact:true}).click();
  await qmPage.getByRole('button',{name:'Administration',exact:true}).click();
  await qmPage.getByRole('heading',{name:'Provision workstation / role account'}).waitFor();
  await qmPage.getByRole('button',{name:'Load standard workshop accounts (11)',exact:true}).click();
  await qmPage.getByText('11 valid rows · Review before creating').waitFor();
  await qmPage.getByRole('heading',{name:'Workstation and role accounts'}).waitFor();
  const staffRow=qmPage.locator('div.rounded-lg.bg-white.border').filter({has:qmPage.getByText('OPT GLT Eng',{exact:true})}).filter({has:qmPage.getByRole('button',{name:'Edit account',exact:true})}).first();
  await staffRow.getByRole('button',{name:'Edit account',exact:true}).click();
  await staffRow.getByLabel('Edit account label').fill('OPT GLT Eng updated');
  await staffRow.getByRole('button',{name:'Save account',exact:true}).click();
  await qmPage.getByText('Account profile updated; UID retained.',{exact:true}).waitFor();
  await qmPage.getByText('OPT GLT Eng updated',{exact:true}).waitFor();
  console.log('PASS QA Master integrated monitoring and administrative workspace with limited roster');

  const supervisor=await provision('supervisor');
  const {page:supervisorPage}=await pageAt(browserOrigin);
  await login(supervisorPage,supervisor.email);
  await supervisorPage.getByText('Connected · synced',{exact:true}).waitFor();
  const supervisorNav=supervisorPage.getByRole('navigation',{name:'Workspace'});
  assert.deepEqual(await supervisorNav.getByRole('button').allTextContents(),['Dashboard','Allocation','JO Pipeline','Analytics']);
  const spvWorkspace=supervisorPage.getByRole('region',{name:'Supervisor workspace'});
  await spvWorkspace.waitFor();
  assert.equal(await spvWorkspace.getByRole('article').count(),10);
  await spvWorkspace.getByRole('button',{name:/Pending MRI/}).click();
  await supervisorPage.getByRole('heading',{name:'Retest authorization'}).waitFor();
  await supervisorPage.getByRole('button',{name:'Workstation allocation',exact:true}).click();
  assert.equal(await supervisorPage.getByRole('button',{name:/SLA working hours/i}).count(),0);
  await supervisorPage.getByRole('combobox',{name:'Workstation for '+orderId}).waitFor();
  await supervisorPage.getByLabel('Queue for '+orderId,{exact:true}).waitFor();
  await supervisorPage.getByRole('button',{name:'AI suggestion',exact:true}).click();
  await supervisorPage.getByText('Dispatch suggestion',{exact:true}).waitFor();
  const room=supervisorPage.getByRole('combobox',{name:'Workstation for '+orderId});
  const card=room.locator('../..');
  await card.getByLabel('Show other eligible workstations (manual exception)').check();
  await room.locator('option[value="D2"]').waitFor({state:'attached'});
  await room.selectOption('D2');await card.getByLabel('Exception reason for '+orderId).fill('Verified dyno fixture and capacity');
  supervisorPage.once('dialog',d=>d.accept());await card.getByRole('button',{name:'Assign',exact:true}).click();
  await supervisorPage.getByText(/Manual exception: Verified dyno fixture and capacity/).waitFor();
  await room.selectOption('D1');await card.getByRole('button',{name:'Assign',exact:true}).click();
  await supervisorPage.getByText(/Manual exception: Verified dyno fixture and capacity/).waitFor({state:'hidden'});
  await supervisorNav.getByRole('button',{name:'JO Pipeline',exact:true}).click();
  await supervisorPage.getByRole('button',{name:orderId,exact:true}).click();
  const history=supervisorPage.getByRole('dialog');
  await history.locator('summary').filter({hasText:/GLT #1/}).click();
  supervisorPage.once('dialog',d=>d.accept());await history.getByRole('button',{name:'Approve inspection record',exact:true}).click();
  await history.getByText(/SPV review: Approved/).waitFor();
  const inspectionDownload=supervisorPage.waitForEvent('download');await history.getByRole('button',{name:'Download inspection record',exact:true}).click();
  const inspectionFile=await inspectionDownload;const inspectionPath=join(scratch,'inspection-record.pdf');await inspectionFile.saveAs(inspectionPath);
  const inspectionText=execFileSync('pdftotext',['-layout',inspectionPath,'-'],{encoding:'utf8'});
  assert(inspectionText.includes('HASIL UJI INSPEKSI PRODUK')&&inspectionText.includes('SYSTEM SUBMITTED')&&inspectionText.includes('SYSTEM APPROVED'));
  assert.match(execFileSync('pdfinfo',[inspectionPath],{encoding:'utf8'}),/Page size:.*A4/);
  await history.getByRole('button',{name:'Close',exact:true}).click();
  await supervisorNav.getByRole('button',{name:'Analytics',exact:true}).click();
  await supervisorPage.getByRole('heading',{name:'Monthly Performance'}).waitFor();
  await supervisorPage.getByRole('button',{name:'AI Summary',exact:true}).click();
  await supervisorPage.getByRole('heading',{name:'AI Summary · selected month and filters'}).waitFor();
  await supervisorNav.getByRole('button',{name:'Dashboard',exact:true}).click();
  await spvWorkspace.waitFor();
  await spvWorkspace.getByRole('button',{name:'Live Capacity / Fullscreen'}).click();
  await supervisorPage.getByRole('heading',{name:'DynoDyn | LIVE TESTING CAPACITY'}).waitFor();
  await supervisorPage.getByRole('region',{name:'Monthly testing output'}).waitFor();
  assert.equal(await supervisorPage.getByText('Received today',{exact:true}).count(),0);
  await supervisorPage.getByRole('button',{name:'Switch to light mode'}).click();
  await supervisorPage.locator('.capacity-board.capacity-light').waitFor();
  await supervisorPage.getByRole('button',{name:'Switch to dark mode'}).click();
  console.log('PASS supervisor four-menu navigation, realtime 10 stations, retest integration, analytics and capacity');
  const dyno=await provision('operator',['D1']);
  const {page:dynoPage}=await pageAt(browserOrigin);
  await login(dynoPage,dyno.email);
  await dynoPage.getByText('Connected · synced',{exact:true}).waitFor();
  const workbench=dynoPage.getByRole('region',{name:'Performance workspace'});
  await workbench.waitFor();
  assert.equal(await dynoPage.getByRole('navigation',{name:'Workspace'}).getByRole('button').count(),2);
  assert.equal(await workbench.getByRole('button',{name:'Receive JO',exact:true}).count(),0);
  await workbench.getByRole('button',{name:'+ Receive Retest',exact:true}).waitFor();
  const assigned=workbench.getByRole('region',{name:'Assigned queue'});
  await assigned.getByText(orderId,{exact:true}).waitFor();
  await assigned.getByText(orderId,{exact:true}).locator('../..').getByRole('button',{name:'Start Testing',exact:true}).click();
  await dynoPage.getByRole('dialog').getByText(/Process elapsed/).waitFor();
  await dynoPage.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  await workbench.getByRole('region',{name:'Active performance test'}).getByText(orderId,{exact:true}).waitFor();
  await dynoPage.reload();
  await dynoPage.getByText('Connected · synced',{exact:true}).waitFor();
  await workbench.getByRole('region',{name:'Active performance test'}).getByRole('button',{name:'Continue testing',exact:true}).click();
  await dynoPage.getByRole('dialog').getByText(/Process elapsed/).waitFor();
  await dynoPage.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  const otherDyno=await provision('operator',['D2']);
  const {page:otherDynoPage}=await pageAt(browserOrigin);
  await login(otherDynoPage,otherDyno.email);
  await otherDynoPage.getByText('Connected · synced',{exact:true}).waitFor();
  const otherWorkbench=otherDynoPage.getByRole('region',{name:'Performance workspace'});
  await otherWorkbench.waitFor();
  assert.equal(await otherWorkbench.getByText(orderId,{exact:true}).count(),0);
  const cylinderOperator=await provision('operator',['TB-CYL']);
  const {page:cylinderPage}=await pageAt(browserOrigin);
  await login(cylinderPage,cylinderOperator.email);
  await cylinderPage.getByText('Connected · synced',{exact:true}).waitFor();
  await cylinderPage.getByRole('region',{name:'Performance workspace'}).getByRole('button',{name:'Receive JO',exact:true}).waitFor();
  console.log('PASS performance workbench assigned queue, start and resume, station isolation and TB-CYL direct receive visibility');
  await operatorPage.getByRole('button', { name: 'JO Pipeline' }).click();
  await operatorPage.getByRole('button', { name: orderId, exact: true }).click();
  await operatorPage.getByText(/GLT #1 · GOOD/).waitFor();
  await operatorPage.getByRole('button', { name: 'Close', exact: true }).click();
  await operatorContext.setOffline(true);
  await operatorPage.getByText('Offline', { exact: true }).waitFor();
  await operatorContext.setOffline(false);
  await operatorPage.getByText('Connected · synced', { exact: true }).waitFor();
  console.log('PASS two browser contexts see JO receiving, GLT, supervisor assignment, saved GLT history and reconnect');

  const revoked = await fetch(dataOrigin + `/v1/projects/${projectId}/databases/(default)/documents/staff/${operator.localId}?updateMask.fieldPaths=active`, {
    method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { active: { booleanValue: false } } }),
  });
  assert.equal(revoked.status, 200, await revoked.text());
  await operatorPage.getByRole('alert').filter({ hasText: /no active staff profile/ }).waitFor();
  assert.deepEqual(errors, []);
  console.log('PASS disabling staff access closes the active browser workspace');
} finally {
  await browser.close();
  await Promise.all([normal.close(), instrumented.close()]);
  rmSync(scratch, {recursive:true,force:true});
}
