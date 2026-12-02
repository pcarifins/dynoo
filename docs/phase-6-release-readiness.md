# Phase 6 release readiness

**Verdict at handoff is NO-GO for production.** Local checks support handing the candidate to staging. Hosted acceptance, QA approval of the in-scope product routes, and sign-off from the release owner remain open. Keep mandatory catalog selection disabled until every in-scope product has confirmed coverage.

## Deploy and roll back

1. Record the approved Git SHA, the current staging Pages deployment ID, the deployed rules source and the Firebase project ID. Use a dedicated Pages staging project and the candidate branch or exact candidate artifact under the approved staging change window. Keep the known-good Pages deployment and its corresponding rules revision available.
2. Confirm Firebase Spark, Email/Password and the Web App configuration in the intended project. Use Pages v3, framework **None**, repository root, a supported Node 24 build runtime and Bun 1.4.5. Set `SKIP_DEPENDENCY_INSTALL=1`, build with `bun install --frozen-lockfile && bun run lint && bun run build`, and publish `dist`.
3. Set `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_APP_ID` from the intended Web App. Set `VITE_FIREBASE_FIRESTORE_DATABASE_ID=(default)`. These are public build values. The exact staging hostname, project, build flag and active admin are required for the assistant. Leave `VITE_DYNODYN_UAT_ENABLED=false` in production and previews.
4. Compare and publish the candidate rules by the approved Firebase IAM process. Check that the required indexes below are ready, then activate the candidate Pages deployment. This release adds a receiving guard without needing a schema change, data rewrite, or a new index. The previous Pages build can run under the candidate rules, though it may show a generic permission error on an unpublished digital route. Roll out rules before the Pages build and leave catalog activation under explicit IAM control.
5. If staging acceptance fails, stop UAT through `systemConfig/uat`, disable the temporary Auth accounts as needed, and roll the Pages site back to its recorded known-good deployment. Retain the stricter candidate rules where compatible. A rule rollback requires review and authorization because it can reopen receiving for unpublished routes. Keep compatible indexes, JOs, attempts, revisions, and MRI history. Record the failed checks, deployed SHA and rollback IDs. Verify staff login, JO read, active timers and history after rollback.

## Rules and indexes checklist

- Compare hosted rules to the release copy. Check Email/Password provider and staff UID, role and workstation gates, UAT expiry at request time, staging UAT switch, timestamp checks, both published bindings for new digital JOs, immutable attempts and revisions, and default-deny for other paths.
- Confirm collection-scope composite indexes are **Enabled**. Use the field order and directions from [firestore.indexes.json](../firestore.indexes.json).

| Collection | Fields |
| --- | --- |
| `jobOrders` | `status` ascending, `completedAt` descending |
| `testingAttempts` | `joId` ascending, `createdAt` descending |
| `testingAttempts` | `finishedAt` descending, `joId` descending |

- Confirm single-field indexes for `jobOrders.receiveDate`, `jobOrders.completedAt`, and `testingAttempts.joId`. Exercise Dashboard, JO History, exact JO lookup and certificate annex on hosted Firestore. Record any missing-index error with its query surface. Keep extra existing indexes unless independently reviewed.
- Keep the Phase 1–5 storage model. `jobOrders` tracks workflow and timestamps, `testingAttempts` keeps immutable attempts, `sheetBindings` points to the latest approved immutable `sheetRevisions`, and `sheetChecks` supports transaction validation. Historical `mriRecords` remain read-only. The candidate changes receiving eligibility without changing persisted document structure.

## Role and access acceptance matrix

| Identity | Allowed actions to demonstrate | Actions to reject |
| --- | --- | --- |
| Unauthenticated, anonymous, unprovisioned or inactive | Signed-in Email/Password user can read their own profile document when present | Operational orders, workstations, attempts, PDF evidence and workflow writes |
| Operator | Receive eligible JOs, GLT at a granted compatible gate, Performance at the assigned compatible station, staff-visible history and eligible PDF | Unassigned or incompatible station, another operator's finish, dispatch, retest authorization and QA publishing |
| Supervisor | Receive eligible JOs, dispatch, record corrective action and authorize retests, staff-visible history and eligible PDF | Operator execution and QA publishing |
| QA Master | Read staff-visible evidence, edit drafts and explicitly publish reviewed revisions | JO receiving, operator execution, dispatch, retest authorization and staff-profile writes |
| Admin | Receive and dispatch, authorize retests, initialize and manage authorized master data, explicitly publish reviewed revisions, run staging UAT through dedicated accounts | Operator execution, staff profile writes from the app, edits or deletes of finished attempts |
| UAT operators and Supervisor | Own profile, allowed master reads and role-appropriate `UAT-` order operations with valid expiry and enabled switch | Operational order access, order and attempt listing, production certificates and expired or disabled-switch UAT transactions |
| Firebase project IAM holder | Provision Auth users and staff profiles, control switches, deploy approved rules and indexes | Keep console authority separate from app workflow acceptance |

