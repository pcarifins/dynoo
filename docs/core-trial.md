# Parallel workshop trial

Manual workshop recording remains official. Staging Firestore owns the digital trial record. Every ordinary JO appears in the same dashboard, including historical TEST- orders. UAT- is reserved. In the trial form a selected product supplies the component, group and model. Operators may also use the existing reception fields without preparing a catalog. Each Core Trial order and each of its immutable attempts carries inspectionMode = manual. NG requires an observation and supervisor corrective action before retest. Only digital evidence can qualify for a measurement certificate.

## Deploy to staging

1. Confirm the Firebase project is **dynodyn-staging**, database **(default)**. Have an authorized IAM operator publish [the complete rules](../firestore.rules). Compare [the indexes](../firestore.indexes.json) in Console and create missing indexes. Wait for Enabled and exercise history and period queries with both device and named staff accounts. Keep hosted indexes.
2. Keep Email/Password enabled and enable Anonymous. Add dynodyn-staging.pages.dev to authorized domains. In Firestore Data set boolean **enabled = true** in both **systemConfig/coreTrial** and **systemConfig/manualAccess**. The former authorizes manual receiving. The latter gates anonymous device grants. Console IAM manages these switches. Existing checksheets can keep their setting.
3. On Cloudflare Pages dynodyn-staging, use **develop**, repository root, no preset, Node 24, Bun 1.4.5, build command `bun install --frozen-lockfile && bun run lint && bun run build`, output **dist**. Use registered staging values for VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN and VITE_FIREBASE_APP_ID. Set VITE_FIREBASE_PROJECT_ID=dynodyn-staging and VITE_FIREBASE_FIRESTORE_DATABASE_ID=(default). Set VITE_DYNODYN_MANUAL_ACCESS=true for passwordless enrollment and VITE_FIRESTORE_FORCE_LONG_POLLING=true for the affected network. Neither optional switch grants database access. Deploy only after rules and indexes are ready. A normal push to a connected develop branch can trigger Pages automatically. This consolidation commit uses the Cloudflare [CF-Pages-Skip] prefix to hold deployment. Once the Firebase prerequisites are verified, an authorized release owner can push an empty release commit on develop with a normal message to trigger the configured Git integration.
4. Verify available compatible workstations GLT-E, GLT-PT, D1 and TB1. If absent use the named administrator's **Initialize master data** action, which creates missing definitions and leaves existing records intact. Core Trial needs no template publication or engineering approval.
5. On each browser request staging device access. Verify its UID in Firebase Authentication. In Console create **staff/{uid}** with boolean **active=true**, boolean **manualOnly=true**, a displayName string, **expiresAt** as a future Firestore timestamp, and role and stationCodes as below. Wait for server-confirmed access. Named QA and administrators retain their existing email/password accounts.

| Device | role (string) | stationCodes (array of strings) |
| --- | --- | --- |
| Laptop for dispatch and retests | supervisor | [] |
| Engine and Dyno operator | operator | GLT-E, D1 |
| Power Train and Bench operator | operator | GLT-PT, TB1 |
| Phone monitor | supervisor | [] |

The monitor role also has dispatch privileges. Use a trusted supervisor. Revoke a device by setting active=false or close the entire enrollment and access window with manualAccess.enabled=false.

## Index inventory

Seven collection-scope composites are retained. Named staff use status/completedAt, attempt history uses joId/createdAt, and period attempt queries use finishedAt/joId. For devices the rules require a provable non-UAT range on the stored JO number. Active, completed-history, received-period and completed-period queries therefore require status/joNumber, status/completedAt/joNumber, receiveDate/joNumber and completedAt/joNumber respectively. The JSON specifies directions. Applying each range before the page cap prevents UAT rows displacing workshop history. Check the reporting coverage warning before reconciling counts. Hosted index availability requires Console and live query verification.

## Acceptance

- Record baseline counts in today's WITA range. Receive an Engine JO, start GLT and finish GOOD. Allocate D1, start Dynotest and finish GOOD. Review the two manual attempts, first-pass yield and total Lead Time.
- Receive a Power Train JO, finish GLT GOOD, allocate TB1, start and finish NG. Record an observation. Have a supervisor enter corrective action and authorize retest. Start the retest and finish GOOD. Review the first attempt, retest authorization, operator, timestamps and final attempt. Verify the dashboard counts two additional completed JOs and one with NG. Manual orders show certificate unavailable.
- Use laptop for receiving/dispatch, tablet for testing and phone for dashboard. During a run refresh, close/reopen and interrupt the network. Verify the same start timestamp, recovering timer, queue updates, history and final counts on each device. Capture device identities, WITA window and SHA. Keep the official manual log.

## Rollback and STEP 2

Close manualAccess and stop receiving. Set coreTrial.enabled=false. Existing manual orders retain their original mode and may finish through the compatible build with authorized staff. Reverting Pages to Phase 7 before draining active trial orders loses the compatible manual submission UI. Retain this build until those orders finish, archive the acceptance results, and preserve documents, rules and indexes. For STEP 2 verify QA-approved product bindings for both processes and enable systemConfig/checksheets.enabled (boolean true) before disabling coreTrial. Future non-UAT receipts then require a bound product. Existing manual records stay manual and digital revisions keep their historical evidence.

## Local verification

Run the frozen install, lint and build commands above, then run `bun run test:browser` followed by `bun run test:devices`. The two commands share emulator ports and must run serially. Both use loopback emulators. A successful run qualifies the candidate for hosted configuration and physical trial only.
