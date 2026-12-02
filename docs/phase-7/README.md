# Phase 7 shared staging workspace

**Ready for hosted staging acceptance. Production release remains NO-GO.** Device enrollment, hosted indexes, and the original network failure need verification on the actual staging installation.

## Interface comparison

The original Git application at `e1d78e2` uses a top navigation bar and a modal workstation hub. The desktop header restores the inline tabs and the dashboard restores the four summary cards, priority banner and split GLT/Performance queue panels from that source. The desktop tabs move below the header on smaller screens. The cards now use confirmed timestamps and the selected reporting period. The assigned station and queue ages come from records. The Phase 4 reporting controls, coverage indicators and detailed analytics accompany this view. Phase 6 supplies the authenticated station, pipeline, digital checksheet, dispatch, history and Admin Center interfaces.

| View | Screenshot |
| --- | --- |
| Original design reference from the repository | [Real-time Operations](../../public/assets/aistudio/Screenshot__18__028f6f33.png) |
| Phase 6 authenticated desktop before recovery | [Before](before/desktop.png) |
| Phase 7 emulator workspace | [Desktop](after/desktop.png) · [Tablet, 768 px](after/768.png) · [Phone, 390 px](after/390.png) |

## Configure the dedicated staging site

1. Verify the target in Firebase Console is **dynodyn-staging**, Firestore database **(default)**. In Authentication → Sign-in method enable **Anonymous** and keep **Email/Password** enabled. In Authentication → Settings → Authorized domains verify `dynodyn-staging.pages.dev`. Email/password staff continue to use their own existing profiles.
2. Publish the reviewed [Firestore rules](../../firestore.rules) to that database. Create or verify every collection-scope index in [firestore.indexes.json](../../firestore.indexes.json) and wait until enabled. The additional JO indexes support bounded queries over the TEST number range with status, receipt or completion ordering. Hosted index readiness must be checked in Console.
3. Use Cloudflare Pages v3, repository root, no framework preset, Node 24 and Bun 1.4.5. Build with `bun install --frozen-lockfile && bun run lint && bun run build` and serve `dist`. Supply these build variables for the dedicated staging site.

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_APP_ID` | Registered staging Web App SDK values |
| `VITE_FIREBASE_PROJECT_ID` | `dynodyn-staging` |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | `(default)` |
| `VITE_DYNODYN_MANUAL_ACCESS` | `true` during the authorized device-enrollment window |
| `VITE_FIRESTORE_FORCE_LONG_POLLING` | `true` for the affected network, otherwise SDK auto-detection |

4. The old demo and UAT UI flags have no effect. The application checks the staging project and default database during initialization. Enrollment appears only on the exact approved HTTPS origin. Firestore enforces the project-bound anonymous identity, switch and UID-specific grant independently of browser settings.

## Authorize each physical device

1. In Firestore Data, create `systemConfig/manualAccess` with boolean `enabled: true` during the approved test window.
2. On each device open the staging URL in its intended browser profile. Select **Request staging device access**. Firebase creates an anonymous identity and displays its UID. The UID identifies the device for the IAM operator. Verify the UID directly with the tester and against Firebase Authentication → Users.
3. Using Console IAM, create `staff/{exact UID}` with boolean `active: true`, boolean `manualOnly: true`, a nonempty string `displayName`, Firestore **timestamp** `expiresAt` at the end of the test window, a string `role` and an array of string `stationCodes`. Omit `uatOnly`. Use these assignments after checking the workstations exist and are available.

| Device | Role | Station codes |
| --- | --- | --- |
| GLT | `operator` | `GLT-E`, `GLT-PT` |
| Dynotest | `operator` | `D1` |
| Test Bench | `operator` | `TB1` |
| Dispatch and review | `supervisor` | Empty array |

4. Wait for server confirmation. Device sessions persist in the current browser profile. Each additional device needs its own grant. Clearing site data or signing out can require enrollment under a new UID. The browser stores authentication state, while Firestore owns orders, attempts and timestamps.
5. To revoke one device set its staff `active` field to false. To close the whole window set `systemConfig/manualAccess.enabled` to false. Server rules evaluate expiry using request time. The UI listens for grant and switch changes. Use existing named QA/admin staff accounts for master-data changes.

## Prepare the checksheets

Use reviewed staging product bindings if available. For acceptance-only routes, a named QA Master or admin can enter the [test-only draft records](test-only-drafts.json) in Admin Center. Each top-level key corresponds to a master collection. Choose **New draft**, use the nested key as the record ID, paste that record's object into **Record fields (JSON)** and save. Inspect existing IDs before creating anything. Include products, templates, standards and relationships for both routes. Add an active acceptance assembler through Assembler Master. Verify the GLT gates and performance stations in Workstation Master.

Review each of the four test relationships and explicitly publish its snapshot through Template Relationship. These are exercise values labeled TEST ONLY. The product IDs begin with `test-` and can be received only on `TEST-` JOs. Keep approval of operational standards under the existing QA process. The published test Performance template has eight fields. Its numeric exercise range is 0–1 test units.

## Manual acceptance across devices

1. Open the dashboard on the supervisor device. Confirm **Staging acceptance · TEST- orders**, a synced connection and date range covering today in WITA. A named staff member on the staging site can select **Workspace scope** to compare the operational and manual cohorts. Each historical query applies its ID range before its cap. Automated `UAT-` records are outside both cohorts. Record baseline counts and coverage.
2. Receive an unused `TEST-` JO in the original reception modal. Select the test product/model, assembler and priority, and enter a dummy serial. Confirm it appears on the other device and increases the manual received count. For a second run select the other product route.
3. Start GLT on the granted compatible gate. Reload and compare elapsed time on a second authorized session. Submit the pinned checksheet. Exercise GLT NG once, record corrective action and authorize retest as Supervisor, then submit GLT GOOD.
4. Allocate D1 for Engine or TB1 for Transmission. Verify the queue updates. Try a duplicate start or submit against a stale version. The winning transaction must leave one new immutable attempt. Finish one first-pass GOOD and one Performance NG followed by supervisor corrective action, authorization and retest GOOD.
5. Compare JO History, final attempt and approved revision with the downloaded PDF. Every TEST certificate page carries a staging designation. Verify receiving-to-final GOOD, first-pass process, retest wait/process and current active aging from saved WITA endpoints. Compare throughput, first-pass yield, retest rate and observed workstation occupancy as defined in the [KPI runbook](../phase-4-dashboard.md). Narrow a partial reporting window before reconciling totals.
6. Confirm the operational cohort did not increase. Disconnect and reconnect on the affected network and exercise **Reconnect**. Close the window and verify previously authorized devices lose workspace access. Retain the acceptance records and capture the candidate SHA, device types, results and approvals.

## Automated checks for Codex

Use Bun, Node 24, Java 21, Chromium and Poppler. The browser runners use `/usr/bin/chromium` by default or the `CHROMIUM_PATH` override. Run serially from the repository root.

- `bun install --frozen-lockfile && bun run lint && bun run build`
- `bun run test:browser` starts loopback Auth/Firestore for the demo project, runs the full regression suite, then Chromium against the same fixtures. Both authenticated UAT tracks, concurrency, immutable history, PDF evidence, browser reload and two-client synchronization are covered.
- `bun run test:devices` starts loopback Auth/Firestore with the staging project **identifier** so the emulator issues the required token audience. It exercises anonymous device grants, denied reads and writes, real workflow transactions, TEST-only KPI reconciliation, expiry, revocation and a browser transport outage. Its scripts assert loopback emulator addresses before creating records. Run these commands against fresh emulators. Hosted acceptance is a separate manual exercise.

## Rollback

Close the server-side manual access switch first and deactivate the device grants. Disable anonymous sign-in if the project has no other authorized anonymous use. Restore the previous reviewed authenticated Pages deployment with the former demo flag disabled. Keep compatible indexes and the immutable acceptance history. The Phase 6.1 dashboard predates TEST exclusion, so its historical KPIs can include acceptance orders. Restrict use of those reports until the TEST-aware release is active again. A rules rollback requires separate review. Leave the operational checksheet switch and existing approved standards under their existing owners.
