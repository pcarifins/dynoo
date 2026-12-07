import { pinHarness } from './pin-emulator.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { build, preview } from 'vite';

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
const scratch = mkdtempSync(join(tmpdir(), 'dynodyn-browser-'));
const browserBuild = join(scratch, 'dist');
const projectId = 'dynodyn-staging';
const authOrigin = 'http://127.0.0.1:49110';
const dataOrigin = 'http://127.0.0.1:49111';
const browserOrigin = 'http://127.0.0.1:4183';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:49111');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:49110');
assert.equal(process.env.GCLOUD_PROJECT, projectId);

Object.assign(process.env, {
  VITE_DYNODYN_MANUAL_ACCESS: 'true', VITE_FIRESTORE_FORCE_LONG_POLLING: 'true',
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
      if (id === root + '/src/services/deployment.ts') return source.replace('https://dynodyn-staging.pages.dev', browserOrigin);
      if (id !== root + '/src/services/firebase.ts') return;
      assert(source.includes('auth: getAuth(app),'));
      return "import { connectAuthEmulator } from 'firebase/auth'; import { connectFirestoreEmulator } from 'firebase/firestore';\n" +
        source.replace("  return {\n    auth: getAuth(app),\n    db: databaseId === '(default)'\n      ? initializeFirestore(app, settings)\n      : initializeFirestore(app, settings, databaseId),\n  };",
          "  const auth = getAuth(app); const db = initializeFirestore(app, settings);\n" +
          "  if (options.projectId !== 'dynodyn-staging') throw new Error('Test Firebase project mismatch');\n" +
          "  connectAuthEmulator(auth, 'http://127.0.0.1:49110', {disableWarnings: true});\n" +
          "  connectFirestoreEmulator(db, '127.0.0.1', 49111);\n" +
          "  return { auth, db };");
    },
  }],
});

