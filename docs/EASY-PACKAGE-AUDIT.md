# Easy package review and seller replacements (v678)

Package Audit → **Review suggested fixes** gathers the ready money corrections and prepared audit suggestions for the selected hotel, posting dates and sale types. It also proposes edits from saved seller rules. The original worklist, individual editors, denial review, package choices and Apply flow remain available.

The review shows each confirmation, product, room, date, seller, amount, final status and evidence. Existing selections appear as locked rows. Ready suggestions start checked; uncheck anything you want to handle individually. Confirm the displayed details and choose **Apply selected fixes** to start the existing cloud runner, or **Save selection only** to continue in the original workflow. Opening the review and saving the selection do not dispatch a run.

Unknown seller assignments, ambiguous bookings, conflicting or shared source charges, duplicate decisions, missing-source denials, reversed charges and multi-charge additions requiring individual verification stay in the worklist. The batch uses the existing operation validator, per-hotel permissions, live preflight checks and verified result/history handling. Up to 100 changes, including previous selections, fit in one run. Nothing forces a difference to zero.

**Seller rules** supports “Whenever seller A appears, use seller B,” optionally for one package. Both sides use exact contributor IDs from the current hotel's catalogue or observed sales. The replacement must remain active. Names are labels, not fuzzy identity matches. A rule matches the original current seller once; overlapping rules and repeated reassignment chains are rejected. Rules can be edited, disabled or deleted without reversing previously applied changes.

Rules are shared under the existing hotel-specific `ingauge/targets/<target>/auditContext/sellerRules` path for both legacy and independent IN-Gauge targets. Writes use compare-and-save Firebase transactions; a newer decision from another device is retained. Rule changes require an owner/manager, connectivity and an empty saved selection. The preview refreshes the saved rule document, and accepting rechecks its data signature and regenerates the exact operations. Account, hotel, period, source, snapshot, catalogue, setting or selection changes require a fresh review.

Seller-only edits preserve the product, booking, stay, charge days, journal links and amount. Applying a replacement during approval changes the pending entry through the existing edit-and-approve path. A conflicting fixed booking/package seller stays held. Previously confirmed individual edits keep their chosen seller; a general rule does not silently rewrite that saved decision. Rule IDs and exact source/replacement IDs travel only as plan evidence; the normal API payload controls which IN-Gauge fields are written.

Validation uses synthetic records and mocked Firebase/GitHub endpoints on desktop and phone, plus pure rule/batch checks. It covers scope, unchanged entries, unknown sellers, inactive replacements, conflicts/chains, shared charges, limits, stale data, source immutability, fixed sellers, pending approvals, existing selections and concurrent-device rule changes. No live sales are changed by these tests.


## Move existing upsells between sellers (v679)

Open Package Audit → Move upsells. Choose the source and destination seller by name and ID, posting dates, packages and sale types. Dates must be covered by the current complete live IN-Gauge read. Clear or apply any existing selection first. After the run, the usual fresh comparison rebuilds the worklist.

Preview displays exact selected cents, accepted versus pending totals, package counts, and each seller’s totals before/after within the chosen scope. All ready sales are selected by default up to 1,000. Larger previews require narrowing the filters or explicitly selecting up to 1,000. Uncheck any sale; changing filters requires a fresh preview and confirmation. Fixed-seller conflicts, saved Skip choices, locked entries, excluded products, invalid amounts and missing permissions remain held with reasons.

The one-time transfer edits only seller credit. It preserves product, confirmation, amount, quantity, stay, business date, room and notes. Pending stays Pending. The supported IN-Gauge edit flow saves Reviewed entries as Approved; both were already counted as accepted revenue. This does not save a recurring replacement rule.

Each exact record is checked again before sending and reread after saving. Credit-only transfers skip unnecessary downloads of sibling booking history while retaining live record, permissions, product, contributor and accounting-lock checks. The live run and saved history show selected total, verified moved count/value, held, uncertain and remaining entries. Uncertain outcomes stop the run and require a fresh read; there is no blind retry. Close keeps the cloud run going; Cancel stops at the next safe point. Transfer plans alone allow 1,000 exact credit edits; other audit plans keep the 100-operation limit. The cloud timeout is 90 minutes to accommodate larger approved transfers.

Validation uses synthetic records and mocked financial requests. It does not move live guest revenue during tests.


## Get Opera reports directly (v680)

Package Audit → **Get reports from Opera** uses the selected audit hotel, financial date range and kept transaction codes. The first use needs the matching Opera URL/property code and IN-Gauge hotel name in Opera Scan settings. Continue from that connection screen after saving or filling the connection. Existing GitHub cloud credentials and Opera/Microsoft authentication are reused. This report-only request skips daily guest lists, bill reads and package inspections.

The cloud browser exports Journal by Transaction Code (`finjrnlbytrans`), Reservation Detail (`res_detail`) and both New/Update Reservation activity logs. Earlier activity history uses the existing history-days setting. The files remain private scan evidence; no manual download and upload is required. Microsoft can still require a new code or phone approval.

After a complete source check, HotelOps passes the files through the existing report parsers and starts a fresh IN-Gauge comparison. Review & apply remains the step that changes financial data. A request records its HotelOps account, exact IN-Gauge binding, dates and code selection; a changed context blocks automatic import. A private import receipt and lease prevent another tab or an app reopening from importing a completed request twice. If the app is closed, collection continues in GitHub and the handoff resumes when HotelOps is opened with the matching account and audit context. Unfinished exports, missing files and parser errors are shown as held. Existing manual report uploads and the original Opera Scan report controls remain available.

## Unlisted and unassigned seller sources (v680)

Move upsells includes numeric source seller IDs found on actual IN-Gauge records even when they are absent from the contributor catalogue. It also includes exact names on records with a missing/zero contributor ID. Each unassigned option matches both that original missing ID and exact original name; different unknown names never merge into a guessed person. Each selected record retains its own fingerprint, confirmation and monetary fields. The destination must be an active contributor in the same hotel. A name seen only in an Opera report is not an existing IN-Gauge sale to transfer; use the original audit assignment/review flow for those proposals.
