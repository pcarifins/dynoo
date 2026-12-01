# DynoDyn Phase 1 staging setup

Use these browser steps when the staging configuration and data changes have been approved. Phase 1 targets the registered Web App in **dynodyn-staging**, Firebase Spark, the **(default)** Firestore database, Email/Password Authentication, and Cloudflare Pages Free.

## Configure Firebase

1. Open the [Firebase Console](https://console.firebase.google.com/) and select **dynodyn-staging**. Check the project ID under **Project settings → General** and confirm the plan is **Spark** under **Usage and billing**.
2. Go to **Build → Authentication → Sign-in method**. Enable **Email/Password**. Keep **Email link** and **Anonymous** disabled. DynoDyn has a staff sign-in form. A Firebase Auth account needs a separate active staff profile to access Firestore.
3. Go to **Build → Firestore Database**. If necessary, create a **Standard edition** database with the ID **(default)** and choose the agreed staging location. Choose **Production mode** for initial rules. Verify the database selector before proceeding.
4. Open the database's **Rules** tab. In GitHub, open this branch's [firestore.rules](../firestore.rules) and copy its complete raw contents into the editor. Click **Publish**. In **Rules Playground**, check that an unauthenticated get on `/jobOrders/PROBE` is denied. Confirm the same rules are visible after reloading the console.
5. In **Indexes → Composite → Add index**, create each collection-scope index below. Wait for all three to be enabled before sending users to the staging app. The exact definitions are in [firestore.indexes.json](../firestore.indexes.json).

   | Collection ID | Field 1 | Field 2 |
   | --- | --- | --- |
   | `jobOrders` | `status` ascending | `completedAt` descending |
   | `mriRecords` | `status` ascending | `resolvedAt` descending |
   | `testingAttempts` | `joId` ascending | `createdAt` descending |

6. Open **Project settings → General → Your apps**. Choose the registered staging Web App. Under **SDK setup and configuration**, choose **Config** and copy `apiKey`, `authDomain`, `projectId`, and `appId` for the Pages build variables.

[Firebase Email/Password setup](https://firebase.google.com/docs/auth/web/password-auth) · [Publishing Firestore rules](https://firebase.google.com/docs/firestore/security/get-started#use_the_firebase_console) · [Creating composite indexes](https://firebase.google.com/docs/firestore/query-data/indexing#create_a_missing_index_through_an_error_message)

## Provision the first administrator

A trusted staging project IAM operator performs these steps in the Firebase Console. An app administrator can initialize master data and supervise testing. The app's role grants no permission to create or change staff profiles.

1. Under **Authentication → Users → Add user**, create an individual work account with a strong, unique password. Share initial credentials through your organization's approved password delivery or reset process. Copy the exact **User UID**.
2. Under **Firestore Database → Data**, open **(default)** and start a collection named `staff` if it is absent. Create one document whose **Document ID** is the Auth UID from the previous step. Use these field types and values.

   | Field | Firestore type | First admin value |
   | --- | --- | --- |
   | `role` | string | `admin` |
   | `active` | boolean | `true` |
   | `displayName` | string | Administrator's real display name |
   | `stationCodes` | array | Empty array |

3. Open the configured staging Pages URL and sign in with that account. Confirm the header shows **admin** and **Connected · synced**. Select **Initialize master data**. On an empty staging database it creates 15 checksheet templates and 12 workstation definitions with idle runtime state. Subsequent runs create only missing bundled records.
4. Add staff accounts the same way. For operators, set `stationCodes` to an array of assigned workstation-code strings, such as `GLT-E` or `D1`. Supervisor and QA Master profiles can use an empty array. Provision each tester with an individual UID. To revoke access, set `active` to `false` in Firestore and disable the Auth account when appropriate.
5. In a second browser profile, sign in as a staging operator. Verify that a supervisor or admin allocates a Performance order before the operator can test at that station. Confirm updates appear in both browser profiles.

| App role | Permissions |
| --- | --- |
| `operator` | Read staff-visible data, receive a JO, perform GLT at an authorized compatible gate, and submit Performance at the JO's assigned station with the matching station grant. |
| `supervisor` | Read staff-visible data, receive a JO, allocate eligible Performance orders, and resolve linked MRI records to authorize retest. |
| `qaMaster` | Read staff-visible data and initialize missing checksheet templates. |
| `admin` | Supervisor capabilities and initialization of missing templates and workstation definitions. |

All roles can view only their own staff profile. Attempts and resolved MRI records are immutable in the app, and client-side deletion is denied. Rules tie workflow changes to the corresponding attempt or MRI transaction and verify the authenticated UID. Performance tolerances are evaluated by the form. Comprehensive validation of engineering limits against arbitrary template contents belongs to the checksheet phase.

## Configure Cloudflare Pages

1. In the Cloudflare dashboard open **Workers & Pages → Create application → Pages → Connect to Git**. Select **pcarifins/dynoo** and use a **dedicated staging Pages project**. Set the approved Phase 1 branch as the deployment branch for that staging project. For an existing Pages project that serves production, use an explicitly configured Preview branch and Preview variables instead.
2. Choose build system **v3**, repository root, and the **None** framework preset. Set the build command to `bun install --frozen-lockfile && bun run lint && bun run build` and the output directory to `dist`.
3. Open the Pages project's **Settings → Environment variables**. For the staging deployment context, set:

   | Build variable | Value |
   | --- | --- |
   | `NODE_VERSION` | `24.22.3` |
   | `BUN_VERSION` | `1.4.5` |
   | `SKIP_DEPENDENCY_INSTALL` | `1` |
   | `VITE_FIREBASE_API_KEY` | Staging Web App `apiKey` |
   | `VITE_FIREBASE_AUTH_DOMAIN` | Staging Web App `authDomain` |
   | `VITE_FIREBASE_PROJECT_ID` | `dynodyn-staging` |
   | `VITE_FIREBASE_APP_ID` | Staging Web App `appId` |
   | `VITE_FIREBASE_FIRESTORE_DATABASE_ID` | `(default)` |

4. Trigger a staging Pages build once Firebase rules and indexes are ready. Vite substitutes these values at build time, so rebuild after any environment change. Use the Firebase Web App config, since these variables are published in the static browser bundle. There are no server credentials or Cloudflare runtime bindings to configure.
5. Open the staging URL and run the admin and operator checks above. Confirm that a registered Auth account without a staff profile sees the access message, and that a completed JO offers test history while certificate issuance is disabled.

[Cloudflare Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) · [Cloudflare Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/) · [Vite environment variables](https://vite.dev/guide/env-and-mode)

## Verification and remaining staging work

- Run `bun install --frozen-lockfile`, `bun run lint`, `bun run build`, and `bun run test:emulator`. The emulator command uses Bun, Node/npm, Java 21, and Firebase CLI 15.37.0 against the loopback-only demo project `demo-dynodyn-phase1`. `bun run test` runs the configuration tests without the emulators.
- Configure the staging Web App values, publish the staging rules, create the indexes, and provision staff accounts in the console. Test the staging Pages build with real staging identities after these steps. Firestore's emulator proves the rules and query behavior locally. The live service enforces composite indexes.
- Earlier records remain stored. Historical orders outside the live window are reachable through exact JO lookup. An open legacy MRI without a verified link to its attempt and JO needs a reviewed migration before the app can authorize its retest.
- Lead Time reporting, engineering checksheet validation, and certificate issuance have their own phases. Workstation recommendations and SLA scheduling beyond persisted assignment are outside this phase.
