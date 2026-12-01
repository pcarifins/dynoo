# Phase 2 realtime Lead Time

An operator opens an eligible job order and selects **Start GLT** or **Start Testing**. Firestore records the start with the operator UID and workstation. The operator who started the run can reopen the checksheet after signing in again on any device. Submitting that checksheet records the finish and its GOOD or NG result. A performance run requires a supervisor assignment, and reassignment is blocked while the run is active.

An NG order appears under **Retest Review**. A supervisor or admin records corrective action and authorizes a retest. The operator starts and finishes the retest as a separate run. The immutable attempt stores its timing and, for a retest, the previous attempt ID, authorization, and corrective action. Historical MRI documents stay read-only. A Phase 1 MRI-review order can enter this workflow if its original NG attempt and linked IDs can be verified. Start and finish timestamps absent from historical attempts remain unavailable.

| Metric | Endpoints |
| --- | --- |
| GLT waiting | Receipt to first GLT start |
| GLT process | GLT start to finish for the selected attempt |
| Testing waiting | GLT GOOD finish to first Performance start |
| Testing process | Performance start to finish for the selected attempt |
| Retest waiting | Previous NG finish to retest start |
| Total Lead Time | Receipt to final GOOD completion |
| Current aging | Receipt to current server-aligned time for active orders |

The dashboard averages known completed Lead Times in the selected WITA reporting period and known current ages for active orders. The JO Pipeline and test history expose per-order values. Total Lead Time is one interval. Attempt and waiting durations are shown separately. Times display in Asia/Makassar (WITA).

The app samples a server timestamp under the user's UID, then advances a monotonic clock locally. It typically refreshes the sample every five minutes while visible and on foreground or reconnect. The clock sample is an estimate subject to network latency. If calibration is unavailable or stale, timers show a waiting state. Persisted timestamp differences remain exact to Firestore timestamp precision. Timer ticks cause no Firestore writes.

## Staging rollout

Publish the matching Firestore rules to the staging default database when coordinating the Pages update. The old frontend and the Phase 2 rules use different workflow transitions. The two active composite indexes in [firestore.indexes.json](../firestore.indexes.json) support completed orders and per-order attempt history. The legacy MRI index can remain in place. Keep existing Firebase build variables and Pages settings from [Phase 1](phase-1-staging.md).

Verify GLT GOOD, Performance NG, corrective action and supervisor authorization, then a GOOD retest. Reopen the same started run in a second browser using the same operator account. Check that the timer resumes, racing submissions save one attempt, and the resulting history shows all confirmed events. Review any legacy order with missing references before attempting to carry its workflow forward.
