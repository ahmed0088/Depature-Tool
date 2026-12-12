// ═══════════════════════════════════════════════════════════
//  arrivals-purpose.js  —  Arrivals + Purpose of Stay + Guest modal + File loader
// ═══════════════════════════════════════════════════════════

// ── Debounced save helpers ────────────────────────────────
// Saves fire 800ms after the last keystroke — table never
// re-renders while the user is mid-edit.
let _saveArrTimer     = null;
let _savePurposeTimer = null;

function debounceSaveArrivals() {
  clearTimeout(_saveArrTimer);
  _saveArrTimer = setTimeout(() => saveArrivals(arrGuests), 5000);
}
function debounceSavePurpose() {
  clearTimeout(_savePurposeTimer);
  _savePurposeTimer = setTimeout(() => savePurpose(purposeGuests), 5000);
}

// ── Origin of Travel + Nationality — XML lookup maps ─────
// _originNameMap : normalised "GIVEN FAMILY" guest name → nationality (PRIMARY match, UAE-adjusted)
// _originMap     : normalised room number (no leading zeros, uppercase) → nationality (fallback, UAE-adjusted)
// _originNatMap  : normalised guest name → RAW passport nationality (no UAE override)
// All three populated by parseOriginXML(), which auto-detects the report format:
//   · "Inhouse" Crystal Reports XML  — GivenName1 + FamilyName1 + GuestType1 ("Main Contact")
//   · "Vicas" Transaction Report XML — FullName1 + Process1 ("Check-in" vs "Add-Escort")
// Same output shape either way, so downstream code never needs to care which one was loaded.
let _originMap       = {};
let _originNameMap   = {};
let _originNatMap    = {};
let _originNatRoomMap = {}; // room number (no leading zeros) → raw passport Nationality1 — fallback when the guest's name doesn't match exactly between reports (e.g. Opera CSV shows a shortened name)
// Opera writes "Family, Given, Mr." and Vicas writes "Given Family". Compared
// letter-by-letter in order those never match — measured against a real day's
// reports, the name fallback matched 0 of 40 guests. These maps key on the
// words sorted with titles removed, so word order and honorifics stop
// mattering and the fallback actually works.
let _originBagMap    = {};
let _originNatBagMap = {};

function _natNameKey(s) {
  return String(s || '')
    .replace(/\b(MR|MRS|MS|MISS|DR|MSTR|MASTER|PROF|SHEIKH|SHEIKHA)\b\.?/gi, ' ')
    .replace(/[^A-Za-z ]/g, ' ')
    .toUpperCase().split(/\s+/).filter(w => w.length > 1).sort().join(' ');
}

function _normRoom(r) {
  // Strip leading zeros so "0621" matches "621", keep as string
  return String(r || '').replace(/^0+/, '').trim().toUpperCase();
}

// _normName(s) — guest-name normalizer used below for match keys.
// Intentionally NOT defined here: reports.js declares the global `_normName`
// (letters-only) and loads after this file, so it wins and is what actually
// runs at call time. Do not redeclare it here — a same-named local copy
// would silently shadow depending on <script> tag order and desync the two
// features' matching behavior without either file's author noticing.

// A valid UAE Emirates ID is a 15-digit number starting with "784"
// (format 784-YYYY-XXXXXXX-X). Guests with one on file are UAE residents,
// regardless of their passport nationality.
function _isEmiratesId(doc) {
  const d = String(doc || '').replace(/[\s-]/g, '');
  return /^784\d{12}$/.test(d);
}

