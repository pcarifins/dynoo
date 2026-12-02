# Phase 6.1 connection recovery and staging demo

## Fault assessment

The reported QUIC idle and WebChannel Listen errors are consistent with the browser or network failing to sustain Firestore's realtime transport. The earlier staff gate required a server-confirmed snapshot and waited indefinitely when Firestore kept reconnecting without delivering one. The reported active admin document alone cannot establish transport health. Hosted logs and a repro on the affected network are still needed to confirm the exact cause.

The client keeps realtime listeners, transactions, and authoritative server timestamps. The staff listener ignores cache-only or pending snapshots for initial access. It allows eight seconds per attempt, with retry delays of one and 2.5 seconds, then presents a reconnect action. A confirmed session retains its live staff listener for access changes. Going back online restarts the check. Permission, reauthentication, unavailable service, and missing or inactive profile messages are separate. The workspace also displays stalled feed diagnostics and reconnect controls. An offline browser is reported separately. No browser flags are required.

## Cloudflare Pages settings

Use the separate staging Pages project and the candidate SHA. Use Pages v3, framework None, the repository root, build command `bun install --frozen-lockfile && bun run lint && bun run build`, and output directory `dist`. Keep the documented build runtime from the [release runbook](phase-6-release-readiness.md).

| Build variable | Staging value |
| --- | --- |
| `VITE_FIREBASE_API_KEY` | Registered staging Web App API key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Registered staging Web App auth domain |
| `VITE_FIREBASE_PROJECT_ID` | `dynodyn-staging` |
| `VITE_FIREBASE_APP_ID` | Registered staging Web App app ID |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | `(default)` |
| `VITE_FIRESTORE_FORCE_LONG_POLLING` | `true` to force long polling for the affected environment. When absent or false, use SDK auto-detection. |
| `VITE_DYNODYN_DEMO_MODE` | `false` by default. Set `true` only for the authorized staging demo window. |
| `VITE_DYNODYN_UAT_ENABLED` | Keep the existing authorized staging value. The UAT Assistant runs only in authenticated mode. |

1. Rebuild authenticated staging with forced long polling. Sign in with authorized staff on the affected network and confirm the server-backed profile, synced workspace, cross-device updates, and timer continuity. Exercise disconnect, reconnect, and access revocation within the approved staging window.
2. For the temporary demo, rebuild the dedicated site with `VITE_DYNODYN_DEMO_MODE=true`. The client checks the exact HTTPS origin `https://dynodyn-staging.pages.dev`, case-sensitive staging project ID, and default database. Preview URLs and other deployment contexts remain authenticated. Demo startup occurs before any Firebase app is created.
3. In Demo Mode, use the role selector to receive a simulated JO, start GLT as GLT Operator, allocate as Supervisor, and start Performance as Dyno or Bench Operator. Use the NG fixture and record corrective action as Supervisor to demonstrate retest. As QA Master, publish a simulated revision and confirm an in-progress run keeps its pinned revision. Confirm the dashboard, attempt history, and demo-marked PDF.
4. To restore authenticated mode, set `VITE_DYNODYN_DEMO_MODE=false` or remove the flag and rebuild. Verify staff sign-in, connected state, and the authenticated UAT Assistant when its existing gates are enabled. Keep long polling enabled only if staging confirms it is needed. A change to Vite environment variables takes effect in the new build. Pages rollback is also available to the last verified authenticated deployment.

Demo data belongs to the browser and origin, persists across refreshes, and has no migration path to Firestore. The demo uses two product routes and simulated revisions with read-only bundled reference counts. Role and navigation selections reset on refresh. Local storage can be cleared to reset seeded data. Separate tabs have independent in-memory sessions and do not coordinate concurrent edits. The PDF is marked as simulated on every page. Production rules, indexes, published standards, and historical documents are unchanged.

Production remains **NO-GO** pending the existing hosted Phase 6 acceptance and confirmation that long polling resolves the affected-network failure. Disable Demo Mode on production and preview builds.
