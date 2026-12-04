# Integration review: v683–v694

Baseline reviewed: 08df2b0. The earlier v682 release (0715cdf) had passed all six test groups. The v694 release failed two groups because the new comparison summary reused an existing review-button selector.

Kept the saved report sources, hotel templates, longer report waits, terminal Stop controls, notification support, Fast fix, one-to-one summary and learned choices. Corrections in v695:

- Monthly selection also updates the Package Audit period. Direct report pulls use those dates, with no inherited activity-log lookback. Older activity history remains available explicitly in Opera Scan. Reservation Detail still includes stays overlapping the selected period; older arrival dates do not add older revenue.
- Saved source restoration uses the requested hotel and month only. Missing December data never falls back to November. Restoring the saved date selection precedes report restoration. Delayed reads cannot replace another hotel or month's state.
- UPS defaults use the same rule in totals and correction suggestions, limited to the same transaction code and selected period. A breakfast UPS marker cannot silently remove room-upgrade codes. Explicit Keep/Ignore choices still take priority.
- Learned choices require a verified saved source, hotel binding, guest, room and matching current stay dates. Deletion compares the stored choice and checks account/hotel context; cached analysis includes learned choices in its signature.
- The one-to-one summary has a distinct review control, distinguishes posting users from verified seller evidence, and does not claim that a zero monetary gap proves every booking or seller.
- Package-choice persistence uses a shared hotel/binding path and reads legacy saved choices. Failed cloud writes with blocked local storage report failure; device-only saves explicitly report their sync limitation. Delayed pulls check account and hotel context.
- The report collector shares a 45-minute report budget within the 60-minute workflow. Live polling covers the longer workflow. Phone fallback counts come from the compact saved outcome, and provider failure details stay private to HotelOps.

Validation uses synthetic browser fixtures and mocked financial/enrolment submissions. No live financial changes or guest enrolments are performed as tests. The new month regression checks November, December and a missing-month cache at phone and desktop widths.
