# Phase 5 testing certificates

Open a completed order from JO History and select **Download PDF**. An active operational staff session is required. The app reads the order, linked final attempt, approved snapshot and paginated attempt history from Firestore. Existing read rules govern all evidence. Certificate generation runs in the browser, without Firestore writes, Firebase Storage, backend signing, or a database migration.

Eligibility requires a Done order with Performance GOOD and recorded GLT GOOD. The linked final attempt must identify the same JO, operator, station and sequence. Receiving, GLT GOOD, start and completion timestamps must be consistent. The saved measurements must match the approved snapshot, including fields, individual judgment, units and limits. Retest eligibility requires the preceding NG record and its matching supervisor authorization. Some legacy orders lack a pinned approved revision or the required links. The UI explains the missing evidence instead of generating a certificate.

The A4 PDF lists final measurements and their approved criteria. The annex lists prior GLT and Performance attempts attributed to the order. Missing annex values appear as unrecorded. All persisted times are formatted in Asia/Makassar. The generation time is labeled as device time. The report is a system-generated evidence copy without a manual signature or a separate QA sign-off. Operational exports exclude UAT orders.

[Example certificate](phase-5-certificate-example.pdf) uses synthetic values for layout review only. Noto Sans font assets and their accompanying license are included for readable Latin-script evidence and common engineering units.

## Phase 6 staging acceptance

1. With approved staging standards, complete a first-pass Performance GOOD order and a Performance NG-to-retest-GOOD order in authorized sessions. Download both PDFs and compare against Firestore and saved history.
2. Check component, model, serial, customer if present, station, operator, WITA times, Lead Time, approval revisions, row limits and final attempt ID. Check the annex on the retest certificate and confirm customer absence is handled.
3. Verify a Done legacy order without a pinned snapshot reports the reason, and that unfinished, NG, UAT and unauthorized sessions cannot produce an operational certificate.
4. Open the PDF on the browsers and PDF viewers used at the site. Check the multi-page table, repeated headings, engineering symbols, page numbers and printed A4 readability. Confirm organization-approved branding and the generated-document wording before wider use.
