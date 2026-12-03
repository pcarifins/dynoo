# Workshop PIN access on staging

The role PIN screen is the primary entrance on https://dynodyn-staging.pages.dev. Named staff retain email/password sign-in. Each successful new sign-in pairs a Firebase anonymous UID with a server-issued staff grant. In history, “Shared operator” or “Shared supervisor” plus the UID identifies a session. Individual attribution still depends on the workshop log. Refresh retains the UID. After expiry, entering the same role PIN in the same signed-in browser renews that UID. Finish active testing before explicit sign-out or clearing browser data because a fresh sign-in receives a new UID.

## Firebase Console

1. Select **dynodyn-staging**, default Firestore database. In Authentication → Sign-in method enable **Anonymous** and **Email/Password**. Verify the staging Pages host in Authorized domains.
2. In Authentication → Users → Add user, create one dedicated issuer email/password account with a unique, randomly generated password. Copy its UID. Leave the issuer without a staff document or Google Cloud IAM role. Preserve named administrators and existing device grants.
3. In Firestore → Data create **systemConfig/pinAccess** with the following fields. Keep the feature closed during setup.

   | Field | Firestore type | Initial value |
   | --- | --- | --- |
   | enabled | boolean | false |
   | issuerUid | string | Dedicated issuer account UID |
   | sessionHours | integer | 8 (allowed range 1–24) |

   Use Firebase Console IAM to change these settings. Register each operator browser using the station procedure below. Firestore checks the registration against the current PIN grant. No secrets belong in Firestore. Verify systemConfig/manualAccess.enabled is boolean true. Keep systemConfig/coreTrial under its existing owner.
4. In Firestore → Rules publish the reviewed [complete rules](../firestore.rules). Keep existing indexes. The issuer can create constrained PIN grants and renew an expired, active grant for the same role. Firestore checks the UID, token provider/audience, both switches, station list, role and expiry. The issuer has no operational staff privileges. Monitoring can read workshop data and update only its own non-operational clock sample for server-aligned timers.

## Cloudflare dashboard

1. On Workers Free, open Storage & databases → D1 → Create database. Create a dedicated staging limiter database. In its Console execute:

   ```sql
   CREATE TABLE IF NOT EXISTS attempts (
     bucket TEXT PRIMARY KEY,
     until_ms INTEGER NOT NULL,
     n INTEGER NOT NULL
   );
   ```

2. Workers & Pages → dynodyn-staging → Settings → Bindings → Add → D1 database. For the **Production** environment of this staging Pages project, name the binding **PIN_LIMITS** and select that database. Leave preview deployments without issuer credentials.
3. In Settings → Variables and Secrets, add **encrypted secrets** PIN_OPERATOR, PIN_SUPERVISOR and PIN_MONITORING. Generate three distinct random numeric strings of 6–16 digits with a password manager. Longer random PINs improve guessing resistance. Also add PIN_ISSUER_EMAIL and PIN_ISSUER_PASSWORD for the dedicated issuer, and FIREBASE_WEB_KEY from the staging Web App SDK registration. The key must permit the backend's Identity Toolkit requests. If the browser key restricts referrers, use a separate staging project API key restricted to Identity Toolkit, compatible with server-side requests. Never expose these server settings with a VITE_ prefix. Do not log request bodies or authorization headers. No service-account JSON, private key, Firebase Admin SDK or paid service is required.
4. Retain branch **develop**, root directory, build command `bun install --frozen-lockfile && bun run lint && bun run build`, output **dist**, and existing staging Firebase build variables. Verify VITE_DYNODYN_MANUAL_ACCESS=true. The root functions/api/pin.js is a Pages Function and public/_routes.json limits function invocation to /api/pin. The handler checks the exact URL origin and Origin header. D1 reserves attempts before PIN comparison using atomic SQL. Six attempts share a network bucket and fifty share a role budget per 15-minute window. The bounded network bucket table can group different addresses. A quota or dependency failure closes sign-in. Existing sessions continue subject to Firestore authorization. [Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [D1 free limits](https://developers.cloudflare.com/d1/platform/pricing/) · [Firebase Auth REST](https://firebase.google.com/docs/reference/rest/auth) · [Firestore REST authorization](https://firebase.google.com/docs/firestore/use-rest-api)

## Release and acceptance

Confirm rules, binding, issuer UID, secrets and both Auth providers before triggering a normal release commit. The implementation commit skips Pages deployment. After the authorized staging deployment, enable pinAccess.enabled and test on separate physical browsers. Check wrong PIN, all three roles, monitoring write denial, operator station assignment, NG and supervisor retest, history, refresh, expiry and revocation. Verify named administrator access separately. Keep the official manual log. Use `bun run test:browser` and then `bun run test:devices` for local regressions. These use loopback Firebase; the PIN suite uses the production handler with SQLite and emulator endpoints.

## Revocation and rollback

Set staff/{session UID}.active=false to revoke one grant. A user who still knows a shared PIN can sign in under a new UID. For a compromised PIN, close pinAccess.enabled immediately, rotate the affected encrypted secret, redeploy with the rotated secret and deactivate the affected active grants before reopening. Closing the switch suspends all PIN grants while named administrators and existing independently authorized devices keep their normal access. Reopening can restore previously active, unexpired grants. Sign-out clears the local Firebase session. To roll back, close the PIN switch, deactivate all PIN-issued grants, then restore the previous Pages deployment. Keep the new rules until all PIN-issued grants are deactivated; older rules predate pinIssued and its separate switch. Preserve history and the existing Core Trial configuration.

## Register operator browsers by station

1. On the operator's normal browser profile, choose **Register operator device** in the PIN screen and copy the displayed Firebase Auth UID. Verify the UID in staging Authentication.
2. In Firestore Console create `operatorDevices/{uid}` with exactly one string field `stationCode`. Use one existing code from `GLT-E`, `GLT-PT`, `D1`, `D2`, `D3`, `TB-CYL`, `MB`, `TB1`, `TB2`, or `TB3`. Verify the corresponding active workstation and compatible group in Workstation Master. Repeat independently for each browser.
3. In the same browser enter the Operator PIN. The backend creates the matching single-station staff grant. Existing shared multi-station PIN grants require an administrator to replace the old authorization before re-enrolling. Preserve the UID while an attempt is active. A browser restart keeps the UID. Signing out or clearing site data requires provisioning the new UID.
4. Only GLT-E receives Engine orders and only GLT-PT receives Power Train orders. Supervisor and Monitoring use separate browser sessions where needed. Existing named operators and manually authorized devices also need exactly one supported station code in `staff/{uid}.stationCodes`. Retire the old `operatorStations` list in PIN configuration.
5. Revoke a PIN operator by removing its registration or setting the staff grant inactive. Complete or resolve active work before moving a device. Use a new browser identity for reassignment. Publish the matching rules before releasing the application and function together.
