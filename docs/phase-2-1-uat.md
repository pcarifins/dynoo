# Staging UAT setup

A Firebase project IAM holder provisions the four dedicated accounts in Firebase Console. DynoDyn uses separate, in-memory Email/Password sessions for the test accounts and keeps the administrator's session. The browser has no privileged provisioning API. Use the approved temporary-password process and share credentials only through the approved channel.

1. Confirm **dynodyn-staging**, Email/Password Authentication, the **(default)** Firestore database, and the rules and indexes from the release candidate. The staging Pages build at `https://dynodyn-staging.pages.dev` requires `VITE_DYNODYN_UAT_ENABLED=true`. The build flag remains disabled outside the dedicated staging site.
2. Sign in as an active staging administrator and open **UAT Assistant**. Confirm the planned workstations from staging master data. Initialize missing master data through the existing Admin Center action if authorized.
3. In **Firebase Console → Authentication → Users**, search for each designated GLT, Dyno, Bench and Supervisor test account. Create missing users and copy their Auth UIDs. Reuse existing accounts and rotate temporary passwords as needed.
4. In **Firestore Database → Data**, create or update `staff/{Auth UID}` for each account. Set `active` and `uatOnly` to boolean `true`, `displayName` to the test role's display name, and `uatExpiresAt` to a Firestore timestamp at the end of the approved test window. Use `role: operator` for GLT, Dyno and Bench, with the exact `stationCodes` string arrays shown in the assistant. Use `role: supervisor` and an empty array for Supervisor.
5. In the same database, set `systemConfig/uat.enabled` to boolean `true` for the test window. Enter credentials only in the assistant. Use **Verify … account** for each role. Correct the reported sign-in, staff profile, role, station or expiry issue before proceeding. The server enforces expiry against its own clock. A single-account verification opens a temporary session and performs no workflow writes.
6. Ask QA to publish valid GLT and Performance bindings for **HD785-7 ENGINE ASSY** and **GD705A-5 TRANSMISSION** after independent review. Select **Run both UAT scenarios**. The assistant re-verifies all four distinct accounts before starting transactions. Review the PASS/FAIL steps, confirmed WITA timestamps, and reconciled Lead Time. Password fields clear when the run ends.
7. Close the window by setting the switch to `false`, then disable or rotate test accounts under project IAM. Keep the resulting synthetic history for traceability. A failed run can leave a partially completed UAT order.

The two scenarios use synthetic checksheet inputs and real authenticated transactions. UAT profiles can operate on `UAT-` orders only while the server switch is on. Operational roles cannot write those orders. Operational KPI queries exclude UAT records before applying their query caps.

[Release acceptance and rollback](phase-6-release-readiness.md)
