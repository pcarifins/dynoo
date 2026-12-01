# Phase 4 operational dashboard

The reporting range is inclusive in Asia/Makassar (WITA, UTC+8), with weeks beginning Monday. The default is the last seven WITA days. Report filters cover up to 93 days and apply to historical event counts. Active queues and aging describe now and use the product, model, and group filters without the historical date range.

## Metric definitions

| Metric | Cohort and calculation |
| --- | --- |
| Received | Distinct order IDs with a Firestore receipt timestamp in the period. |
| Active and awaiting retest | Current operational orders in the active queues. The legacy MRI Review status counts as awaiting retest. |
| Completed GOOD | Distinct Done orders with Performance GOOD and a final completion timestamp in the period. |
| NG orders | Distinct orders with a finished NG attempt in the period, including orders that later passed. |
| Active aging | Server-aligned current clock estimate minus confirmed receipt. Future or missing receipt times are excluded from age calculations. |
| GLT waiting | First GLT start minus receipt, for orders received in the range with both timestamps. |
| GLT and Performance first-pass process | Finish minus start for stage attempt 1, grouped by its finish date. An NG first pass contributes its observed duration. |
| Performance waiting | First Performance start minus GLT GOOD finish, grouped by first Performance finish. |
| Retest waiting and process | Retest start minus the previous NG finish when the linked timestamp exists. Retest process is that attempt's finish minus its start. Both are grouped by retest finish. |
| Total Lead Time | Final GOOD completion minus actual receipt. Each finished order contributes one interval, including its waiting and retest time. |
| First-pass GOOD | GOOD first attempts divided by first attempts with a GOOD or NG result, reported independently for GLT and Performance by finish date. |
| Retest rate | Distinct orders with at least one finished retest divided by distinct orders with a finished attempt in the period. Attempts with a retest link or a sequence above one qualify. |
| Workstation throughput and queue | Count of unique finished attempts by workstation in the period, and current assigned-but-unstarted Performance JOs by station. GLT waiting and unassigned Performance are shown as shared counts. |
| Observed calendar occupancy | Union of observed start–finish intervals, plus currently running intervals with confirmed starts, clipped to the period and divided by calendar time elapsed in that period. |

Date and duration cards show only timestamp-backed samples. Firestore Timestamp fields supply official endpoints. Strings, missing endpoints and reversed pairs are excluded. Averages show usable pairs and eligible counts. A document snapshot repeated by listeners counts once. If more than one returned document claims the same order, test type, and sequence, the conflicting sequence is excluded and flagged. Attempts with unknown job metadata remain visible under Unknown where filters allow. Events with no timestamp cannot be placed in a reporting period. Current ages and open-run occupancy use the same server-aligned clock estimate as the Phase 2 timers.

The occupancy percentage is an observation-based estimate. Operating hours and periods without observable run records are outside the estimate. A run that was completed after the selected window is outside the finished-at query even if it overlapped the window. Partial query results can also reduce observed occupancy. Trends summarize counts, average completed Lead Time, and average attempt duration by date bucket and component group, product, model, or workstation. Receipts appear as Unassigned in the workstation breakdown because reception has no workstation attribution.

## Queries, coverage, and Spark usage

The active operations feeds continue to run under the existing staff rules. Historical dashboard subscriptions run while the dashboard is open and use time-bounded queries on `jobOrders.receiveDate`, `jobOrders.completedAt`, and `testingAttempts.finishedAt`. Each feed has two disjoint operational intervals, below `UAT-` and at or above `UAT.`. The interval splits use the order's document ID or the attempt's `joId`. Both intervals are filtered on the server before a limit of 50 per interval. The existing 100-item completed-operations feed uses the same exclusion before selecting its newest 100.

A page reaching its limit is conservatively marked **Partial report**. Narrow the date range to retrieve a complete period within the cap. Filters by group, product and model apply within the loaded result set. Tables page through loaded results locally. Related order metadata for attempts outside the order feeds is fetched in batches of 30 document IDs and reused within the current report. These queries can incur index-entry reads in addition to document reads. The dashboard adds no writes for timer ticks.

The oldest last-confirmed snapshot time is a client observation of the six report subscriptions. Loading, errors, pending writes, cache status and related-order lookup failures are shown separately from data values.

## Indexes and staging acceptance

Keep the existing `jobOrders` (`status` ascending, `completedAt` descending) and per-order attempt history indexes. Create the new collection-scope index on `testingAttempts` with `finishedAt` descending and `joId` descending. These indexes use Firestore's implicit descending document-ID tie-breaker. Receipt and completion date-only reporting use single-field descending indexes with the same tie-breaker. See [firestore.indexes.json](../firestore.indexes.json) and [Firestore range index guidance](https://firebase.google.com/docs/firestore/query-data/multiple-range-fields). The emulator exercises query behavior, and staging must verify hosted index readiness.

1. After approval, configure staging indexes and wait until ready. Use a staging Pages build with the existing Firebase environment variables and access rules.
2. With two authorized staging sessions, create or observe an operational test JO, then compare receipt, start, finish and retest updates across the operator and dashboard sessions.
3. Select periods spanning WITA midnight and compare the dashboard dates, durations and history against the saved timestamps.
4. If Phase 6 UAT accounts are available, use the existing UAT Assistant to generate its synthetic orders and confirm they never appear in operational counts or consume an operational result slot. UAT provisioning remains deferred to Phase 6.
5. Use a narrow and broad date range with historical records to verify coverage, truncation, filters, and the mobile layout. Confirm the workstation view displays only recorded activity and queues.
