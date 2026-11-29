# Run Opera scan

This is an optional, read-only Opera cloud workflow. Existing report uploads, the Opera extension reader, Package Audit and TD tools remain available.

Open **Run Opera scan**, save the current hotel's Opera link and its displayed property code, then start. Default collection is Departures, In house, Arrivals, Journal by Transaction Code, Reservation Detail, User Activity Log and the TD tax journal. Blank report dates use Opera's labelled business month to date. Optional departure bill reads have a visible per-run limit.

The worker uses the existing `OPERA_USER`, `OPERA_PASS`, `HOTELOPS_EMAIL` and `HOTELOPS_PASS` GitHub Secrets. `OPERA_TOTP` is optional; otherwise choose a six-digit code or approval on your phone. Code prompts focus when visible and send automatically after six entered/pasted digits; the cloud polls at 250 ms while waiting. Phone approval displays the provider’s visible matching number and can switch to a six-digit code through the private matching run. Network/provider latency still applies. Optional `OPERA_CASHIER_PIN` is used only at a labelled cashier login gate, once per run. Do not put passwords or cashier PINs in app settings, report files or chat.

## What is verified

- Property code is read afresh from the visible Opera page, rather than accepted from a previous session's cached property.
- Daily lists must have a verified business date, a consistent result count, unique confirmations, the correct daily dates and all results loaded. Filtered or partially loaded lists do not replace a board. The current integration supports up to 600 reservations per daily list.
- Report navigation supports exact report names, labelled date controls, an explicit supported export format and native downloads. Unknown populated report parameters, ambiguous controls or unsupported layouts stop that report's collection. Journal and Reservation Detail downloads pass their existing parsers; journal posting dates must fit the requested period. PDF files must actually be PDFs. Tax files must carry the expected tax-report schema.
- Report files are limited to 4 MB each. Rows, downloaded files and sign-in errors are kept in the authenticated hotel database, never in public Actions logs or artifacts. GitHub receives only a workspace identifier and opaque scan tag.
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
