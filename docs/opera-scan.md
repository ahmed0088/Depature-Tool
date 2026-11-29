# Run Opera scan

This is an optional, read-only Opera cloud workflow. Existing report uploads, the Opera extension reader, Package Audit and TD tools remain available.

Open **Run Opera scan**, save the current hotel's Opera link and its displayed property code, then start. Default collection is Departures, In house, Arrivals, Journal by Transaction Code, Reservation Detail, separate New Reservation and Update Reservation activity logs, and the TD tax journal. Blank report dates use Opera's verified business month to date. Optional departure bill reads have a visible per-run limit.

The worker uses the existing `OPERA_USER`, `OPERA_PASS`, `HOTELOPS_EMAIL` and `HOTELOPS_PASS` GitHub Secrets. `OPERA_TOTP` is optional; otherwise choose a six-digit code or approval on your phone. Code prompts focus when visible and send automatically after six entered/pasted digits; the cloud polls at 250 ms while waiting. Phone approval displays the provider’s visible matching number and can switch to a six-digit code through the private matching run. Network/provider latency still applies. Optional `OPERA_CASHIER_PIN` is used only at a labelled cashier login gate, once per run. Do not put passwords or cashier PINs in app settings, report files or chat.

## What is verified

- Property code is read afresh from the visible Opera page, rather than accepted from a previous session's cached property.
- Daily lists must have a verified business date, a consistent result count, unique confirmations, the correct daily dates and all results loaded. Filtered or partially loaded lists do not replace a board. The current integration supports up to 600 reservations per daily list.
- Report navigation supports exact report names, labelled date controls, an explicit supported export format and native downloads or a finished same-origin Oracle PDF viewer response. A generating preview is never accepted. Unknown populated report parameters, ambiguous controls or unsupported layouts stop that report's collection. Journal and Reservation Detail downloads pass their existing parsers; journal posting dates must fit the requested period. PDF files must actually be PDFs. Tax files must carry the expected tax-report schema.
- Journal and reservation files are limited to 4 MB each; tax reports and activity PDFs to 16 MB each. Rows, downloaded files and sign-in errors are kept in the authenticated hotel database, never in public Actions logs or artifacts. GitHub receives only a workspace identifier and opaque scan tag.
- Bill reads require the same confirmation and property before and after navigation. A bill's observed folio is not proof of full monthly journal coverage. A refused cashier sign-in stops bill checks without another PIN attempt.

## Connected tools

Complete daily reads use `hoOpera.receive` and the current reader settings, including review mode and Undo. Results wait until the linked lists finish loading; older scan evidence cannot override a newer reader result. The same received business date feeds Purpose of Stay. A guest absent from Departures is held for checking, not assumed to have checked out. Missing email or nationality in a list is not proof that the underlying profile is empty.

**Use collected reports in Package Audit** checks the selected hotel name, refuses to clear existing reviewed selections and uses the existing upload entry points. It does not approve, deny or edit financial records. Read the current IN-Gauge snapshot and run the existing audit before choosing corrections.

**Use reports in TD checks** supplies the journal and tax report to the current TD tools. Matching DTCM portal evidence is still required for the reconciliation and the 30-day cap audit. No issue is marked fixed by the scan.

The cloud reader loads existing hotel-specific column and screen mappings. Scan coverage and encountered report labels are recorded under `operaScanKnowledge/<property>`. This is navigation evidence, not a claim that every Opera feature has been learned. New or unsupported layouts require a verified adapter rather than guessed actions.

## Runs and limits

Runs share the Opera cloud concurrency group with Immigration Check to avoid simultaneous sign-in jobs. An atomic per-hotel scan reservation prevents duplicate starts. A reopened app follows the private active tag. Stop requests cooperative cancellation and cancels the GitHub run when its ID is known; an always-run cleanup step clears only that run's authentication challenge and request. A completed scan prunes evidence older than seven days and keeps at most ten recent scans.

Local verification uses synthetic Opera screens, actual reader extraction, native synthetic report downloads, mocked GitHub/Firebase, both phone and desktop layouts, cancellation and original reader/audit regressions. No real Opera account or financial records are changed by those tests. Completing live authentication and verifying hotel-specific report navigation still require a fresh run. The original live sign-in failure came from selecting the password field before completing the email step and from missing the password fallback on a failed Microsoft push request. v659 fixes the shared handler used by both Opera scan and Immigration Check, and waits for the code form after method selection. A live diagnostic confirmed that the configured password was accepted and Microsoft presented its authenticator-code screen. Completing authentication still requires the current code through HotelOps or explicit approval in Microsoft Authenticator. The app never approves a sign-in for you.


## Collection diagnostics and responsiveness (v660)

The two saved zero-collection runs on 29 November stopped at property verification after authentication; their report collectors therefore never ran. Their saved evidence did not identify whether the header was unreadable or showed a different property. The reader now handles a property control that is itself an input/select, an accessible Property label, inline Property text, and a linked control elsewhere in the header. A missing header is allowed a short loading window; a conflicting property remains blocked. A blocked result records compact header/date/count evidence privately and explains the difference. Zero collected lists/reports now also fails the GitHub job. This does not establish successful live collection on an unverified layout.