const server = await preview({ root, configFile:false, build:{outDir:browserBuild}, preview:{host:'127.0.0.1',port:4183,strictPort:true} });
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || '/usr/bin/chromium',args:['--no-sandbox']});
async function write(path, fields) {
  const response = await fetch(dataOrigin + '/v1/projects/dynodyn-staging/databases/(default)/documents/' + path, {
    method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields})});
  assert.ok(response.ok, await response.text());
}
try {
  let outage = false;
  const context = await browser.newContext({ serviceWorkers:'block' });
  await context.route('**/*',route=>{
    const origin=new URL(route.request().url()).origin;
    return [authOrigin,browserOrigin,dataOrigin].includes(origin) && !(outage && origin===dataOrigin) ? route.continue() : route.abort();
  });
  const page=await context.newPage();
  await write('systemConfig/manualAccess',{enabled:{booleanValue:true}});
  await page.goto(browserOrigin);
  await page.getByRole('button',{name:'Request staging device access'}).click();
  const uid=await page.locator('code').innerText();
  assert.equal(await page.getByRole('button',{name:'JO Pipeline'}).count(),0);
  await write('staff/'+uid,{manualOnly:{booleanValue:true},active:{booleanValue:true},displayName:{stringValue:'Test device'},
    role:{stringValue:'supervisor'},stationCodes:{arrayValue:{}},expiresAt:{timestampValue:new Date(Date.now()+3600000).toISOString()}});
  await page.getByText('Connected · synced',{exact:true}).waitFor();
  if(process.env.DYNODYN_SCREENSHOTS){await page.setViewportSize({width:820,height:1180});await page.screenshot({path:join(process.env.DYNODYN_SCREENSHOTS,'supervisor.png')});}
  assert.equal(await page.getByText('Staging · parallel workshop trial',{exact:true}).count(),0);
  await page.getByRole('button',{name:'JO Pipeline'}).click();
  await page.getByRole('button',{name:'TEST-PHASE7',exact:true}).waitFor();
  await write('catalogProducts/pm-engine-hd7857-engineassy',{id:{stringValue:'pm-engine-hd7857-engineassy'},
    active:{booleanValue:true},group:{stringValue:'Engine'},compGroup:{stringValue:'Engine'},
    unitModel:{stringValue:'HD785-7'},component:{stringValue:'ENGINE ASSY'}});
  await write('systemConfig/coreTrial',{enabled:{booleanValue:true}});
  await write('staff/'+uid,{manualOnly:{booleanValue:true},active:{booleanValue:true},displayName:{stringValue:'GLT device'},
    role:{stringValue:'operator'},stationCodes:{arrayValue:{values:[{stringValue:'GLT-E'}]}},expiresAt:{timestampValue:new Date(Date.now()+3600000).toISOString()}});
  await page.getByRole('heading',{name:/GLT Engine Gate.*GLT-E/}).waitFor();
  await page.getByRole('button',{name:'JO Pipeline'}).click();
  await page.getByRole('button',{name:/receive|new/i}).first().click();
  await page.getByPlaceholder(/241000/).fill('WORKSHOP-UI');
  await page.getByLabel('Unit Model',{exact:true}).selectOption('HD785-7');
  await page.getByLabel('Product Master',{exact:true}).selectOption('pm-engine-hd7857-engineassy');
  await page.getByLabel('Finish Assembly (WITA)').fill('2020-01-01T14:35');
  await page.getByRole('button',{name:'Register Job Order'}).click();
  await page.getByRole('button',{name:'WORKSHOP-UI',exact:true}).waitFor();
  await page.getByRole('button',{name:'GLT Workspace'}).click();
  assert.equal(await page.getByLabel('Authorized workstation').count(),0);
  const queue=page.getByRole('region',{name:'Waiting queue'});
  await queue.getByText('WORKSHOP-UI',{exact:true}).waitFor();
  await queue.getByText('WORKSHOP-UI',{exact:true}).locator('../..').getByRole('button',{name:'Start GLT'}).click();
  await page.getByRole('heading',{name:'Checking points',exact:true}).waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.getByRole('button',{name:'GLT Workspace'}).click();
  if(process.env.DYNODYN_SCREENSHOTS){await page.setViewportSize({width:390,height:844});await page.screenshot({path:join(process.env.DYNODYN_SCREENSHOTS,'operator.png')});}
  await page.getByRole('region',{name:'Active GLT'}).getByText('WORKSHOP-UI',{exact:true}).waitFor();
  await page.getByRole('region',{name:'Active GLT'}).getByRole('button',{name:'Continue testing'}).click();
  const run=page.getByRole('dialog');
  await run.getByRole('heading',{name:'Checking points',exact:true}).waitFor();
  await run.getByText('Loading checksheet…').waitFor({state:'hidden'});
  await run.locator('[role="group"], input[type="checkbox"]').first().waitFor();
  const choices=run.locator('[role="group"]');
  for(let i=0;i<await choices.count();i++)await choices.nth(i).getByRole('button',{name:'GOOD',exact:true}).click();
  const paper=run.getByLabel('Approved paper checksheet completed');if(await paper.count())await paper.check();
  page.once('dialog',dialog=>dialog.accept());
  await page.getByRole('button',{name:'Finish GOOD',exact:true}).click();
  await page.getByRole('dialog').waitFor({state:'hidden'});
  await page.getByRole('region',{name:'GLT workspace'}).waitFor();
  assert.equal(await page.getByRole('region',{name:'Active GLT'}).getByText('WORKSHOP-UI',{exact:true}).count(),0);
  console.log('PASS GLT workspace returns after submit and clears the active inspection');
  console.log('PASS authorized device receives ordinary JO and completes manual GLT without measurements or a serial number');
  outage=true;
  await page.reload();
  await page.getByRole('alert').filter({hasText:'Firestore did not respond'}).waitFor({timeout:50000});
  outage=false;
  await page.getByRole('button',{name:'Reconnect',exact:true}).click();
  await page.getByText('Connected · synced',{exact:true}).waitFor();
  await write('systemConfig/manualAccess',{enabled:{booleanValue:false}});
  await page.locator('code').waitFor();
  assert.equal(await page.locator('code').innerText(),uid);
  assert.equal(await page.getByRole('button',{name:'JO Pipeline'}).count(),0);
  console.log('PASS staging device registration, explicit UID grant, scoped history, persistent session, bounded outage recovery and live revocation');
  await page.getByRole('button',{name:'Sign out',exact:true}).click();
  const harness=await pinHarness();
  await context.route('**/api/pin',async route=>{
    const response=await harness.invoke(route.request().postDataJSON());
    await route.fulfill({status:response.status,contentType:'application/json',body:await response.text()});
  });
  await page.getByRole('button',{name:'Legacy workshop PIN sign-in'}).click();
  await page.getByRole('button',{name:'monitoring',exact:true}).click();
  await page.getByLabel('Role PIN').fill(harness.env.PIN_MONITORING);
  await page.getByRole('button',{name:'Enter Workspace'}).click();
  await page.getByText('Connected · synced',{exact:true}).waitFor();
  await page.reload();
  await page.getByText('Connected · synced',{exact:true}).waitFor();
  await page.setViewportSize({width:1024,height:768});
  if(process.env.DYNODYN_SCREENSHOTS) await page.screenshot({path:join(process.env.DYNODYN_SCREENSHOTS,'monitoring.png')});
  await page.getByRole('button',{name:'JO Pipeline'}).click();
  assert.equal(await page.getByRole('button',{name:/receive new/i}).count(),0);
  const account=await page.locator('details').filter({hasText:'monitoring account'}).textContent();
  const pinId=account.match(/Shared monitoring · ([A-Za-z0-9_-]+)/)[1];
  const record=await (await fetch(harness.base+'/staff/'+pinId,{headers:{Authorization:'Bearer owner'}})).json();
  // Confirm the browser has received the shortened grant before interrupting its transport.
  // A server write alone does not guarantee that the staff snapshot has reached this browser.
  const expiryMarker='Shared monitoring expiry regression';
  await page.getByRole('button',{name:'Capacity',exact:true}).click();
  await page.locator('.capacity-board header strong').filter({hasText:/[0-9]:/}).waitFor();
  await page.getByText('monitoring account',{exact:true}).click();
  await harness.write('staff/'+pinId,{...record.fields,displayName:{stringValue:expiryMarker},expiresAt:{timestampValue:new Date(Date.now()+22000).toISOString()}});
  await page.getByText(expiryMarker+' · monitoring',{exact:true}).waitFor({timeout:10000});
  await page.getByText('Offline view ready',{exact:true}).waitFor();
  await context.setOffline(true);
  await page.getByText('STALE DATA · Read only',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:/receive|allocate|finish|start testing|retest/i}).count(),0);
  if(process.env.DYNODYN_SCREENSHOTS) await page.screenshot({path:join(process.env.DYNODYN_SCREENSHOTS,'offline.png')});
  await page.getByText('STALE DATA · Read only',{exact:true}).waitFor({state:'hidden',timeout:26000});
  assert.equal(await page.locator('.capacity-board').count(),0);
  await harness.write('staff/'+pinId,record.fields);
  await context.setOffline(false);
  await page.getByText('Connected · synced',{exact:true}).waitFor();
  await harness.write('systemConfig/pinAccess',{...harness.fields,enabled:{booleanValue:false}});
  await page.getByText(/PIN access is closed/).waitFor();
  console.log('PASS PIN entry, automatic browser grant, read-only monitoring, reload and global revocation');
} finally {await browser.close(); await server.close(); rmSync(scratch,{recursive:true,force:true});}