## QA engineering approval checklist

- Verify the exact product, component, group and model; confirm GLT and Performance routes, compatible station and any line-specific requirements.
- Review every field, input type, required status, unit, min/max or target/tolerance, dropdown judgment and the original engineering source. Verify boundary values, deliberate NG and corrective action. Publish each reviewed relationship through Admin Center using an authorized QA identity. Imported references remain DRAFT; an approved published snapshot records the exact reviewed revisions, approver and time.
- Confirm a newer published revision applies to future starts and that active runs and completed attempts retain their original snapshot. Verify the final certificate matches the pinned revision.
- The reference audit covers 169 products, 17 templates and 28 supplied standard profiles. Of the 169 source Performance relationships, 13 match a supplied product-model and template profile after the import's template-ID mapping. The other 156 require profile work or route resolution. This is a structural audit; each usable limit still needs QA review.
- Cylinder has 38 reference products without a GLT route. Decide and approve a valid process before adding them to digital rollout. The WA600-3 Torque Converter Performance relationship refers to an unavailable contingency template and profile. Define a reviewed route and restore complete links before onboarding it. New digital receiving blocks routes missing either approved binding.
- The largest bundled template has eight active fields. Existing rules validate up to eight fields with two linked verification writes in the completion transaction. For a future extension, prototype versioned validation groups on the emulator, measure document access and evaluation limits with an authenticated worst-case submit, and preserve the all-or-nothing JO/attempt commit and all pinned snapshots. Establish a new tested cap before changing rules or UI. No extension is required for the current reference set.

## Hosted staging acceptance

1. Follow the [account setup](phase-2-1-uat.md) and use the [certificate runbook](phase-5-certificates.md). Check individual account success, wrong credentials, incorrect role/station, expired profile, disabled switch and admin account rejection. Then run both UAT tracks. Confirm the admin session survives and reports show actual timestamps. Record JO and attempt IDs and outcome only.
2. In a separately authorized staging acceptance window, use ordinary staging staff sessions and clearly identified acceptance orders where operational screens or PDF need exercising. Complete a first-pass GOOD, GLT NG → approved retest → GOOD, and Performance NG → approved retest → GOOD. Verify role rejection, corrective action, prior NG linkage, attempt sequence, server timestamps and duplicate handling. Race two separately signed-in operators, reload during a started test and compare another device's timer and history. UAT-only records are excluded from certificates and operational reporting by design.
3. Reconcile dashboard counts, KPI cohorts, WITA midnight, missing timestamp indicators and the query-cap warning. Confirm UAT runs do not change operational counts. Verify that a narrow interval below the cap reports complete coverage. Review daily reads against the Spark quota.
4. Download authorized first-pass and retest PDFs, compare their checksheets and WITA timestamps with persisted evidence, print at A4 across pages and check for clipped fields and repeated headings. Check that a revoked or unauthorized account cannot obtain evidence and an incomplete legacy order reports the missing evidence.
5. Capture candidate SHA, Firebase project, roles tested, test window, result and reviewer sign-off. Use the mobile/tablet dashboard and a second physical device for the live sync check. Close the test window and revoke temporary access.

## Known limitations and release gates

- Legacy records with missing timestamps do not contribute fabricated KPI intervals. Legacy records without complete approved evidence cannot issue a certificate. Existing digital orders missing a binding can resume once QA publishes the applicable route.
- KPI history is bounded per query partition. A capped window is labeled partial and must be narrowed for a complete report. Workstation utilization reflects observed calendar occupancy, with no assumed shift or capacity. A failed UAT run can leave immutable synthetic history.
- PDFs are generated in the browser and marked as generated records. QA must accept branding and print legibility. Hosted Firestore requires ready indexes, which emulator success does not establish.
- **GO** requires green frozen install, TypeScript, build, emulator and browser verification, complete hosted acceptance on the candidate in staging, reviewed rules and ready indexes, QA approval of all release-scope routes with gaps excluded, a tested rollback, and release-owner sign-off.
- **NO-GO** if hosted acceptance is pending, a role or immutable-history check fails, a required route lacks a reviewed published sheet, a required index is unavailable, or a production UAT flag or staging Firebase configuration is present. Keep mandatory catalog mode off until coverage is confirmed.