The app subscribes to compact progress fields, fetches only daily-list evidence for background board synchronization, and loads report files on opening results. Worker progress uses metadata PATCH requests after evidence is committed, rather than repeatedly resending report payloads. Final evidence is committed together. Findings use confirmation indexes; no matching or completeness conditions are relaxed. Neorcha prevents duplicate dispatch taps and overlapping slow status requests. CI is split into six independent validation groups because the previous single job exceeded its ten-minute limit.

The saved Immigration run had five rooms: three guest-level `Illegal invocation` failures and two with fields already populated. A labelled combobox wrapper reproduced the same native-value-setter error locally. The fixer now resolves a wrapper to its one visible native control and respects read-only/disabled values. The worker classifies guest-level failures and interrupted processing as failed, preserves confirmed room outcomes, and returns a final summary. Legacy `done` results containing guest failures display Needs attention too. Browser reproduction and save-protection tests use synthetic guests; this patch has not performed another live guest edit.


## Verified Oracle header layout (v661)

An authenticated, read-only capture on 29 November showed the correct selected hotel in the global Oracle header as `HA7N5 - Ibis Styles Dubai Deira`, and the header date as `Sunday, 29 Nov, 2026`. Neither has the literal field label required by the previous reader. This explains the saved property-verification failures: the selected hotel itself was correct.

Oracle documents these header elements as [Current Location and Current Business Date](https://docs.oracle.com/en/industries/hospitality/opera-cloud/26.3/ocsuh/c_application_navigation.htm); the business date may differ from the calendar date. The reader accepts the unlabelled date only in the visible global ADF header alongside a unique property, outside main page content, report fields, grids and dialogs. Conflicting labelled dates still block collection. Tests cover this observed structure and a different daily date; ambiguous numeric dates remain blocked.

## Native report collection (v661)

The collector searches Manage Reports by internal report name, then selects an exact supported description. Journal collection verifies Net Revenue, includes reversals and reference text, and waits for Oracle to retain both dates after its asynchronous updates. Transaction codes are saved per hotel in scan settings; the defaults are 1010, 1061, 1062, 2090 and 7510. Change them to match the hotel's configured audit/TD codes. Import rejects a filtered journal missing a required configured code. A blank filter requests the full journal, still subject to the file limit.

Reservation Detail uses Stay Dates with Departures included, All Reservations and Current Property. This includes stays that arrived before the month or departed earlier within it. The shared reservation parser handles native exports with an empty group-sort column and multiline addresses; malformed identities and dates remain errors.

Activity logs are collected separately for reservation activity group REP_RESERVATION, types NEW and UPDATE RESERVATION, across all users and Description search `product`, matching the existing package-audit export instructions. Both distinct files are needed to complete that report group, and both go through the existing Changes Log upload parser. Oracle hides time fields for a multi-day report; when visible, they are set to the complete 00:00–23:59 range. Inline PDF generation has a bounded wait; unfinished/oversized reports remain unavailable and keep the overall scan partial. The collector closes only its generated report windows.

Read-only checks against the approved Ibis session verified all three daily lists (6 departures, 138 in house, 25 arrivals at the time checked), 5,157 filtered net journal transactions and 1,829 Reservation Detail bookings, including 189 arrivals before November. These are observations from the check, not current live counts or evidence that guest/financial records were edited. Report failures do not discard complete daily lists.

All five native files were collected for 1–29 November in the approved session: the net journal, overlapping-stay Reservation Detail, New Reservation and Update Reservation product logs, and 24,617 tax-journal rows. The product search reduced the New log from 8,170,877 to 2,404,709 bytes. After repairing continuation handling, the full and filtered New logs produced identical 488 package events across 475 confirmations, including their contributors, dates and prices. Description-only page continuations and repeated-date continuations are stitched only across the printed page boundary; a different confirmation or conflicting contributor never supplies another entry's missing details. Automated tests cover both cases and the conflicts.

## High balances (v662)

Choose **Scan balances only** for a daily read of Departures and In house without reports or bill navigation. This uses the same hotel, authentication, completeness and synchronization rules; normal report settings remain saved for the full scan. In the results, High balances lets the user enter any non-negative minimum in AED (up to two decimals), search room/confirmation/guest and choose guest balances, departures today, in-house guests or PM accounts. Blank minimum means all positive balances. Minimum and scope are local to this device, hotel and property; guest search terms are not stored.

Only complete, matching-hotel lists from a current scan contribute. Confirmations appearing in both lists count once. Zero and credit balances are excluded from positive-balance totals; absent or invalid amounts remain unknown. Differing source balances, including a verified same-day bill read, are shown for review and excluded from totals. A partial folio never silently settles a list balance. A changed departure is flagged and omitted from the departing-today total. PM rooms 9000 and above are separate from guest totals. The displayed total follows the chosen minimum, scope and search, and is not a verified collection amount. Payment terms, deposits, routing and credit arrangements still require bill review.

The balance section checks freshness when its filters change and periodically while visible. Results older than 30 minutes ask for a fresh scan. Copy confirmation and Open Opera support manual billing review; the link opens the saved hotel Opera URL, not a guessed reservation deep link. Existing verified bill evidence is labelled as potentially partial. No payment, posting, checkout or correction is applied by this view.