// Parse an Inhouse OR Vicas Crystal Reports XML export and build lookup maps:
//   nameMap: "GIVEN FAMILY" → Origin value          (primary — works for guests not yet room-assigned)
//   roomMap: room number    → Origin value          (fallback — used only if a real room number is set)
//   natMap:  "GIVEN FAMILY" → raw passport Nationality1 (NOT Emirates-ID adjusted — used for the Nationality column)
// Origin value = "UAE" if the guest has an Emirates ID on file (DocumentNumber1
// starts with 784), otherwise their passport Nationality1 — see _isEmiratesId().
//
// Two report formats are supported, auto-detected per row:
//   · Inhouse XML — fields GivenName1 + FamilyName1 + GuestType1. "Main Contact" wins on collision.
//   · Vicas XML   — fields FullName1 + Process1. "Check-in" (the actual guest) wins over
//                   "Add-Escort" (a companion added under the same room) on collision.
// Both formats share RoomNumber1, Nationality1 and DocumentNumber1, so the rest of the
// logic (Emirates-ID detection, room fallback) is identical either way.
function parseOriginXML(xmlText) {
  const roomMap    = {};
  const nameMap    = {};
  const natMap     = {};
  const natRoomMap = {}; // room → raw Nationality1 (no Emirates-ID override) — same last-checkin-wins rule as roomMap
  const bagMap     = {}; // sorted-words name → Origin  (order-independent match)
  const natBagMap  = {}; // sorted-words name → raw Nationality1
  let   source  = null; // 'inhouse' | 'vicas' — for the toast/label only
  let   parseErrorMsg   = null; // set if the browser's XML parser itself chokes on the file
  let   sectionsFound   = 0;    // total <Section> elements matched, before the <Details>-parent filter
  let   detailRowsSeen  = 0;    // rows that passed the <Details>-parent filter (regardless of having a Nationality1)
  try {
    const parser = new DOMParser();
    const doc    = parser.parseFromString(xmlText, 'text/xml');

    // DOMParser NEVER throws on bad XML — on failure it silently returns a document
    // whose root is a <parsererror> node. Without this check, a garbled/mis-encoded
    // file (BOM, stray byte, truncated download, etc.) looks identical to "empty
    // report": both end up with 0 rows and no exception, so the real cause never
    // surfaces. Catch it explicitly and report it as a parse failure instead.
    const perr = doc.getElementsByTagName('parsererror')[0];
    if (perr) {
      parseErrorMsg = (perr.textContent || 'Unknown XML parser error').trim();
      console.warn('[OriginXML] DOMParser reported parsererror:', parseErrorMsg);
      return { roomMap, nameMap, natMap, natRoomMap, source: null, parseErrorMsg, sectionsFound: 0, detailRowsFound: 0 };
    }

    // Crystal Reports XML uses a default namespace, so querySelector('Details')
    // returns nothing in browsers. Use getElementsByTagNameNS instead — but don't
    // hardcode the schema year/URI: read the ACTUAL namespace off the root element,
    // since different Vicas/Crystal exports have been seen with slightly different
    // schemaLocation strings. Fall back to the known URI, then to a no-namespace
    // lookup, so a future export with a tweaked namespace still parses instead of
    // silently returning nothing.
    const rootNs = doc.documentElement ? doc.documentElement.namespaceURI : null;
    const knownNs = 'urn:crystal-reports:schemas:report-detail';
    let ns = rootNs || knownNs;
    let sections = doc.getElementsByTagNameNS(ns, 'Section');
    if (!sections.length && ns !== knownNs) {
      ns = knownNs;
      sections = doc.getElementsByTagNameNS(ns, 'Section');
    }
    if (!sections.length) {
      // Last resort: no-namespace lookup (covers a report exported without xmlns).
      sections = doc.getElementsByTagName('Section');
    }

    const getField = (sec, fieldName) => {
      // Find <Field Name="fieldName"> then its <FormattedValue>
      let fields = sec.getElementsByTagNameNS(ns, 'Field');
      if (!fields.length) fields = sec.getElementsByTagName('Field');
      for (let i = 0; i < fields.length; i++) {
        if (fields[i].getAttribute('Name') === fieldName) {
          let fv = fields[i].getElementsByTagNameNS(ns, 'FormattedValue')[0];
          if (!fv) fv = fields[i].getElementsByTagName('FormattedValue')[0];
          // Crystal Reports emits non-breaking spaces inside some values
          // ("Syrian Arab Republic\u00A0(Syria)"). They look like ordinary
          // spaces but never compare equal to one, which silently breaks
          // grouping and lookups downstream.
          return fv ? (fv.textContent || '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim() : '';
        }
      }
      return '';
    };

    sectionsFound = sections.length;
    for (let i = 0; i < sections.length; i++) {
      const sec   = sections[i];
      // Only process sections that are direct children of <Details>
      if (!sec.parentNode || sec.parentNode.localName !== 'Details') continue;
      detailRowsSeen++;
      const room    = getField(sec, 'RoomNumber1');
      const nat     = getField(sec, 'Nationality1');
      const docNum  = getField(sec, 'DocumentNumber1');
      if (!nat) continue;

      // Try the Inhouse schema first (GivenName1 + FamilyName1)…
      const given  = getField(sec, 'GivenName1');
      const family = getField(sec, 'FamilyName1');

      let fullName, isPrimary;
      if (given && family) {
        source    = source || 'inhouse';
        fullName  = `${given} ${family}`; // same word order as parseName(): GIVEN then FAMILY
        isPrimary = getField(sec, 'GuestType1') === 'Main Contact';
      } else {
        // …fall back to the Vicas Transaction Report schema (FullName1 + Process1)
        const vFull = getField(sec, 'FullName1');
        if (!vFull) continue; // neither schema matched this row — skip it
        source    = source || 'vicas';
        fullName  = vFull; // Vicas already reports "Given Family" order
        isPrimary = getField(sec, 'Process1') !== 'Add-Escort';
      }

      // Emirates ID on file → guest is a UAE resident, regardless of passport nationality
      const origin = _isEmiratesId(docNum) ? 'UAE' : nat;

      // Room-based map (fallback only — kept for compatibility)
      // A room can have more than one "Check-in" record on the same report if it
      // turned over that day (guest A checked out, guest B checked into the same
      // room). Every primary Check-in row overwrites the previous value here, so
      // whichever Check-in appears LAST in the report (i.e. most recent) wins —
      // that's always the guest currently occupying the room.
      if (room) {
        const rKey = _normRoom(room);
        if (isPrimary || !roomMap[rKey]) roomMap[rKey] = origin;
        if (isPrimary || !natRoomMap[rKey]) natRoomMap[rKey] = _shortCountry(nat);
      }

      // Name-based map (primary)
      const nKey = _normName(fullName);
      if (isPrimary || !nameMap[nKey]) nameMap[nKey] = origin;
      // Raw passport nationality (no UAE override) — used to fill the Nationality column directly
      if (isPrimary || !natMap[nKey]) natMap[nKey] = _shortCountry(nat);

      // Word-order-independent key, so "Clouting, Mark, Mr." finds "Mark Clouting"
      const bKey = _natNameKey(fullName);
      if (bKey) {
        if (isPrimary || !bagMap[bKey])    bagMap[bKey]    = origin;
        if (isPrimary || !natBagMap[bKey]) natBagMap[bKey] = _shortCountry(nat);
      }
    }
  } catch (e) {
    console.warn('[OriginXML] parse error:', e);
    parseErrorMsg = e && e.message ? e.message : String(e);
  }
  // Diagnostics on every run (not just on failure) — this is what tells you WHERE
  // it broke next time, instead of just "empty maps": did the browser even find
  // <Section> elements, did they have a <Details> parent, did any have a
  // Nationality1 field. Compare against the counts you'd expect from the report.
  console.log(`[OriginXML] sectionsFound=${sectionsFound} detailRowsSeen=${detailRowsSeen} rowsWithNationality=${Object.keys(natMap).length ? '~' + Object.keys(natMap).length + '+' : 0} source=${source}`);
  // Always return valid objects so Object.keys never crashes
  return {
    roomMap:    roomMap    || {},
    nameMap:    nameMap    || {},
    natMap:     natMap     || {},
    natRoomMap: natRoomMap || {},
    bagMap:     bagMap     || {},
    natBagMap:  natBagMap  || {},
    source:     source     || null,
    parseErrorMsg,
    sectionsFound,
    detailRowsSeen
  };
}

// Load XML from file input (called by HTML button).
// Accepts either the Inhouse Guest XML or the Vicas "Transaction Report — Check In" XML —
// format is auto-detected in parseOriginXML(), so this one button/one input handles both.
/** One or more Origin XML files (Vicas transactions, Arrival Today Vicas, Inhouse) at once: each is read and merged,
 *  then one message for all of them. */
async function loadOriginXML(input) {
  const files = [...((input && input.files) || [])];
  if (!files.length) return;
  const before = Object.keys(_originNatMap).length, done = [], bad = [];
  for (const file of files) {
    let text;
    try { text = await file.text(); } catch (_) { bad.push(`${file.name}: could not be opened`); continue; }
    const r = _originMerge(text, file.name);
    if (r.error) bad.push(`${file.name}: ${r.error}`); else done.push(r);
  }
  if (input) try { input.value = ''; } catch (_) {}   // the same files can be picked again later
  if (bad.length) showToast(bad.join(' · '), 'err');
  if (!done.length) return;
  const total = Object.keys(_originNatMap).length, added = total - before;
  const what = done.map(r => `${r.label} ${r.count}`).join(' + ');
  showToast(done.length > 1 || before
    ? `✦ ${done.length} file${done.length > 1 ? 's' : ''} merged (${what}) · ${added > 0 ? added + ' new' : 'none new'} · ${total} guests known`
    : `✦ ${done[0].label} data loaded — ${done[0].count} guests`, 'ok');
  _applyOriginToPurpose();
  _purposeArchive();   // nationalities have just improved — record the better mix
  purposeRender();
  const lbl = document.getElementById('originXmlLabel');
  if (lbl) lbl.textContent = `${total} guests known (${done.map(r => r.label).join(' + ')})`;
}
/** Read one Origin XML and merge it into what is already known. Returns { count, label } or { error }.
 *  Merged, not replaced: Vicas is usually pulled before every arrival has been registered with immigration (a real
 *  export held 30 rooms against Opera's 40), so the answer is to pull it again later and load that too. The newer
 *  file wins on any guest both contain. Counted on one map only: natMap and natBagMap hold the same guests under two
 *  keys, so summing them reports double. */
function _originMerge(text, name) {
  try {
    const result = parseOriginXML(text) || {};
    const roomMap = result.roomMap || {}, nameMap = result.nameMap || {};
    const count = Math.max(Object.keys(nameMap).length, Object.keys(roomMap).length);
    if (!count) {
      console.warn('[OriginXML] empty maps — diagnostics:', { parseErrorMsg: result.parseErrorMsg, sectionsFound: result.sectionsFound, detailRowsSeen: result.detailRowsSeen });
      // these cases have completely different fixes, so say which one
      return { error: result.parseErrorMsg ? 'not a valid XML file (bad encoding/export?)' : !result.sectionsFound ? 'not a Crystal Reports XML export' : !result.detailRowsSeen ? 'the report has no rows' : 'no Nationality in the rows' };
    }
    _originMap        = { ..._originMap,        ...roomMap };
    _originNameMap    = { ..._originNameMap,    ...nameMap };
    _originNatMap     = { ..._originNatMap,     ...(result.natMap || {}) };
    _originNatRoomMap = { ..._originNatRoomMap, ...(result.natRoomMap || {}) };
    _originBagMap     = { ..._originBagMap,     ...(result.bagMap    || {}) };
    _originNatBagMap  = { ..._originNatBagMap,  ...(result.natBagMap || {}) };
    return { count, label: /arriv/i.test(name || '') || /\{Command\.Nationality\}/.test(text.slice(0, 20000)) ? 'Arrival Today' : result.source === 'vicas' ? 'Vicas' : 'Inhouse' };
  } catch (err) {
    console.error('[OriginXML] load failed:', err);
    return { error: 'could not be read' };
  }
}

// Fill originOfTravel field on purposeGuests from the XML lookup maps.
// Matches primarily by guest name (works even when no room is assigned yet);
// falls back to room number only if the guest has a real (numeric) room.
// Any value filled this way is also saved into shared Guest Memory so it's
// available next time, even without re-loading the Inhouse XML.
// If the Inhouse XML's Nationality field is "United Arab Emirates", it almost
// always means Opera read this from the guest's Emirates ID (residency doc),
// NOT their actual passport nationality. For Origin of Travel purposes that
// just means "UAE resident" — normalise it to the short form "UAE".
// Every other nationality is passed through unchanged.
// Vicas writes official long-form country names, and not always the same
// way twice — "United States Of America" and "United States of America"
// both appear, and count as two different countries in any tally. Some
// carry a stray "*" footnote marker from the source list. Reduce them to
// one short, stable form so a nationality is one value everywhere.
const _COUNTRY_SHORT = {
  'russian federation': 'Russia',
  'syrian arab republic': 'Syria',
  'united states of america': 'USA',
  'united states': 'USA',
  'united kingdom': 'UK',
  'united arab emirates': 'UAE',
  'iran islamic republic of': 'Iran',
  'korea republic of': 'South Korea',
  'korea democratic peoples republic of': 'North Korea',
  'viet nam': 'Vietnam',
  'lao peoples democratic republic': 'Laos',
  'moldova republic of': 'Moldova',
  'macedonia the former yugoslav republic of': 'North Macedonia',
  'congo the democratic republic of the': 'DR Congo',
  'cote divoire': "Côte d'Ivoire",
  'brunei darussalam': 'Brunei',
  'cabo verde': 'Cape Verde',
  'czechia': 'Czech Republic',
  'myanmar burma': 'Myanmar',
};

function _shortCountry(v) {
  let n = String(v || '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return '';
  n = n.replace(/\s*\*+/g, '');                      // drop footnote markers
  const keyOf = s => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
  // Check the full name first: "Korea, Republic of" must reach South Korea
  // before the generic ", Republic of" trim turns it into plain "Korea".
  if (_COUNTRY_SHORT[keyOf(n)]) return _COUNTRY_SHORT[keyOf(n)];
  n = n.replace(/,\s*(the\s+)?(united\s+)?republic\s+of\b.*$/i, '');
  n = n.replace(/,\s*(plurinational|bolivarian|islamic)\s+state\s+of\b.*$/i, '');
  n = n.replace(/,\s*province\s+of\b.*$/i, '');
  // "Syrian Arab Republic (Syria)" — the bracket already holds the short name
  const paren = n.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (paren && paren[2].trim().length >= 3) n = paren[2].trim();
  if (_COUNTRY_SHORT[keyOf(n)]) return _COUNTRY_SHORT[keyOf(n)];
  // Title-case so "united states of america" and "United States Of America"
  // can never survive as two separate values.
  return n.replace(/\s+/g, ' ')
          .split(' ')
          .map(w => /^(of|the|and|de|di|el|al)$/i.test(w) ? w.toLowerCase()
                  : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
          .join(' ');
}

function _normOrigin(nat) {
  const n = _shortCountry(nat);
  if (/^(uae|united arab emirates)$/i.test(n)) return 'UAE';
  return n;
}

// After a fresh Opera guest list loads, nudge the user to load the
// Nationality/VICAS XML next if they haven't already this session —
// this is report #2 in the "load report 1, then report 2" workflow.
function _promptForOriginXml() {
  if (Object.keys(_originNatMap).length || Object.keys(_originMap).length) return; // already loaded
  showToast('📥 Guest list loaded — now load the Nationality/Vicas XML to fill nationalities', 'info');
  const xmlInput = document.querySelector('#purposeUploadCard input[accept=".xml"]');
  if (xmlInput) {
    xmlInput.style.outline = '2px solid var(--gold, #f0a43a)';
    xmlInput.style.borderRadius = '4px';
    if (xmlInput.scrollIntoView) xmlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => { xmlInput.style.outline = ''; }, 4000);
  }
}

// Applies the loaded Vicas/Inhouse XML data to one guest array (either
// arrGuests or purposeGuests) — same matching rules for both: name match
// first, room-number fallback second, and a human-typed edit always wins.
function _applyOriginToGuestList(list) {
  if (!list || !list.length) return { filledOrigin: 0, filledNat: 0 };
  if (!Object.keys(_originNameMap).length && !Object.keys(_originMap).length
      && !Object.keys(_originBagMap).length) return { filledOrigin: 0, filledNat: 0 };
  let filledOrigin = 0;
  let filledNat    = 0;
  list.forEach(g => {
    const nameKey     = _normName(g.name);
    const roomKey     = _normRoom(g.room);
    // Ignore placeholder room text like "ASSIGN ROOM" — only use real room numbers
    const hasRealRoom = roomKey && /\d/.test(roomKey);

    if (!g.originOfTravel) {
      // Room number is primary — it's the one key both reports agree on even when
      // Opera's name is a shortened/reordered version of the XML's full legal name
      // (e.g. XML "Ahmed Ali Khan Nawab Ali Khan" vs Opera "Ahmed Khan Nawab").
      // Name match is only a fallback for guests with no real room yet.
      let nat = hasRealRoom ? _originMap[roomKey] : undefined;
      if (!nat) nat = _originNameMap[nameKey];
      if (!nat) nat = _originBagMap[_natNameKey(g.name)];

      if (nat) {
        const origin = _normOrigin(nat);
        g.originOfTravel = origin;
        filledOrigin++;
        // Persist to Guest Memory so future stays auto-fill even without the XML
        if (typeof gmOnEdit === 'function') gmOnEdit(g.name, 'originOfTravel', origin);
      }
    }

    // Real passport nationality straight from the XML (Vicas/Inhouse) is ground truth —
    // it wins over an AI guess AND over a Guest Memory value (a guest's nationality on
    // this specific stay is what the front-desk scan says, not what memory has from a
    // past stay). The ONLY thing that outranks it is a human typing directly into the
    // field on this screen (_natUserEdited, set by the input's oninput handler below).
    // Room number is primary — same reasoning as Origin of Travel above. Name is only
    // a fallback for guests with no real room yet.
    if (!g._natUserEdited) {
      let rawNat = hasRealRoom ? _originNatRoomMap[roomKey] : undefined;
      if (!rawNat) rawNat = _originNatMap[nameKey];
      if (!rawNat) rawNat = _originNatBagMap[_natNameKey(g.name)];
      if (rawNat && rawNat !== g.nat) {
        g.nat = rawNat;
        g._natFromXML = true;
        g._natFromAI  = false;
        g._natAIUnsure = false;
        g._fromMemory = false;
        filledNat++;
        if (typeof gmOnEdit === 'function') gmOnEdit(g.name, 'nat', rawNat);
      }
    }
  });
  return { filledOrigin, filledNat };
}

// Applies the XML data to whichever guest lists are currently loaded —
// Arrivals and/or Purpose of Stay — and re-renders whichever one changed.
function _applyOriginToPurpose() {
  const purposeResult  = _applyOriginToGuestList(purposeGuests);
  const arrivalsResult = _applyOriginToGuestList(arrGuests);
  const filledNat    = purposeResult.filledNat    + arrivalsResult.filledNat;
  const filledOrigin = purposeResult.filledOrigin + arrivalsResult.filledOrigin;
  const parts = [];
  if (filledNat)    parts.push(`Nationality filled for ${filledNat}`);
  if (filledOrigin) parts.push(`Origin of Travel filled for ${filledOrigin}`);
  if (parts.length) showToast(`✦ ${parts.join(' · ')}`, 'ok');
  if (purposeResult.filledNat  || purposeResult.filledOrigin)  purposeRender();
  if (arrivalsResult.filledNat || arrivalsResult.filledOrigin) arrRender();
  _renderXmlCoverage();
  _renderSourceWarning();
}

// A toast disappears before it can answer "why is this one still empty?".
// This stays on the panel and names the guests the XML could not reach, so
// the gap is visible as a fact about the reports rather than a mystery.
// ── Booking Source repair ─────────────────────────────────
// Guests loaded before the column-matching fix can be holding a country in
// the Booking Source field, read from the wrong column. The value is wrong
// either way, so it is cleared rather than left standing as a plausible
// looking lie — but only where it is provably not a booking source, and
// never silently: the panel says how many and offers the button.
function _isCountryValue(v) {
  const s = String(v || '').trim();
  if (!s) return false;
  // "UAE - Dubai" / "India - Mumbai" — a country-city address, never a source
  const head = s.split(/\s*[-–—/,]\s*/)[0].trim();
  const test = t => {
    const k = String(t).trim().toLowerCase();
    if (!k) return false;
    if (typeof EXCEL_LOWER !== 'undefined' && EXCEL_LOWER[k]) return true;
    if (/^(uae|u\.a\.e\.?|usa|u\.s\.a\.?|uk)$/i.test(k)) return true;
    if (typeof _shortCountry === 'function' && typeof EXCEL_LOWER !== 'undefined') {
      return !!EXCEL_LOWER[_shortCountry(t).toLowerCase()];
    }
    return false;
  };
  return test(s) || test(head);
}

function _purposeBadSources() {
  return purposeGuests.filter(g => {
    const s = String(g.source || '').trim();
    if (!s) return false;
    // A real booking source is never a country. Matching the guest's own
    // nationality or origin is the same tell from the other direction.
    if (_isCountryValue(s)) return true;
    const same = x => x && String(x).trim().toLowerCase() === s.toLowerCase();
    return same(g.nat) || same(g.originOfTravel);
  });
}

function purposeFixSources() {
  const bad = _purposeBadSources();
  if (!bad.length) { showToast('No booking sources look wrong', 'info'); return; }
  bad.forEach(g => { g._srcWas = g.source; g.source = ''; });
  purposeRender();
  savePurpose(purposeGuests);
  addPurposeLog('Purpose', `Cleared ${bad.length} booking source${bad.length===1?'':'s'} that held a country, not a source`);
  showToast(`✓ Cleared ${bad.length} wrong booking source${bad.length===1?'':'s'} — reload the report to fill them`, 'ok');
}

function _renderSourceWarning() {
  const box = document.getElementById('purposeSrcWarn');
  if (!box) return;
  const bad = _purposeBadSources();
  if (!bad.length) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  box.innerHTML = `<b>${bad.length}</b> guest${bad.length===1?' has':'s have'} a country in <b>Booking Source</b> `
    + `(${escapeHtml(bad.slice(0,4).map(g => g.source).join(', '))}${bad.length>4?'…':''}) — read from the wrong report column. `
    + `<button class="btn sm rose" onclick="purposeFixSources()" style="margin-left:6px;">Clear them</button>`
    + `<div style="margin-top:5px;font-size:0.62rem;color:var(--text3);">Then re-load your Opera report — the column matching is fixed, so it will read the real Booking Source.</div>`;
}

function _renderXmlCoverage() {
  const box = document.getElementById('purposeXmlCoverage');
  if (!box) return;
  const loaded = Object.keys(_originNatMap).length || Object.keys(_originNatRoomMap).length
              || Object.keys(_originNatBagMap).length;
  if (!loaded || !purposeGuests.length) { box.style.display = 'none'; return; }

  const missing = purposeGuests.filter(g => !g.nat);
  const have    = purposeGuests.length - missing.length;
  box.style.display = 'block';
  if (!missing.length) {
    box.className = 'xml-cov ok';
    box.innerHTML = `✓ Every one of the ${purposeGuests.length} guests has a nationality from the Vicas XML.`;
    return;
  }
  box.className = 'xml-cov warn';
  const list = missing.map(g => `${escapeHtml(String(g.room || '?'))} ${escapeHtml(g.name || '')}`).join(' · ');
  box.innerHTML = `<b>${have} of ${purposeGuests.length}</b> guests have a passport nationality from Vicas. `
    + `<b>${missing.length}</b> are not in it — they had not been registered with immigration when you pulled the file.`
    + `<div style="margin-top:5px;">Pull the Vicas XML again later and load it in the same box: it <b>adds to</b> what is already here `
    + `rather than replacing it, so only the gaps get filled and nothing already matched is lost.</div>`
    + `<div class="xml-cov-list">${list}</div>`;
}

// ── ARRIVALS ──────────────────────────────────────────────

// ── Shared log helper ─────────────────────────────────────
function addArrLog(action, detail) {
  const t = new Date().toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
  const entry = { action, detail, time: t, ts: Date.now() };
  arrLog.unshift(entry);
  if (arrLog.length > 100) arrLog.pop();
  fbPushLog('arrLog/log', entry, 100).then(v => { if (v) { arrLog = v; renderArrLog(); } });
  renderArrLog();
}

function renderArrLog() {
  const wrap  = document.getElementById('arrLogWrap');
  const body  = document.getElementById('arrLogBody');
  const badge = document.getElementById('arrLogCount');
  if (!wrap) return;
  if (!arrLog.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  if (badge) badge.textContent = arrLog.length;
  const icons = {
    'Loaded':'📥', 'Added':'➕', 'Removed':'✕', 'Purpose':'🔄',
    'Cleared':'🗑️', 'AI Nat':'✦', 'Exported':'📤', 'Synced':'🔁',
  };
  const cls = {
    'Loaded':'log-act-ext', 'Added':'log-act-co', 'Removed':'log-act-late',
    'Purpose':'log-act-ext', 'Cleared':'log-act-late', 'AI Nat':'log-act-co',
    'Exported':'log-act-ext', 'Synced':'log-act-co',
  };
  if (body) body.innerHTML = arrLog.map((l, li) => `
    <div class="log-row">
      <span class="log-action ${cls[l.action] || ''}">${icons[l.action] || '·'} ${l.action}</span>
      <span class="log-name">${escapeLogText(l.detail)}</span>
      <span class="log-time">${l.time}</span>
    </div>`).join('');
}

function escapeLogText(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

function arrKpiUpdate() {
  const t   = arrGuests.length;
  const l   = arrGuests.filter(g => g.purpose === 'Leisure').length;
  const b   = arrGuests.filter(g => g.purpose === 'Business').length;
  const avg = t ? Math.round(arrGuests.reduce((s, g) => s + Number(g.nights), 0) / t) : 0;
  ['ak-total','ak-leisure','ak-business','ak-nights'].forEach((id, i) => {
    const el = document.getElementById(id); if (el) el.textContent = [t,l,b,avg][i];
  });
  const badge = document.getElementById('badge-arrivals'); if (badge) badge.textContent = t || '0';
}

function arrRemoveGuest(i) {
  const g = arrGuests[i];
  arrGuests.splice(i, 1);
  arrRender(); saveArrivals(arrGuests);
  addArrLog('Removed', `${g.name} — Room ${g.room}`);
}

function arrChangePurpose(i, val) {
  const prev = arrGuests[i].purpose;
  arrGuests[i].purpose = val;
  arrRender(); saveArrivals(arrGuests);
  addArrLog('Purpose', `${arrGuests[i]?.name || 'Guest'}: ${prev} → ${val}`);
}

function arrRender() {
  const search   = (document.getElementById('arrSearch')?.value || '').toLowerCase();
  const filtered = arrGuests.filter(g => {
    const mf  = arrFilter_ === 'all' || g.purpose === arrFilter_;
    const msf = arrSrcFilter_ === 'all' || sourceCategory(g.source) === arrSrcFilter_;
    const ms  = !search || [g.room,g.conf,g.name,g.nat,g.source].join(' ').toLowerCase().includes(search);
    return mf && msf && ms;
  });
  const tbody = document.getElementById('arrTable'); if (!tbody) return;
  if (!arrGuests.length) {
    tbody.innerHTML = '<tr><td colspan="10" style="text-align:center;padding:36px;font-family:var(--mono);font-size:0.7rem;color:var(--text3);">No arrivals loaded. Paste Opera data or upload a file above.</td></tr>';
    arrRenderCards([]); arrKpiUpdate(); return;
  }
  tbody.innerHTML = filtered.map(g => {
    const i = arrGuests.indexOf(g);
    const srcCat = sourceCategory(g.source);
    return `<tr class="${g.purpose==='Leisure'?'leisure-row':''}">
      <td><input value="${escapeHtml(g.room)}"
        oninput="arrGuests[${i}].room=this.value"
        onblur="debounceSaveArrivals()"
        style="width:46px;"/></td>
      <td><input value="${escapeHtml(g.conf)}"
        oninput="arrGuests[${i}].conf=this.value"
        onblur="debounceSaveArrivals()"
        style="width:86px;"/></td>
      <td><input value="${escapeHtml(g.name)}"
        oninput="arrGuests[${i}].name=this.value"
        onblur="arrGuests[${i}].name=this.value.toUpperCase();this.value=arrGuests[${i}].name;debounceSaveArrivals()"
        style="width:165px;"/></td>
      <td><select onchange="arrChangePurpose(${i},this.value)">
        ${['Business','Leisure','Flight'].map(p=>`<option${g.purpose===p?' selected':''}>${p}</option>`).join('')}
      </select></td>
      <td><input type="number" value="${escapeHtml(g.nights)}"
        oninput="arrGuests[${i}].nights=this.value"
        onblur="arrKpiUpdate();debounceSaveArrivals()"
        style="width:42px;"/></td>
      <td><div style="display:flex;gap:3px;align-items:center;">
        <input value="${escapeHtml(g.nat)}"
          oninput="arrGuests[${i}].nat=this.value"
          onblur="gmOnEdit(arrGuests[${i}].name,'nat',this.value);debounceSaveArrivals()"
          style="width:86px;${g._fromMemory?'border-color:var(--sky);':''}"/>
        <button class="icon-btn ai-btn" onclick="aiOneGuest(${i},'arr')" title="AI guess">✦</button>
      </div></td>
      <td><input value="${escapeHtml(g.email)}"
        oninput="arrGuests[${i}].email=this.value"
        onblur="gmOnEdit(arrGuests[${i}].name,'email',this.value);debounceSaveArrivals()"
        style="width:138px;${g._fromMemory?'border-color:var(--sky);':''}"/></td>
      <td><div style="display:flex;align-items:center;gap:5px;">
        <input value="${escapeHtml(g.source)}"
          oninput="arrGuests[${i}].source=this.value;_updateSrcBadge('src-badge-a-${i}',this.value)"
          onblur="debounceSaveArrivals()"
          title="Free text — categorised automatically as Walk-in / ALL App / OTA / Corporate / Other"
          style="width:82px;"/>
        <span class="src-badge ${srcCat}" id="src-badge-a-${i}">${SOURCE_CATEGORIES[srcCat].label}</span>
      </div></td>
      <td><input value="${escapeHtml(g.remarks)}"
        oninput="arrGuests[${i}].remarks=this.value"
        onblur="debounceSaveArrivals()"
        style="width:86px;"/></td>
      <td><button class="icon-btn" onclick="arrRemoveGuest(${i})">✕</button></td>
    </tr>`;
  }).join('');
  arrRenderCards(filtered);
  arrKpiUpdate();
}

// Phones: a compact list — one line per guest (room, name, what is missing,
// purpose). Tap the line to open the guest and edit everything.
const _pcOpen = new Set();
function hoToggleGuestTable(button) {
  const panel = button.closest('.panel');
  const table = panel.classList.toggle('ho-show-guest-table');
  button.setAttribute('aria-pressed', String(table));
  button.textContent = table ? 'Show cards' : 'Show table';
}
const _pcKey = (kind, g) => kind + ':' + (g.conf || '') + ':' + (g.room || '') + ':' + (g.name || '');
function _pcRowHead(kind, i, g, flags) {
  const key = _pcKey(kind, g), open = _pcOpen.has(key);
  const p = g.purpose || 'Business';
  const detailId = 'pc-' + kind + '-' + i;
  return `<div class="pc-card pc-row ${p === 'Leisure' ? 'leisure' : p === 'Flight' ? 'flight' : ''} ${open ? 'open' : ''}" data-k="${escapeHtml(key)}">
    <button type="button" class="pc-line" data-shell-nav aria-expanded="${open}" aria-controls="${detailId}" onclick="pcToggle(this)">
      <span class="pc-room">Room ${escapeHtml(g.room || '—')}</span>
      <span class="pc-mid"><span class="pc-name">${escapeHtml(g.name || 'Name not recorded')}</span>
        <span class="pc-flags">${flags.length ? 'Missing: ' + escapeHtml(flags.join(', ')) : 'Details complete'}</span></span>
      <span class="pc-pill ${p.toLowerCase()}">${escapeHtml(p)}</span><span class="pc-chev" aria-hidden="true">›</span>
    </button>`;
}
function pcToggle(el) {
  const card = el.closest('.pc-row');
  const k = card.dataset.k;
  if (_pcOpen.has(k)) _pcOpen.delete(k); else _pcOpen.add(k);
  card.classList.toggle('open');
  el.setAttribute('aria-expanded', String(card.classList.contains('open')));
}

// Phones: one card per arriving guest instead of the 10-column table
function arrRenderCards(list) {
  const box = document.getElementById('arrCards');
  if (!box) return;
  if (!arrGuests.length) { box.innerHTML = ''; return; }
  if (!list.length) { box.innerHTML = '<div class="pc-empty">No guest matches this filter.</div>'; return; }
  const f = (i, key, label, extra = '', type = 'text') => `
    <label class="pc-f"><span>${label}</span>
      <input type="${type}" value="${escapeHtml(arrGuests[i][key] || '')}" ${extra}
        oninput="arrGuests[${i}].${key}=this.value" onblur="debounceSaveArrivals()"></label>`;
  box.innerHTML = list.map(g => {
    const i = arrGuests.indexOf(g);
    const srcCat = sourceCategory(g.source);
    const noEmail = !g.email || !String(g.email).includes('@');
    const flags = [noEmail ? 'email' : '', !g.nat ? 'nationality' : ''].filter(Boolean);
    return `${_pcRowHead('arr', i, g, flags)}
      <div class="pc-more" id="pc-arr-${i}">
      <div class="pc-seg">${['Business', 'Leisure', 'Flight'].map(p =>
        `<button class="${g.purpose === p ? 'on' : ''}" onclick="arrChangePurpose(${i},'${p}')">${p}</button>`).join('')}</div>
      <div class="pc-grid">
        <label class="pc-f"><span>Nationality</span>
          <div style="display:flex;gap:6px;"><input value="${escapeHtml(g.nat || '')}" style="flex:1;${g.nat ? '' : 'border-color:var(--amber);'}"
            oninput="arrGuests[${i}].nat=this.value" onblur="gmOnEdit(arrGuests[${i}].name,'nat',this.value);debounceSaveArrivals()">
          <button class="pc-ai" onclick="aiOneGuest(${i},'arr')" title="Guess with AI">✦</button></div></label>
        ${f(i, 'nights', 'Nights', 'onchange="arrKpiUpdate()"', 'number')}
        <label class="pc-f pc-wide"><span>Email</span>
          <input type="email" value="${escapeHtml(g.email || '')}" style="${noEmail ? 'border-color:var(--amber);' : ''}" oninput="arrGuests[${i}].email=this.value"
            onblur="gmOnEdit(arrGuests[${i}].name,'email',this.value);debounceSaveArrivals()"></label>
        <label class="pc-f"><span>Source <span class="src-badge ${srcCat}">${SOURCE_CATEGORIES[srcCat].label}</span></span>
          <input value="${escapeHtml(g.source || '')}" oninput="arrGuests[${i}].source=this.value" onblur="debounceSaveArrivals()"></label>
        ${f(i, 'conf', 'Confirmation #')}
        <div class="pc-wide">${f(i, 'remarks', 'Remarks')}</div>
      </div>
      <button class="pc-del-wide" onclick="arrRemoveGuest(${i})">✕ Remove guest</button>
      </div>
    </div>`;
  }).join('');
}

function arrFilter(f, el) {
  arrFilter_ = f;
  document.querySelectorAll('[data-af]').forEach(c => c.classList.remove('on'));
  el.classList.add('on');
  arrRender();
}

// ── Source-category filter (Walk-in / ALL App / OTA / Corporate / Other) —
// mirrors purposeFilterSrc() so Arrivals and Purpose of Stay behave the same ──
function arrFilterSrc(f, el) {
  arrSrcFilter_ = f;
  document.querySelectorAll('[data-asf]').forEach(c => c.classList.remove('on'));
  el.classList.add('on');
  arrRender();
}

/** Fills EMPTY nationality fields only: the real AI brain reads the names and only
 *  confident answers are written; the rest stay blank and amber-flagged for the
 *  passport check. Offline it falls back to the old name lists. Never overwrites. */
async function _aiNatFill(guests) {
  const miss = guests.filter(g => !g.nat);
  if (!miss.length) return { filled: 0, unsure: 0, offline: false, none: true };
  let filled = 0, unsure = 0, offline = false;
  let ai = null;
  if (typeof aiNatBatch === 'function') {
    try { ai = await aiNatBatch(miss.slice(0, 60).map(g => g.name)); } catch (_) { ai = null; }
  }
  if (ai) {
    miss.forEach(g => {
      const hit = ai[String(g.name || '').trim().toUpperCase()];
      if (hit && hit.sure && hit.nat) { g.nat = hit.nat; g._natFromAI = true; g._natAIUnsure = false; filled++; }
      else { g._natAIUnsure = true; unsure++; }
    });
  } else {
    offline = true;
    miss.forEach(g => {
      const guessed = guessNat(g.name);
      if (guessed) { g.nat = guessed; g._natFromAI = true; g._natAIUnsure = false; filled++; }
      else { g._natAIUnsure = true; unsure++; }
    });
  }
  return { filled, unsure, offline, none: false };
}

async function runAINat_arr() {
  setSpinner('aiSpinArr', true);
  const r = await _aiNatFill(arrGuests);
  arrRender();
  setSpinner('aiSpinArr', false);
  saveArrivals(arrGuests);
  if (r.none) { addArrLog('AI Nat', 'Every arrival already has a nationality'); return r; }
  addArrLog('AI Nat', `AI filled ${r.filled} nationalit${r.filled === 1 ? 'y' : 'ies'}${r.unsure ? ` · ${r.unsure} left blank for the passport check` : ''}${r.offline ? ' · offline name lists' : ' · real AI brain'}`);
  return r;
}

async function aiOneGuest(i, list) {
  const guests = list === 'arr' ? arrGuests : purposeGuests;
  const nat    = guessNat(guests[i].name);
  if (nat) { guests[i].nat = nat; guests[i]._natFromXML = false; guests[i]._natFromAI = true; }
  arrRender(); purposeRender();
}

// Header matching for Opera exports. Substring matching alone is dangerous:
// "SOURCE" also matches "SOURCE COUNTRY", and whichever such column happens to
// come first silently becomes the booking source. Exact matches are therefore
// tried across every header before any substring match is considered.
function _colIndex(hdrs, ...names) {
  for (const n of names) {
    const exact = hdrs.findIndex(h => h === n);
    if (exact >= 0) return exact;
  }
  for (const n of names) {
    const loose = hdrs.findIndex(h => h.includes(n));
    if (loose >= 0) return loose;
  }
  return -1;
}

// Names the column each field was read from, so a wrong pick is visible at a
// glance instead of showing up later as a country in the Booking Source
// column with no way to tell where it came from.
function _showColumnMap(hdrs, map) {
  const box = document.getElementById('purposeColMap');
  if (!box) return;
  const parts = Object.entries(map).map(([label, i]) =>
    `<span class="colmap-item"><b>${escapeHtml(label)}</b> ← ${i >= 0 ? escapeHtml(hdrs[i]) : '<i>not found</i>'}</span>`);
  box.innerHTML = `<div class="colmap-title">Columns read from your report</div>${parts.join('')}`;
  // 'flex', not 'block': the stylesheet lays this out with flex + gap, and an
  // inline display would override it, collapsing every item onto one line
  // with no spacing.
  box.style.display = 'flex';
}

function loadArrivals() {
  const raw = document.getElementById('arrInput').value.trim();
  if (!raw) { alert('Please paste data first.'); return; }
  const lines = raw.split('\n').filter(l => l.trim());
  if (lines.length < 2) { alert('Not enough data.'); return; }
  // Auto-detect delimiter — tab-delimited Opera paste, or a quoted comma CSV
  // (e.g. Arrivals_Opera.csv) — handle both instead of assuming tabs.
  const delim     = lines[0].includes('\t') ? '\t' : ',';
  const splitLine = delim === '\t' ? (l => l.split('\t')) : parseCSVLine;
  const hdrs = splitLine(lines[0]).map(h => h.replace(/"/g,'').trim().toUpperCase());
  const ci   = (...n) => _colIndex(hdrs, ...n);
  const rI=ci('ROOM'),nI=ci('NAME'),niI=ci('NIGHT'),cI=ci('CONFIRMATION NUMBER','CONFIRMATION_NO','CONFIRM'),
        taI=ci('TRAVEL AGENT','TRAVEL'),coI=ci('COMPANY'),srcI=ci('BOOKING SOURCE','SOURCE'),
        eI=ci('EMAIL','E-MAIL'), natI=ci('NATIONALITY','COUNTRY','NATION','NAT');
  if (rI < 0 || nI < 0) { alert('Could not find Room/Name columns.'); return; }
  _showColumnMap(hdrs, { Room:rI, Name:nI, 'Conf.':cI, Nights:niI, Email:eI,
                         'Travel Agent':taI, Company:coI, 'Booking Source':srcI, Nationality:natI, 'How you hear about us':window.PurposeReferral?.headerIndex(hdrs)??-1 });
  const guests = [];
  for (let i = 1; i < lines.length; i++) {
    const p    = splitLine(lines[i]);
    const room = (p[rI]||'').replace(/"/g,'').trim();
    const rn   = (p[nI]||'').replace(/"/g,'').trim();
    if (!room || !rn) continue;
    guests.push({ room, conf:cI>=0?(p[cI]||'').replace(/"/g,'').trim():'', name:cleanName(rn), purpose:'Business',
      nights:niI>=0?parseInt(p[niI])||1:1, nat: natI>=0 ? (p[natI]||'').replace(/"/g,'').trim() : '', email: (eI>=0 && (p[eI]||'').trim()) ? (p[eI]||'').replace(/"/g,'').trim() : 'No@email.com',
      source:cleanSource(taI>=0?(p[taI]||'').replace(/"/g,'').trim():'', coI>=0?(p[coI]||'').replace(/"/g,'').trim():'', srcI>=0?(p[srcI]||'').replace(/"/g,'').trim():''),
      howHeard: window.PurposeReferral?.read(p,hdrs)||'', remarks:'' });
  }
  if (!guests.length) { alert('No guests found.'); return; }
  arrGuests = guests;
  _applyOriginToPurpose();   // re-apply any already-loaded XML instantly — don't discard it
  arrRender();
  // Real XML data (Vicas/Inhouse) first — it's ground truth, not a guess.
  // AI guesser only fills whoever wasn't matched; memory tops that off.
  setTimeout(() => {
    runAINat_arr().then(() => {
      if (typeof gmAutoFill === 'function') gmAutoFill(arrGuests);
      arrRender();
      _promptForOriginXml();   // ask for report #2 (the nationality XML) if not loaded yet
    });
  }, 300);
  addArrLog('Loaded', `${guests.length} guests loaded from paste`);
  logActivity('arrivals_loaded', `${guests.length} guests`);
}

function clearArrivals() { arrGuests = []; arrRender(); saveArrivals([]); addArrLog('Cleared', 'All arrivals cleared'); logActivity('arrivals_cleared', ''); }

function exportArrivals() {
  const rows = [['Room','Conf.','Name','Purpose','Nights','Nationality','Email','Source','Remarks']];
  arrGuests.forEach(g => rows.push([g.room,g.conf,g.name,g.purpose,g.nights,g.nat,g.email,g.source,g.remarks]));

  const styles = [
    {},
    { bold:true, color:'FFFFFF', fill:'1F4E79', align:'center' },
    { bold:true, fill:'FFFF00' },
  ];
  const walkIn = arrGuests.map(g =>
    typeof sourceCategory === 'function' && sourceCategory(g.source) === 'walkin');

  writeStyledXlsx(
    'Arrivals_' + hoLocalISO() + '.xlsx',
    'Arrivals', rows,
    (r) => r === 0 ? 1 : (walkIn[r - 1] ? 2 : 0),
    styles,
    [8,16,28,14,8,14,26,20,18]);

  const n = walkIn.filter(Boolean).length;
  addArrLog('Exported', `${arrGuests.length} guests exported to Excel${n ? ` — ${n} walk-in${n===1?'':'s'} highlighted` : ''}`);
}

// ── PURPOSE OF STAY ───────────────────────────────────────

function addPurposeLog(action, detail) {
  const t = new Date().toLocaleTimeString('en-GB', { hour:'2-digit', minute:'2-digit' });
  const entry = { action, detail, time: t, ts: Date.now() };
  purposeLog.unshift(entry);
  if (purposeLog.length > 100) purposeLog.pop();
  fbPushLog('purposeLog/log', entry, 100).then(v => { if (v) { purposeLog = v; renderPurposeLog(); } });
  renderPurposeLog();
}

function renderPurposeLog() {
  const wrap  = document.getElementById('purposeLogWrap');
  const body  = document.getElementById('purposeLogBody');
  const badge = document.getElementById('purposeLogCount');
  if (!wrap) return;
  if (!purposeLog.length) { wrap.style.display = 'none'; return; }
  wrap.style.display = 'block';
  if (badge) badge.textContent = purposeLog.length;
  const icons = { 'Loaded':'📥','Added':'➕','Removed':'✕','Purpose':'🔄','Cleared':'🗑️','AI Nat':'✦','Exported':'📤','Synced':'🔁','Emails':'📧' };
  const cls   = { 'Loaded':'log-act-ext','Added':'log-act-co','Removed':'log-act-late','Purpose':'log-act-ext','Cleared':'log-act-late','AI Nat':'log-act-co','Exported':'log-act-ext','Synced':'log-act-co','Emails':'log-act-co' };
  if (body) body.innerHTML = purposeLog.map(l => `
    <div class="log-row">
      <span class="log-action ${cls[l.action] || ''}">${icons[l.action] || '·'} ${l.action}</span>
      <span class="log-name">${escapeLogText(l.detail)}</span>
      <span class="log-time">${l.time}</span>
    </div>`).join('');
}

function purposeRemoveGuest(i) {
  const g = purposeGuests[i];
  purposeGuests.splice(i, 1);
  purposeRender(); savePurpose(purposeGuests);
  addPurposeLog('Removed', `${g.name} — Room ${g.room}`);
}

function purposeChangePurpose(i, val) {
  const prev = purposeGuests[i].purpose;
  purposeGuests[i].purpose = val;
  purposeKpiUpdate(); purposeRender(); savePurpose(purposeGuests);
  addPurposeLog('Purpose', `${purposeGuests[i]?.name || 'Guest'}: ${prev} → ${val}`);
}

function editPurposeTitle() {
  const t = prompt('Report title:', _purposeTitle);
  if (t) { _purposeTitle = t; const el = document.getElementById('purposeTitle'); if (el) el.textContent = t; }
}

function purposeKpiUpdate() {
  const t = purposeGuests.length;
  ['pk-total','pk-biz','pk-lei'].forEach((id, i) => {
    const el = document.getElementById(id);
    if (el) el.textContent = [t, purposeGuests.filter(g=>g.purpose==='Business').length, purposeGuests.filter(g=>g.purpose==='Leisure').length][i];
  });
  const badge = document.getElementById('badge-purpose'); if (badge) badge.textContent = t || '0';
}

function purposeMergeHeard(incoming, previous = purposeGuests) {
  const conf = g => String(g.conf || '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  const person = g => String(g.name || '').replace(/\s+/g, ' ').trim().toUpperCase();
  return incoming.filter(g => !_isPmRoom(g.room)).map(g => {
    const next = {...g};
    if (String(next.howHeard || '').trim()) return next;
    const c = conf(next), candidates = (previous || []).filter(old => c && conf(old) ? c === conf(old) : String(next.room || '') === String(old.room || '') && person(next) && person(next) === person(old));
    if (candidates.length === 1 && String(candidates[0].howHeard || '').trim()) {
      for (const field of ['howHeard','_howHeardGenerated','_howHeardGeneratedValue']) if (candidates[0][field] !== undefined) next[field] = candidates[0][field];
    }
    return next;
  });
}
function purposeChangeHeard(i, value) {
  const guest = purposeGuests[i]; if (!guest) return;
  guest.howHeard = String(value || ''); guest._howHeardGenerated = false; delete guest._howHeardGeneratedValue;
  debounceSavePurpose();
}
function purposeRandomizeHeard(percent) {
  if (!purposeGuests.length) { showToast('No guests loaded', 'err'); return; }
  if (!window.PurposeReferral) { showToast('Refresh the app to load referral suggestions.', 'err'); return; }
  const key = 'purpose_heard_pct_v1:' + (typeof HOTEL_ID !== 'undefined' ? HOTEL_ID : 'local');
  let saved = '80'; try { saved = localStorage.getItem(key) || saved; } catch (_) {}
  const input = typeof percent === 'number' ? percent : prompt('Walk-ins: percent Online search (0–100). Only blank answers are filled; entered answers stay unchanged:', saved);
  if (input === null) return;
  try {
    if (String(input).trim() === '') throw Error('Enter a percentage from 0 to 100.');
    const result = window.PurposeReferral.fill(purposeGuests, {walkinOnlinePercent:Number(input)});
    try { localStorage.setItem(key, String(input)); } catch (_) {}
    if (!result.filled) { showToast('No blank answers to fill. Your existing answers are unchanged.', 'info'); return result; }
    purposeRender(); savePurpose(purposeGuests);
    addPurposeLog('How you hear about us', `Filled ${result.filled} blank answers · ${result.walkin.online}/${result.walkin.eligible} walk-ins Online search · ${result.preserved} existing answers kept`);
    showToast(`✓ ${result.filled} suggestions saved · existing answers kept`, 'ok'); return result;
  } catch (error) { showToast(error.message || 'The answers could not be filled.', 'err'); }
}
function purposeBusinessISO() {
  if (window.PurposeBusinessDate) return window.PurposeBusinessDate.resolve();
  return new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Dubai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
function purposeRenderDate() {
  const date = _purposeDay(), label = document.getElementById('purposeBusinessLabel'), input = document.getElementById('purposeBusinessDate');
  if (label) label.textContent = date.toLocaleDateString('en-GB', {weekday:'long',day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});
  if (input && document.activeElement !== input) input.value = purposeBusinessISO();
  const info = window.PurposeBusinessDate?.info(), status = document.getElementById('purposeDateStatus'), follow = document.getElementById('purposeUseOpera');
  const readonly = typeof currentProfile !== 'undefined' && currentProfile?.role === 'readonly';
  if (input) input.disabled = readonly;
  if (follow) { follow.disabled = readonly; follow.setAttribute('aria-pressed', String(info?.mode !== 'manual')); follow.textContent = info?.mode === 'manual' ? 'Use Opera date' : 'Following Opera'; }
  if (status) {
    const received = info?.operaAt ? new Date(info.operaAt).toLocaleString('en-GB', {day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Dubai'})+' Dubai' : '';
    status.textContent = info?.mode === 'manual' ? 'Manual date · stays until you choose Use Opera date.'+(info.operaDate?' Opera: '+info.operaDate+'.':'')
      : info?.source === 'opera' ? 'From Opera'+(received?' · last received '+received:'')+'. Updates when its business day changes.'
      : 'Waiting for Opera’s business date. Saved date kept; open Opera or choose a report date.';
  }
  document.querySelectorAll('#purposeTable tr').forEach(row=>{if(row.children.length<2)return;row.children[0].textContent=date.toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'});row.children[1].textContent=date.toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'});});
  const options = document.getElementById('purposeHowHeardOptions');
  if (options && window.PurposeReferral && !options.children.length) options.innerHTML = window.PurposeReferral.options.map(value=>`<option value="${escapeHtml(value)}"></option>`).join('');
}
function purposeSetBusinessDate(value) {
  if (!window.PurposeBusinessDate || !window.PurposeBusinessDate.validISO(value)) { showToast('Choose a valid report date.', 'err'); const input=document.getElementById('purposeBusinessDate');if(input)input.value=purposeBusinessISO();purposeRenderDate(); return; }
  if (typeof currentProfile === 'undefined' || !currentProfile || currentProfile.role === 'readonly') { showToast('Your role cannot change the report date.', 'err'); purposeRenderDate(); return; }
  if (!window.PurposeBusinessDate.observe(value, {source:'manual'})) { const input=document.getElementById('purposeBusinessDate');if(input)input.value=purposeBusinessISO();purposeRenderDate(); return; }
  purposeRenderDate(); showToast('Report date set to '+value+'. It stays until you choose Use Opera date.', 'ok');
}
function purposeUseOperaDate() {
  if (typeof currentProfile === 'undefined' || !currentProfile || currentProfile.role === 'readonly') { showToast('Your role cannot change the report date.', 'err'); return; }
  window.PurposeBusinessDate?.useOpera(); purposeRenderDate();
  showToast(window.PurposeBusinessDate?.info().operaDate ? 'Report follows Opera’s business date.' : 'Waiting for Opera’s business date. Open the linked Opera tab.', 'info');
}
// Date/freshness updates touch labels and Day/Date cells only. A reader
// heartbeat must never rebuild the guest list or disturb an open input.
window.addEventListener('purpose-business-date', purposeRenderDate);

function purposeRender() {
  purposeRenderDate();
  const search   = (document.getElementById('purposeSearch')?.value || '').toLowerCase();
  const filtered = purposeGuests.filter(g => {
    const mf  = purposeFilter_ === 'all' || g.purpose === purposeFilter_;
    const msf = purposeSrcFilter_ === 'all' || sourceCategory(g.source) === purposeSrcFilter_;
    const mo  = purposeOriginFilter_ !== 'missing' || !g.originOfTravel;
    const ms  = !search || [g.room,g.conf,g.name,g.nat,g.source,g.originOfTravel,g.howHeard].join(' ').toLowerCase().includes(search);
    return mf && msf && mo && ms;
  });
  const tbody = document.getElementById('purposeTable'); if (!tbody) return;
  if (!purposeGuests.length) {
    tbody.innerHTML = `<tr><td colspan="14" style="text-align:center;padding:28px 36px;">
      <div style="font-family:var(--mono);font-size:0.7rem;color:var(--text3);margin-bottom:14px;">
        No guests loaded. Sync from Arrivals, upload a file, or add manually.
      </div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
        <button class="btn mint" onclick="syncFromArrivals()" style="font-size:0.72rem;">↑ Sync from Arrivals</button>
        <button class="btn gold" onclick="openAddGuest('purpose')" style="font-size:0.72rem;">+ Add Guest Manually</button>
      </div>
    </td></tr>`;
    purposeRenderCards([]); purposeKpiUpdate(); return;
  }
  // Every row and export use the same saved Opera business day.
  const _dayName = _purposeDay().toLocaleDateString('en-GB', { weekday: 'long', timeZone:'UTC' });
  const _dateStr = _purposeDay().toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
  tbody.innerHTML = filtered.map(g => {
    const i      = purposeGuests.indexOf(g);
    const origin = g.originOfTravel || '';
    // Visual cue: green border if filled from XML, orange if blank
    const originStyle = origin
      ? 'border-color:var(--mint);'
      : (Object.keys(_originMap).length ? 'border-color:var(--amber);' : '');
    const srcCat = sourceCategory(g.source);
    return `<tr class="${g.purpose==='Leisure'?'leisure-row':''}">
      <td style="font-family:var(--mono);font-size:0.68rem;color:var(--text2);white-space:nowrap;">${_dayName}</td>
      <td style="font-family:var(--mono);font-size:0.68rem;color:var(--text2);white-space:nowrap;">${_dateStr}</td>
      <td><input value="${escapeHtml(g.room)}"
        oninput="purposeGuests[${i}].room=this.value"
        onblur="debounceSavePurpose()"
        style="width:46px;"/></td>
      <td><input value="${escapeHtml(g.conf)}"
        oninput="purposeGuests[${i}].conf=this.value"
        style="width:86px;"/></td>
      <td><input value="${escapeHtml(g.name)}"
        oninput="purposeGuests[${i}].name=this.value"
        onblur="purposeGuests[${i}].name=this.value.toUpperCase();this.value=purposeGuests[${i}].name;debounceSavePurpose()"
        style="width:165px;"/></td>
      <td><select onchange="purposeChangePurpose(${i},this.value)">
        ${['Business','Leisure','Flight'].map(p=>`<option${g.purpose===p?' selected':''}>${p}</option>`).join('')}
      </select></td>
      <td><input type="number" value="${escapeHtml(g.nights)}"
        oninput="purposeGuests[${i}].nights=this.value"
        onblur="purposeKpiUpdate();debounceSavePurpose()"
        style="width:42px;"/></td>
      <td><div style="display:flex;gap:3px;align-items:center;">
        <input value="${escapeHtml(g.nat)}"
          oninput="purposeGuests[${i}].nat=this.value;purposeGuests[${i}]._natFromXML=false;purposeGuests[${i}]._natFromAI=false;purposeGuests[${i}]._natUserEdited=true;purposeGuests[${i}]._natSuspect=false;purposeGuests[${i}]._natAIUnsure=false;purposeGuests[${i}]._natWasUae='';"
          onblur="gmOnEdit(purposeGuests[${i}].name,'nat',this.value);debounceSavePurpose()"
          title="${_purposeNatTitle(g)}"
          style="width:86px;${_purposeNatBorder(g)}"/>
        <button class="icon-btn ai-btn" onclick="aiOneGuest(${i},'purpose')" title="AI">✦</button>
      </div></td>
      <td>
        <input value="${escapeHtml(origin)}"
          oninput="purposeGuests[${i}].originOfTravel=this.value"
          onblur="gmOnEdit(purposeGuests[${i}].name,'originOfTravel',this.value);debounceSavePurpose()"
          placeholder="—"
          title="Origin of Travel — loaded from Vicas/Inhouse XML"
          style="width:96px;${originStyle}"/>
      </td>
      <td><input value="${escapeHtml(g.email)}"
        oninput="purposeGuests[${i}].email=this.value"
        onblur="gmOnEdit(purposeGuests[${i}].name,'email',this.value);debounceSavePurpose()"
        style="width:138px;${g._fromMemory?'border-color:var(--sky);':''}"/></td>
      <td><div style="display:flex;align-items:center;gap:5px;">
        <input value="${escapeHtml(g.source)}"
          oninput="purposeGuests[${i}].source=this.value;_updateSrcBadge('src-badge-p-${i}',this.value)"
          onblur="debounceSavePurpose()"
          title="Free text — categorised automatically as Walk-in / ALL App / OTA / Corporate / Other"
          style="width:82px;"/>
        <span class="src-badge ${srcCat}" id="src-badge-p-${i}">${SOURCE_CATEGORIES[srcCat].label}</span>
      </div></td>
      <td><input value="${escapeHtml(g.howHeard || '')}" list="purposeHowHeardOptions" data-purpose-heard="${i}"
        oninput="purposeChangeHeard(${i},this.value)" onblur="debounceSavePurpose()"
        title="${g._howHeardGenerated ? 'Suggested answer — editable; saved until you change it.' : 'How you hear about us — entered answers stay unchanged.'}"
        placeholder="Choose or type…" style="width:155px;${g._howHeardGenerated?'border-color:var(--sky);':''}"/></td>
      <td><input value="${escapeHtml(g.remarks)}"
        oninput="purposeGuests[${i}].remarks=this.value"
        onblur="debounceSavePurpose()"
        style="width:86px;"/></td>
      <td><button class="icon-btn" onclick="purposeRemoveGuest(${i})">✕</button></td>
    </tr>`;
  }).join('');
  purposeRenderCards(filtered);
  purposeKpiUpdate();
}

/* Phone view: one card per guest, big fields, one-tap purpose switch.
   Same data and the same handlers as the table; CSS shows one or the other. */
function purposeRenderCards(list) {
  const box = document.getElementById('purposeCards');
  if (!box) return;
  if (!purposeGuests.length) { box.innerHTML = ''; return; }
  if (!list.length) { box.innerHTML = '<div class="pc-empty">No guest matches this filter.</div>'; return; }
  const f = (i, key, label, extra = '', type = 'text') => `
    <label class="pc-f"><span>${label}</span>
      <input type="${type}" value="${escapeHtml(purposeGuests[i][key] || '')}" ${extra}
        oninput="purposeGuests[${i}].${key}=this.value" onblur="debounceSavePurpose()"></label>`;
  box.innerHTML = list.map(g => {
    const i = purposeGuests.indexOf(g);
    const srcCat = sourceCategory(g.source);
    const flags = [!g.email || !String(g.email).includes('@') ? 'email' : '', !g.nat ? 'nationality' : '', !g.originOfTravel ? 'origin' : ''].filter(Boolean);
    return `${_pcRowHead('pur', i, g, flags)}
      <div class="pc-more" id="pc-pur-${i}">
      <div class="pc-seg">${['Business', 'Leisure', 'Flight'].map(p =>
        `<button class="${g.purpose === p ? 'on' : ''}" onclick="purposeChangePurpose(${i},'${p}')">${p}</button>`).join('')}</div>
      <div class="pc-grid">
        <label class="pc-f"><span>Nationality ${(g._natSuspect || g._natAIUnsure) ? '⚠️' : ''}</span>
          <div style="display:flex;gap:6px;"><input value="${escapeHtml(g.nat || '')}" style="flex:1;${_purposeNatBorder(g)}"
            oninput="purposeGuests[${i}].nat=this.value;purposeGuests[${i}]._natFromXML=false;purposeGuests[${i}]._natFromAI=false;purposeGuests[${i}]._natUserEdited=true;purposeGuests[${i}]._natSuspect=false;purposeGuests[${i}]._natAIUnsure=false;purposeGuests[${i}]._natWasUae='';"
            onblur="gmOnEdit(purposeGuests[${i}].name,'nat',this.value);debounceSavePurpose()">
          <button class="pc-ai" onclick="aiOneGuest(${i},'purpose')" title="Guess with AI">✦</button></div></label>
        ${f(i, 'nights', 'Nights', '', 'number')}
        <label class="pc-f pc-wide"><span>Email</span>
          <input type="email" value="${escapeHtml(g.email || '')}" oninput="purposeGuests[${i}].email=this.value"
            onblur="gmOnEdit(purposeGuests[${i}].name,'email',this.value);debounceSavePurpose()"></label>
        <label class="pc-f"><span>Source <span class="src-badge ${srcCat}">${SOURCE_CATEGORIES[srcCat].label}</span></span>
          <input value="${escapeHtml(g.source || '')}" oninput="purposeGuests[${i}].source=this.value" onblur="debounceSavePurpose()"></label>
        <label class="pc-f"><span>Origin of travel</span>
          <input value="${escapeHtml(g.originOfTravel || '')}" placeholder="—" style="${g.originOfTravel ? '' : 'border-color:var(--amber);'}"
            oninput="purposeGuests[${i}].originOfTravel=this.value"
            onblur="gmOnEdit(purposeGuests[${i}].name,'originOfTravel',this.value);debounceSavePurpose()"></label>
        ${f(i, 'conf', 'Confirmation #')}
        <label class="pc-f pc-wide"><span>How you hear about us${g._howHeardGenerated ? ' · suggested' : ''}</span>
          <input value="${escapeHtml(g.howHeard || '')}" list="purposeHowHeardOptions" data-purpose-heard="${i}"
            oninput="purposeChangeHeard(${i},this.value)" onblur="debounceSavePurpose()" placeholder="Choose or type…"></label>
        ${f(i, 'remarks', 'Remarks')}
      </div>
      <button class="pc-del-wide" onclick="purposeRemoveGuest(${i})">✕ Remove guest</button>
      </div>
    </div>`;
  }).join('');
}

function purposeFilter(f, el) {
  purposeFilter_ = f;
  document.querySelectorAll('[data-pf]').forEach(c => c.classList.remove('on'));
  el.classList.add('on');
  purposeRender();
}

// ── Source-category filter (Walk-in / ALL App / OTA / Corporate / Other) ──
// Each chip already carries its category's color class in the HTML — this
// only needs to toggle which one is "on", same pattern as purposeFilter().
function purposeFilterSrc(f, el) {
  purposeSrcFilter_ = f;
  document.querySelectorAll('[data-psf]').forEach(c => c.classList.remove('on'));
  el.classList.add('on');
  purposeRender();
}

// ── Missing-origin quick filter — jump straight to guests still needing
// an Origin of Travel entered manually, instead of scanning row by row ──
function purposeToggleMissingOrigin(el) {
  purposeOriginFilter_ = purposeOriginFilter_ === 'missing' ? 'all' : 'missing';
  el.classList.toggle('on', purposeOriginFilter_ === 'missing');
  purposeRender();
}

// ── Import Emails — paste the "Confirmation_Number / Name / Email / Nationality"
// block produced by the Neorcha scraper script and update matching guests' name,
// email, and nationality by Confirmation Number. Neorcha is treated as the
// source of truth for these fields — this ALWAYS overwrites whatever's
// currently there (including anything Guest Memory / AI / XML filled in), so
// re-pasting a fresh scrape always wins. A guest with no match in the pasted
// list is left completely untouched. ──
function openImportEmailsModal() {
  document.getElementById('importEmailsModal')?.classList.add('open');
  const input = document.getElementById('importEmailsInput');
  if (input) input.value = '';
  const result = document.getElementById('importEmailsResult');
  if (result) result.style.display = 'none';
  setTimeout(() => input && input.focus(), 80);
}

function closeImportEmailsModal() {
  document.getElementById('importEmailsModal')?.classList.remove('open');
}

function _normConf(s) {
  return String(s || '').trim().replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function processImportEmails() {
  const raw = (document.getElementById('importEmailsInput')?.value || '').trim();
  const resultBox = document.getElementById('importEmailsResult');
  if (!raw) { showToast('Paste the list first.', 'err'); return; }

  const lines = raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const emailByConf = {};
  const nameByConf  = {};
  const natByConf   = {};
  let parsedRows = 0;
  /* Column positions come from the header row when there is one. Scraper v9+ adds a Phone column
     BEFORE Nationality (Conf · Name · Email · Phone · Nationality); reading by position alone
     would store phone numbers as nationality. Without a header: 5 columns = v9+, 4 = older. */
  let colMap = null;
  for (const line of lines) {
    const cells = line.includes('\t') ? line.split('\t') : line.split(',');
    if (cells.length < 2) continue;
    const conf = (cells[0] || '').trim();
    if (/^confirmation/i.test(conf)) {
      const h = cells.map(c => c.trim().toLowerCase());
      const at = re => h.findIndex(x => re.test(x));
      colMap = { name: at(/^name/), email: at(/mail/), nat: at(/national|country/) };
      continue;
    }
    if (!conf) continue;

    let name = '', email = '', nat = '';
    const cell = i => (i != null && i >= 0 ? (cells[i] || '').trim() : '');
    if (colMap) {
      name = cell(colMap.name); email = cell(colMap.email); nat = cell(colMap.nat);
    } else if (cells.length === 2) {
      email = cell(1);                                  // bare "Conf / Email" paste
    } else {
      name  = cell(1);
      email = cell(2);
      nat   = cells.length >= 5 ? cell(4) : cell(3);    // v9+: Phone sits in column 4
    }

    const key = _normConf(conf);
    const emailValid = email && email.includes('@') &&
      !/no email on file/i.test(email) && !/^no@email\.com$/i.test(email);
    if (emailValid) emailByConf[key] = email;
    if (name) nameByConf[key] = name;
    if (nat)  natByConf[key]  = nat;
    parsedRows++;
  }

  if (!parsedRows) {
    if (resultBox) {
      resultBox.style.display = 'block';
      resultBox.textContent = "Couldn't find any Confirmation Number rows in that paste. Make sure it's the TSV block the scraper script prints (or copies to your clipboard).";
    }
    return;
  }

  // Nationality order: Vicas first; if Vicas doesn't have the guest, the scraper —
  // but only into an empty nationality. A value that is already there stays.
  //
  // Its nationality is whatever was typed into a booking form, and picking
  // the hotel's own country from a dropdown is the common mistake — room 421
  // came through as UAE for a guest travelling on an Iraqi passport. Vicas is
  // the immigration desk reading the passport itself, so it always wins, and
  // a value already filled from anywhere is left alone. Only an empty
  // nationality gets one from here. Emails and names still always apply:
  // those are what the scraper is actually for.
  const _isUaeGuess = s => /^u\.?a\.?e\.?$/i.test(String(s).trim()) || /united arab emirates/i.test(s);

  let matched = 0, notInList = 0, namesUpdated = 0, emailsUpdated = 0, natsUpdated = 0,
      natsFlagged = 0, natsSkippedXML = 0, natsCorrected = 0, natsSkippedExisting = 0;
  purposeGuests.forEach(g => {
    const key = _normConf(g.conf);
    const hasEmail = key && emailByConf[key];
    const hasName  = key && nameByConf[key];
    const hasNat   = key && natByConf[key];
    if (!hasEmail && !hasName && !hasNat) { notInList++; return; }
    matched++;

    // Neorcha is the source of truth for name/email — always overwrite,
    // even if Guest Memory (or the AI guesser) already put something in.
    if (hasName && g.name !== nameByConf[key]) {
      g.name = nameByConf[key];
      namesUpdated++;
    }
    if (hasEmail && g.email !== emailByConf[key]) {
      g.email = emailByConf[key];
      gmOnEdit(g.name, 'email', emailByConf[key]);
      emailsUpdated++;
    }
    if (hasNat && g.nat !== natByConf[key]) {
      if (g._natFromXML) {
        // Vicas/Inhouse already gave us this guest's real nationality — don't
        // let the scraper's guess clobber it.
        natsSkippedXML++;
      } else if (String(g.nat || '').trim()) {
        // Already filled (from anywhere): left as it is. The scraper only fills an empty one.
        natsSkippedExisting++;
      } else {
        // A bare "UAE" from Neorcha is the single least trustworthy value in
        // this whole screen: it is what the guest typed into a booking form,
        // and picking the hotel's own country from a dropdown is the common
        // mistake. So when it says UAE, ask the guest's name what it thinks.
        // A name that clearly reads as another nationality beats the form
        // entry; a genuinely Emirati name agrees with it and settles it.
        let val = natByConf[key];
        let corrected = '';
        if (_isUaeGuess(val) && typeof guessNat === 'function') {
          const byName = guessNat(g.name);
          if (byName && !_isUaeGuess(byName)) { corrected = val; val = byName; }
          else if (byName) { g._natConfirmed = true; }   // name agrees it's Emirati
        }
        g.nat = val;
        g._natFromXML = false;
        g._natFromAI  = !!corrected;
        g._natUserEdited = false;
        g._fromMemory = false;
        g._natWasUae  = corrected;
        // Still worth a look unless the name positively agreed with UAE.
        g._natSuspect = _isUaeGuess(val) && !g._natConfirmed;
        if (g._natSuspect) natsFlagged++;
        if (corrected) natsCorrected++;
        gmOnEdit(g.name, 'nat', val);
        natsUpdated++;
      }
    }
  });

  purposeRender();
  savePurpose(purposeGuests);
  const skipNote = (natsSkippedXML + natsSkippedExisting)
    ? `, ${natsSkippedXML + natsSkippedExisting} left alone (already filled)` : '';
  const fixNote  = natsCorrected ? `, ${natsCorrected} corrected from "UAE" using the guest's name` : '';
  const flagNote = natsFlagged ? `, ${natsFlagged} flagged "UAE" for review` : '';
  addPurposeLog('Emails', `Imported ${parsedRows} pasted rows — ${matched} guests matched, ${emailsUpdated} email(s), ${namesUpdated} name(s), ${natsUpdated} nationality(ies) updated${skipNote}${fixNote}${flagNote}, ${notInList} no match`);
  showToast(`Updated ${emailsUpdated} email${emailsUpdated === 1 ? '' : 's'}${namesUpdated ? ` · ${namesUpdated} name${namesUpdated === 1 ? '' : 's'}` : ''}${natsUpdated ? ` · ${natsUpdated} nat${natsUpdated === 1 ? '' : 's'}` : ''}${natsFlagged ? ` (⚠ ${natsFlagged} UAE — verify)` : ''} ✓`, matched ? 'ok' : 'info');

  if (resultBox) {
    resultBox.style.display = 'block';
    resultBox.innerHTML = `✅ Updated <strong>${emailsUpdated}</strong> email${emailsUpdated === 1 ? '' : 's'}${namesUpdated ? ` · <strong>${namesUpdated}</strong> name${namesUpdated === 1 ? '' : 's'}` : ''}${natsUpdated ? ` · <strong>${natsUpdated}</strong> nationality${natsUpdated === 1 ? '' : 's'}` : ''} · ${matched} guest${matched === 1 ? '' : 's'} matched · ${notInList} guest${notInList === 1 ? '' : 's'} with no match in the pasted list.${natsSkippedXML ? `<br>🟢 Kept the Vicas/XML nationality for <strong>${natsSkippedXML}</strong> guest${natsSkippedXML === 1 ? '' : 's'} instead of the scraper's guess.` : ''}${natsSkippedExisting ? `<br>🟢 Left <strong>${natsSkippedExisting}</strong> nationality${natsSkippedExisting === 1 ? '' : 'ies'} as they were — the scraper only fills blanks.` : ''}${natsCorrected ? `<br>✎ <strong>${natsCorrected}</strong> guest${natsCorrected === 1 ? '' : 's'} said "UAE" on the booking but the name reads as another nationality — corrected, shown in blue. Confirm against the passport.` : ''}${natsFlagged ? `<br>⚠️ <strong>${natsFlagged}</strong> guest${natsFlagged === 1 ? '' : 's'} got "UAE" from the scraper with no Vicas data to confirm it — double-check ${natsFlagged === 1 ? 'that one' : 'those'}.` : ''}`;
  }
}

// How a nationality got its value, spelled out on hover. Where it came from
// decides how much it can be trusted, and the person checking the passport
// needs that, not just the value.
function _purposeNatTitle(g) {
  if (g._natFromXML)  return 'Nationality — from the Vicas/Inhouse XML (immigration desk, passport-scanned)';
  if (g._natWasUae)   return `The booking said "${g._natWasUae}", but the guest's name reads as ${g.nat} — corrected. Confirm against the passport.`;
  if (g._natSuspect)  return '⚠ The booking said UAE and nothing else confirms it — the guest may have picked the wrong country. Verify against the passport.';
  if (g._natConfirmed)return 'UAE from the booking, and the name agrees — looks genuine';
  if (g._fromMemory)  return 'Nationality — remembered from a previous stay';
  if (g._natAIUnsure) return '⚠ The AI could not place this name — left blank on purpose. Check the passport.';
  return 'Nationality';
}

function _purposeNatBorder(g) {
  if (g._natFromXML) return 'border-color:var(--mint);';   // ground truth
  if (g._natWasUae)  return 'border-color:var(--sky);';    // corrected, needs a look
  if (g._natSuspect) return 'border-color:var(--amber);';  // unverified UAE
  if (g._fromMemory) return 'border-color:var(--sky);';
  if (g._natAIUnsure) return 'border-color:var(--amber);';   // the AI was not sure
  return '';
}

// ── Randomize Purpose — one click, exact split (not a coin-flip average) ──
// Ask for a % Leisure, then shuffle the guest list and assign exactly that
// share to Leisure and the rest to Business — e.g. 80 → 80% Leisure guests,
// 20% Business, no matter how small the list is.
function purposeRandomizeSplit() {
  if (!purposeGuests.length) { showToast('No guests loaded', 'err'); return; }
  const input = prompt('Percent Leisure (0-100) — the rest becomes Business:', '80');
  if (input === null) return;
  const pct = Math.max(0, Math.min(100, parseInt(input, 10) || 0));

  // Fisher-Yates shuffle a list of indices, then assign the first N to Leisure
  const idx = purposeGuests.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  const leisureCount = Math.round(purposeGuests.length * pct / 100);
  idx.forEach((guestIdx, pos) => {
    purposeGuests[guestIdx].purpose = pos < leisureCount ? 'Leisure' : 'Business';
  });

  purposeKpiUpdate();
  purposeRender();
  savePurpose(purposeGuests);
  addPurposeLog('Purpose', `Randomized — ${pct}% Leisure / ${100 - pct}% Business across ${purposeGuests.length} guests`);
  showToast(`🎲 ${leisureCount} Leisure · ${purposeGuests.length - leisureCount} Business`, 'ok');
}

function syncFromArrivals() {
  if (!arrGuests.length) { alert('No arrivals loaded. Go to Arrivals tab first.'); return; }
  purposeGuests = purposeMergeHeard(arrGuests);
  _applyOriginToPurpose();
  purposeRender(); savePurpose(purposeGuests);
  showToast('Synced from Arrivals ✓');
  addPurposeLog('Synced', `${purposeGuests.length} guests synced from Arrivals`);
}

function clearPurpose() {
  purposeGuests = []; purposeRender(); savePurpose([]);
  addPurposeLog('Cleared', 'All guests cleared');
}

// Noon UTC represents the saved ISO business day without a timezone rollover.
function _purposeDay() { return new Date(purposeBusinessISO() + 'T12:00:00Z'); }
// PM rooms (9000 and up) are Opera's pseudo rooms, not guests: they never go on the report.
function _isPmRoom(room) { const n = parseInt(String(room || '').replace(/\D/g, ''), 10); return n >= 9000; }

function loadPurpose() {
  const raw = document.getElementById('purposeInput').value.trim();
  if (!raw) { alert('Please paste data first.'); return; }
  const lines = raw.split('\n').filter(l => l.trim()); if (lines.length < 2) return;
  // Auto-detect delimiter — Opera's own paste export is tab-delimited, but a
  // report saved/re-copied as CSV (e.g. wa21) comes through comma+quoted —
  // handle both instead of assuming tabs and silently mis-parsing everything
  // into one giant column.
  const delim     = lines[0].includes('\t') ? '\t' : ',';
  const splitLine = delim === '\t' ? (l => l.split('\t')) : parseCSVLine;
  const hdrs  = splitLine(lines[0]).map(h => h.replace(/"/g,'').trim().toUpperCase());
  const ci    = (...n) => _colIndex(hdrs, ...n);
  const rI=ci('ROOM'),nI=ci('NAME'),niI=ci('NIGHT'),cI=ci('CONFIRMATION NUMBER','CONFIRMATION_NO','CONFIRM'),
        taI=ci('TRAVEL AGENT','TRAVEL'),coI=ci('COMPANY'),srcI=ci('BOOKING SOURCE','SOURCE'),
        eI=ci('EMAIL','E-MAIL'), natI=ci('NATIONALITY','COUNTRY','NATION','NAT');
  if (rI < 0 || nI < 0) { alert('Could not find Room/Name.'); return; }
  _showColumnMap(hdrs, { Room:rI, Name:nI, 'Conf.':cI, Nights:niI, Email:eI,
                         'Travel Agent':taI, Company:coI, 'Booking Source':srcI, Nationality:natI, 'How you hear about us':window.PurposeReferral?.headerIndex(hdrs)??-1 });
  const guests = [];
  for (let i = 1; i < lines.length; i++) {
    const p    = splitLine(lines[i]);
    const room = (p[rI]||'').replace(/"/g,'').trim();
    const rn   = (p[nI]||'').replace(/"/g,'').trim();
    if (!room || !rn || _isPmRoom(room)) continue;
    guests.push({ room, conf:cI>=0?(p[cI]||'').replace(/"/g,'').trim():'', name:cleanName(rn), purpose:'Business',
      nights:niI>=0?parseInt(p[niI])||1:1, nat: natI>=0 ? (p[natI]||'').replace(/"/g,'').trim() : '', email: (eI>=0 && (p[eI]||'').trim()) ? (p[eI]||'').replace(/"/g,'').trim() : 'No@email.com',
      source:cleanSource(taI>=0?(p[taI]||'').replace(/"/g,'').trim():'', coI>=0?(p[coI]||'').replace(/"/g,'').trim():'', srcI>=0?(p[srcI]||'').replace(/"/g,'').trim():''),
      originOfTravel: '',
      howHeard: window.PurposeReferral?.read(p,hdrs)||'', remarks:'' });
  }
  purposeGuests = purposeMergeHeard(guests);
  _applyOriginToPurpose();   // re-apply any already-loaded XML instantly — don't discard it
  purposeRender();
  // Real XML data (Vicas/Inhouse) first — it's ground truth, not a guess.
  // AI guesser only fills whoever wasn't matched; memory tops that off.
  setTimeout(() => {
    runAINat_purpose().then(() => {
      if (typeof gmAutoFill === 'function') gmAutoFill(purposeGuests);
      purposeRender();
      _promptForOriginXml();   // ask for report #2 (the nationality XML) if not loaded yet
    });
  }, 300);
  addPurposeLog('Loaded', `${guests.length} guests loaded from paste`);
}

async function runAINat_purpose() {
  setSpinner('aiSpinPurpose', true);
  const r = await _aiNatFill(purposeGuests);
  purposeRender();
  setSpinner('aiSpinPurpose', false);
  savePurpose(purposeGuests);
  if (r.none) { addPurposeLog('AI Nat', 'Every guest already has a nationality'); return r; }
  addPurposeLog('AI Nat', `AI filled ${r.filled} nationalit${r.filled === 1 ? 'y' : 'ies'}${r.unsure ? ` · ${r.unsure} left blank for the passport check` : ''}${r.offline ? ' · offline name lists' : ' · real AI brain'}`);
  return r;
}

// Archives the day's guest mix. Counts only — no names, no confirmations —
// so the history stays small and holds nothing personal.
function _purposeArchive() {
  if (typeof saveHistory !== 'function' || !purposeGuests.length) return;
  const nat = {}, src = {}, purpose = {};
  let withNat = 0;
  purposeGuests.forEach(g => {
    const n = String(g.nat || '').replace(/[.#$\[\]\/]/g, ' ').replace(/\s+/g, ' ').trim();   // "U.S.A." can't be a database key
    if (n) { nat[n] = (nat[n] || 0) + 1; withNat++; }
    const s = (typeof sourceCategory === 'function') ? sourceCategory(g.source) : 'other';
    src[s] = (src[s] || 0) + 1;
    const p = String(g.purpose || 'Business').replace(/[.#$\[\]\/]/g, ' ').replace(/\s+/g, ' ').trim();
    purpose[p] = (purpose[p] || 0) + 1;
  });
  saveHistory('guests', {
    total: purposeGuests.length,
    withNationality: withNat,
    nationalities: nat, sources: src, purposes: purpose,
  }, purposeBusinessISO());
}

function exportPurpose() {
  // Day/Date match the saved Opera business date shown on the screen.
  const dayName = _purposeDay().toLocaleDateString('en-GB', { weekday: 'long', timeZone:'UTC' });
  const dateStr = _purposeDay().toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric', timeZone:'UTC' });
  if (purposeGuests.some(g => _isPmRoom(g.room))) purposeGuests = purposeGuests.filter(g => !_isPmRoom(g.room));   // a list loaded before this rule
  const rows = [['Day','Date','Room','Confirmation No.','Name','Purpose of Stay','Night of Stay','Nationality','Origin of Travel','Email','Booking Source','How you hear about us','Remarks']];
  purposeGuests.forEach(g => rows.push([dayName,dateStr,g.room,g.conf,g.name,g.purpose,g.nights,g.nat,g.originOfTravel||'',g.email,g.source,g.howHeard||'',g.remarks]));

  // 0 normal · 1 header · 2 walk-in · 3 leisure
  const styles = [
    {},
    { bold:true, color:'FFFFFF', fill:'1F4E79', align:'center' },
    { bold:true, fill:'FFFF00' },
    { fill:'E2EFDA' },
  ];
  const walkIn = purposeGuests.map(g =>
    typeof sourceCategory === 'function' && sourceCategory(g.source) === 'walkin');

  writeStyledXlsx(
    (_purposeTitle || 'Purpose').replace(/\s+/g, '_') + '.xlsx',
    'Purpose of Stay', rows,
    (r) => {
      if (r === 0) return 1;
      const g = purposeGuests[r - 1];
      if (walkIn[r - 1]) return 2;                     // walk-in wins — it needs acting on
      return g && g.purpose === 'Leisure' ? 3 : 0;
    },
    styles,
    [11,12,8,16,28,14,8,14,18,26,20,24,18]);

  const n = walkIn.filter(Boolean).length;
  addPurposeLog('Exported', `${purposeGuests.length} guests exported${n ? ` — ${n} walk-in${n===1?'':'s'} highlighted` : ''}`);
  _purposeArchive();
}

// ── ADD GUEST MODAL ───────────────────────────────────────
function openAddGuest(target = 'arrivals') {
  guestModalTarget = target;
  document.getElementById('guestModalTitle').textContent = 'Add Guest — ' + (target==='arrivals'?'Arrivals':'Purpose of Stay');
  ['mg-room','mg-conf','mg-name','mg-email','mg-source','mg-remarks','mg-nat'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('mg-nights').value  = 1;
  document.getElementById('mg-purpose').value = 'Business';
  document.getElementById('guestModal').classList.add('open');
}
function closeModal() { document.getElementById('guestModal').classList.remove('open'); }
function aiGuessModal() {
  const name = document.getElementById('mg-name').value.toUpperCase();
  if (!name) return;
  const nat = guessNat(name);
  if (nat) document.getElementById('mg-nat').value = nat;
}
function saveGuest() {
  const g = {
    room:    document.getElementById('mg-room').value,
    conf:    document.getElementById('mg-conf').value,
    name:    document.getElementById('mg-name').value.toUpperCase(),
    purpose: document.getElementById('mg-purpose').value,
    nights:  Number(document.getElementById('mg-nights').value) || 1,
    nat:     document.getElementById('mg-nat').value,
    email:   document.getElementById('mg-email').value || 'No@email.com',
    source:  document.getElementById('mg-source').value,
    remarks: document.getElementById('mg-remarks').value,
  };
  if (!g.name) return;
  if (guestModalTarget === 'arrivals') {
    arrGuests.push(g); arrRender(); saveArrivals(arrGuests);
    addArrLog('Added', `${g.name} — Room ${g.room}`);
  } else {
    purposeGuests.push(g); purposeRender(); savePurpose(purposeGuests);
    addPurposeLog('Added', `${g.name} — Room ${g.room}`);
  }
  closeModal();
}

function loadOperaFile(input, target) {
  const file = input.files[0]; if (!file) return;
  const ext  = file.name.split('.').pop().toLowerCase();
  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      let rows = [];
      if (ext === 'csv') {
        const text = new TextDecoder('utf-8').decode(new Uint8Array(e.target.result));
        rows = text.split('\n').filter(l => l.trim()).map(parseCSVLine);
      } else {
        const wb = XLSX.read(e.target.result, {type:'array'});
        const ws = wb.Sheets[wb.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(ws, {header:1, defval:''});
      }
      if (rows.length < 2) { alert('File empty'); return; }
      let hdrRow = 0;
      for (let i = 0; i < Math.min(5, rows.length); i++) {
        const r = rows[i].map(c => String(c).toLowerCase());
        if (r.some(c => c.includes('room') || c.includes('name'))) { hdrRow = i; break; }
      }
      const hdrs = rows[hdrRow].map(c => String(c).replace(/"/g,'').trim().toUpperCase());
      const ci   = (...n) => _colIndex(hdrs, ...n);
      const rI=ci('ROOM'), nI=ci('NAME'), cI=ci('CONFIRMATION NUMBER','CONFIRMATION_NO','CONFIRM'), niI=ci('NIGHT'),
            taI=ci('TRAVEL AGENT','TRAVEL'), coI=ci('COMPANY'), srcI=ci('BOOKING SOURCE','SOURCE'),
            eI=ci('EMAIL','E-MAIL'), natI=ci('NATIONALITY','COUNTRY','NATION','NAT');
      if (rI < 0 || nI < 0) { alert('Cannot find Room/Name.\nHeaders: ' + hdrs.slice(0,10).join(', ')); return; }
      _showColumnMap(hdrs, { Room:rI, Name:nI, 'Conf.':cI, Nights:niI, Email:eI,
                             'Travel Agent':taI, Company:coI, 'Booking Source':srcI, Nationality:natI, 'How you hear about us':window.PurposeReferral?.headerIndex(hdrs)??-1 });
      const guests = [];
      for (let i = hdrRow + 1; i < rows.length; i++) {
        const r    = rows[i];
        const room = String(r[rI]||'').replace(/"/g,'').trim();
        const rn   = String(r[nI]||'').replace(/"/g,'').trim();
        if (!room || !rn) continue;
        guests.push({
          room, conf: cI>=0?String(r[cI]||'').replace(/"/g,'').trim():'',
          name:   cleanName(rn),
          purpose:'Business',
          nights: niI>=0?parseInt(r[niI])||1:1,
          nat:    natI>=0 ? String(r[natI]||'').replace(/"/g,'').trim() : '', email: (eI>=0 && String(r[eI]||'').trim()) ? String(r[eI]).replace(/"/g,'').trim() : 'No@email.com',
          source: cleanSource(taI>=0?String(r[taI]||'').trim():'', coI>=0?String(r[coI]||'').trim():'', srcI>=0?String(r[srcI]||'').trim():''),
          originOfTravel: '',
          howHeard: window.PurposeReferral?.read(r,hdrs)||'',
          remarks:'',
        });
      }
      if (!guests.length) { alert('No valid guest rows found.'); return; }
      // AI guesser first, memory on top — memory always wins
      if (target === 'arr') {
        arrGuests = guests;
        _applyOriginToPurpose();   // re-apply any already-loaded XML instantly — don't discard it
        arrRender();
        setTimeout(() => {
          runAINat_arr().then(() => {
            if (typeof gmAutoFill === 'function') gmAutoFill(arrGuests);
            arrRender();
          });
        }, 400);
      } else {
        purposeGuests = purposeMergeHeard(guests);
        _applyOriginToPurpose();   // re-apply any already-loaded XML instantly — don't discard it
        purposeRender();
        // Real XML data (Vicas/Inhouse) first — it's ground truth, not a guess.
        // AI guesser only fills whoever wasn't matched; memory tops that off.
        setTimeout(() => {
          runAINat_purpose().then(() => {
            if (typeof gmAutoFill === 'function') gmAutoFill(purposeGuests);
            purposeRender();
            _promptForOriginXml();   // ask for report #2 (the nationality XML) if not loaded yet
          });
        }, 400);
      }
    } catch (err) { console.error(err); alert('Error: ' + err.message); }
  };
  reader.readAsArrayBuffer(file);
}


// After Import Emails, the guests go into Guest Memory by themselves (guest-memory.js)
(function () {
  const run = () => {
    const orig = window.processImportEmails;
    if (typeof orig !== 'function' || orig.__gm) return;
    window.processImportEmails = function () {
      const before = (typeof purposeGuests !== 'undefined' ? purposeGuests : []).map(g => g.email || '').join('|');
      const out = orig.apply(this, arguments);
      const after = (typeof purposeGuests !== 'undefined' ? purposeGuests : []).map(g => g.email || '').join('|');
      if (after !== before && typeof gmScheduleAutoSave === 'function') gmScheduleAutoSave();
      return out;
    };
    window.processImportEmails.__gm = true;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();

// Anything loaded or changed on Arrivals / Purpose of Stay goes into Guest
// Memory by itself (2 minutes after the last change), and clearing a page
// always saves its guests first — so the daily clear never loses anyone.
(function () {
  const run = () => {
    const wrapAfter = name => {
      const f = window[name];
      if (typeof f !== 'function' || f.__gmAuto) return;
      window[name] = function (list) {
        const out = f.apply(this, arguments);
        if (Array.isArray(list) && list.length && typeof gmScheduleAutoSave === 'function') gmScheduleAutoSave(true);
        return out;
      };
      window[name].__gmAuto = true;
    };
    const wrapBefore = name => {
      const f = window[name];
      if (typeof f !== 'function' || f.__gmAuto) return;
      window[name] = function () {
        if (typeof gmAutoSaveNow === 'function') gmAutoSaveNow('force');
        return f.apply(this, arguments);
      };
      window[name].__gmAuto = true;
    };
    ['saveArrivals', 'savePurpose'].forEach(wrapAfter);
    ['clearArrivals', 'clearPurpose', 'syncFromArrivals'].forEach(wrapBefore);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
