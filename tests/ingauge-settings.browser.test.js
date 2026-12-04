'use strict';
// All data is synthetic. Browser preferences never submit or edit a financial record.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

async function fixture(browser, phone) {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, isMobile: phone, hasTouch: phone, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.request().url() === 'https://settings.hotelops.test/' ? route.fulfill({ contentType: 'text/html', body: '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:14px system-ui;margin:12px;background:#080b10;--card:#11161f;--bg:#0b0e14;--bg2:#161c27;--text:#edf1f7;--text2:#a4adbc;--border:#343c4b;--accent:#eab94a;--accent-bg:#302a18;color:var(--text)}.btn{padding:10px;border:1px solid var(--border);border-radius:8px;background:var(--card);color:var(--text)}[hidden]{display:none!important}</style><b id="hotelName">Example Hotel</b><nav id="pkgTabs"><button data-v="audit">Audit</button><button data-v="rules">Rules</button></nav><main><div id="pkgMainView"></div></main>' }) : route.abort());
  await page.goto('https://settings.hotelops.test/');
  await page.addStyleTag({ content: fs.readFileSync('ingauge-workspace.css', 'utf8') });
  for (const name of ['ingauge-audit-core.js', 'manual-upsells.js', 'ingauge-settings.js', 'monthly-tally.js']) await page.addScriptTag({ content: fs.readFileSync(name, 'utf8') });
  await page.evaluate(() => {
    window.HOTEL_ID = 'example-private'; window.currentProfile = { role: 'owner', active: true }; window._ref = null;
    window.firebase = { auth: () => ({ currentUser: { uid: 'owner-one' } }) };
    window.showPanel = () => {}; window.showToast = () => {}; window.requests = [];
    window.fetch = async (...args) => { requests.push(args); throw Error('No external requests allowed'); };
  });
  await page.addScriptTag({ content: fs.readFileSync('ingauge-workspace.js', 'utf8') });
  await page.evaluate(() => {
    const C = InGaugeAuditCore, S = InGaugeWorkspace.state;
    window.originalBinding = C.binding({ portalUrl: 'https://app.fpg-ingauge.com/', tenantId: '1', propertyId: '2', departmentId: '3', property: 'Example Hotel', department: 'Front Desk' });
    const record = C.record({ id: 100, confirmationNumber: '12345678', tenantLocationId: 2, locationGroupId: 3, locationGroupProductId: 4, userId: 5, pname: 'Late Check Out', userName: 'Jordan River', auditStatus: 'PENDING', upsellCharge: 100, totalUpsellAmount: 100, roomNights: 1, arrivalDate: '2026-11-01', departureDate: '2026-11-03', businessDate: '2026-11-01', roomNumber: '101', memo: 'Synthetic fixture', updatedOn: 1, isManuallyAddedRecord: true });
    S.binding = originalBinding;
    S.snapshot = { schema: 1, id: 'settings-ui', hotelId: HOTEL_ID, binding: originalBinding, complete: true, pagination: { verified: true, total: 1, read: 1 }, fetchedAt: Date.now(), from: '2026-11-01', to: '2026-11-30', settings: { currency: 'AED', validation: 'BUSINESS_DATE', metricType: 'DAILY', maxChargeCents: 100000 }, permissions: { canAdd: true, canEdit: true, canApprove: true, canDeny: true, canDelete: true, canReassign: true }, products: [{ id: '4', name: 'Late Check Out', code: '1062', activeStatus: 'NORMAL', recurring: false }], contributors: [{ id: '5', name: 'Jordan River', pulseId: 'JR001', activeStatus: 'NORMAL' }], records: [record] };
    S.from = S.snapshot.from; S.to = S.snapshot.to; S.scope = 'all';
    ManualUpsells.state.data.journal = { rows: [{ TRX_NO: '1', TRX_CODE: '1062', BUSINESS_DATE: '2026-11-01', CASHIER_DEBIT: '100', CASHIER_CREDIT: '0', CURRENCY1: 'AED' }] };
    ManualUpsells.state.data.reservations = { rows: [] };
    window.sourceBefore = JSON.stringify(ManualUpsells.state.data);
    window.makeDraft = () => {
      const r = S.snapshot.records[0];
      return { key: 'r-100', action: 'edit', source: 'Existing record', recordId: r.id, expected: C.fingerprint(r), confirmation: r.confirmation, productId: r.productId, contributorId: r.contributorId, values: { ...C.values(r), unitCents: 12500, totalCents: 12500 }, statusAfter: 'PENDING', reason: '', evidence: 'Synthetic reviewed edit' };
    };
    InGaugeWorkspace.open();
  });
  return { page, errors };
}

(async () => {
  const executablePath = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p));
  const browser = await chromium.launch({ executablePath, headless: true, args: ['--no-sandbox'] });
  try {
    for (const phone of [false, true]) {
      const { page, errors } = await fixture(browser, phone);
      try {
        const trigger = page.locator('[data-ig-settings]');
        assert(await trigger.isVisible(), 'settings must be available at the top of every task');
        await trigger.click();
        assert(await page.locator('#igSettingsOverlay').isVisible());
        assert.equal(await page.locator('#igSettingsOverlay [role=dialog]').getAttribute('aria-modal'), 'true');
        assert((await page.locator('#igSettingsOverlay').innerText()).includes('always stay on'));
        assert(await page.locator('#igSettingsOverlay [role=dialog]').evaluate(el => { const r = el.getBoundingClientRect(); return r.right <= innerWidth + 1 && r.left >= -1 && r.top >= -1 && r.bottom <= innerHeight + 1; }));
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sheet cannot widen the phone viewport');
        if (process.env.INGAUGE_SETTINGS_SCREENSHOT_DIR) {
          fs.mkdirSync(process.env.INGAUGE_SETTINGS_SCREENSHOT_DIR, { recursive: true });
          await page.screenshot({ path: process.env.INGAUGE_SETTINGS_SCREENSHOT_DIR + (phone ? '/settings-phone.png' : '/settings-desktop.png') });
        }
        await page.keyboard.press('Shift+Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'igSettingsDone', 'backwards Tab stays in the dialog');
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(() => document.activeElement.id), 'igSettingsClose', 'forwards Tab wraps to the close button');

        await page.locator('[data-ig-setting=monthly]').uncheck();
        assert(await page.locator('[data-ig-monthly]').isHidden(), 'monthly tool turns off immediately');
        assert(await page.locator('#igMonthlyTally').isHidden());
        assert.equal(await page.evaluate(() => InGaugeSettings.get(InGaugeWorkspace.state).monthly), false);
        await page.locator('[data-ig-setting=manual]').uncheck();
        assert.equal(await page.evaluate(() => InGaugeWorkspace.state.scope), 'automatic');
        await page.locator('[data-ig-setting=automatic]').click();
        assert(await page.locator('#igSettingsError').isVisible(), 'cannot switch every audit mode off');
        assert.equal(await page.evaluate(() => InGaugeSettings.get(InGaugeWorkspace.state).automatic), true);
        await page.keyboard.press('Escape');
        assert(await page.locator('#igSettingsOverlay').isHidden());
        assert(await trigger.evaluate(el => document.activeElement === el), 'Escape restores focus to top settings button');

        // A stored preference survives task rerenders and is isolated from other properties.
        await page.evaluate(() => { InGaugeWorkspace.open(); });
        assert(await page.locator('[data-ig-monthly]').isHidden());
        const isolated = await page.evaluate(() => {
          const S = InGaugeWorkspace.state;
          return InGaugeSettings.get({ ...S, targetKey: '', binding: { ...S.binding, propertyId: '22', property: 'Other hotel' } }).monthly;
        });
        assert.equal(isolated, true);

        await page.evaluate(() => { InGaugeWorkspace.state.busy = true; InGaugeWorkspace.openSettings(); });
        assert(await page.locator('[data-ig-setting=monthly]').isDisabled(), 'running jobs lock preferences while settings remain readable');
        await page.locator('#igSettingsClose').click();
        assert(await page.locator('#igSettingsOverlay').isHidden(), 'settings can still be closed during a run');
        await page.evaluate(() => { InGaugeWorkspace.state.busy = false; });

        // Business switches are guarded; visual choices remain usable with a staged edit.
        const guard = await page.evaluate(() => {
          const S = InGaugeWorkspace.state; S.busy = true; let busy = '';
          try { InGaugeWorkspace.updateSettings({ manual: true }); } catch (e) { busy = e.message; }
          S.busy = false;
          const draft = makeDraft(); S.drafts.set(draft.key, draft); S.selected.add(draft.key);
          let selected = ''; try { InGaugeWorkspace.updateSettings({ edit: false }); } catch (e) { selected = e.message; }
          S.reviewed = true;
          InGaugeWorkspace.updateSettings({ compact: true, hints: false });
          const reviewed = S.reviewed; InGaugeWorkspace.updateSettings({ automation: false });
          return { busy, selected, reviewed, automation: InGaugeSettings.get(S).automation, count: S.selected.size, compact: document.getElementById('igWorkspace').classList.contains('iga-compact') };
        });
        assert(guard.busy); assert(guard.selected); assert.equal(guard.count, 1); assert.equal(guard.compact, true);
        assert.equal(guard.reviewed, true, 'display preferences retain the review approval'); assert.equal(guard.automation, false, 'automation can be paused with drafts selected');

        // Reset and display controls never touch loaded source records or evidence.
        await page.evaluate(() => { InGaugeWorkspace.state.selected.clear(); });
        await trigger.click(); await page.locator('#igSettingsReset').click();
        await page.waitForFunction(() => InGaugeSettings.get(InGaugeWorkspace.state).monthly && InGaugeSettings.get(InGaugeWorkspace.state).automation);
        await page.keyboard.press('Escape'); await page.evaluate(() => InGaugeWorkspace.setScope('all'));
        assert.equal(await page.evaluate(() => sourceBefore === JSON.stringify(ManualUpsells.state.data)), true);
        assert.equal(await page.evaluate(() => InGaugeWorkspace.state.snapshot.records.length), 1);
        await page.evaluate(() => { InGaugeWorkspace.updateSettings({ graphs: false, breakdown: false, history: false }); InGaugeWorkspace.showMonthly(); });
        assert.equal(await page.locator('.mt-total-bars,.mt-chart,.mt-legend,.mt-table,.mt-more').count(), 0);
        assert(await page.locator('#igHistoryDetails').isHidden());
        assert(await page.locator('.mt-metrics').isVisible(), 'totals remain visible when optional charts are off');

        // A forged click cannot bypass the automation setting or reach a workflow dispatch.
        await page.evaluate(() => {
          const S = InGaugeWorkspace.state; InGaugeWorkspace.updateSettings({ automation: false });
          const draft = makeDraft(); S.drafts.set(draft.key, draft); S.selected.add(draft.key); S.reviewed = true;
          InGaugeWorkspace.setTask('edit'); S.error = '';
          document.querySelector('[data-ig-apply]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        });
        await page.waitForFunction(() => !!InGaugeWorkspace.state.error);
        assert.match(await page.evaluate(() => InGaugeWorkspace.state.error), /automation|reviewed changes|switched off|disabled|settings/i);
        assert.equal(await page.evaluate(() => requests.length), 0);

        // Disabling Approve also blocks an edit/add that tries to produce APPROVED.
        for (const action of ['edit', 'add']) {
          await page.evaluate(action => {
            const S = InGaugeWorkspace.state; S.selected.clear(); InGaugeWorkspace.updateSettings({ ...InGaugeSettings.DEFAULTS, approve: false });
            const draft = makeDraft(); draft.statusAfter = 'APPROVED';
            if (action === 'add') { delete draft.recordId; delete draft.expected; draft.action = 'add'; draft.key = 't-synthetic'; draft.transaction = '987'; draft.confirmation = '87654321'; }
            S.drafts.clear(); S.drafts.set(draft.key, draft); S.selected.add(draft.key); S.reviewed = true; InGaugeWorkspace.setTask('edit'); S.error = '';
            document.querySelector('[data-ig-apply]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
          }, action);
          await page.waitForFunction(() => !!InGaugeWorkspace.state.error);
          assert.match(await page.evaluate(() => InGaugeWorkspace.state.error), /approv|turned off|settings/i, action + ' cannot bypass disabled approval');
          assert.equal(await page.evaluate(() => requests.length), 0);
        }
        await page.evaluate(() => { const S = InGaugeWorkspace.state; S.selected.clear(); InGaugeWorkspace.updateSettings({ ...InGaugeSettings.DEFAULTS, edit: false }); InGaugeWorkspace.setTask('edit'); });
        assert(await page.locator('[data-ig-record="100"][data-ig-action=edit]').isHidden(), 'disabled edit action is hidden');
        await page.evaluate(() => {
          InGaugeWorkspace.state.error = '';
          const b = document.createElement('button'); b.dataset.igRecord = '100'; b.dataset.igAction = 'edit'; document.getElementById('igWorkspace').appendChild(b); b.dispatchEvent(new MouseEvent('click', { bubbles: true })); b.remove();
        });
        await page.waitForFunction(() => !!InGaugeWorkspace.state.error);
        assert.equal(await page.evaluate(() => InGaugeWorkspace.state.editing), null, 'forged disabled action cannot open an editor');
        // Journal settings use one hotel-scoped mapping in manual checks and totals.
        await page.evaluate(()=>{
          const S=InGaugeWorkspace.state;S.selected.clear();S.drafts.clear();S.legacyBinding=S.binding;S.independent=false;S.error='';InGaugeWorkspace.updateSettings({...InGaugeSettings.DEFAULTS});
          S.snapshot.products.push({id:'8',name:'Breakfast',code:'UPS40BB',activeStatus:'NORMAL',recurring:true});S.snapshot.products[0].code='3100';
          const base={BUSINESS_DATE:'2026-11-01',CASHIER_CREDIT:'0',CURRENCY1:'AED',ROOM:'0101',GUEST_FULL_NAME:'EXAMPLE, ALEX',REFERENCE:'Breakfast upsell ** Jordan',CASHIER_NAME:'Jordan River',USER_NAME:'JRIVER',line:2};
          ManualUpsells.state.data.journal={rows:[{...base,TRX_NO:'901',TRX_CODE:'2090',CASHIER_DEBIT:'20'},{...base,TRX_NO:'902',TRX_CODE:'3100',CASHIER_DEBIT:'30'}]};
          ManualUpsells.state.data.reservations={rows:[{CONFIRMATION_NO:'12345678',FULL_NAME:'Alex Example',ROOM_NO:'101',TRUNC_BEGIN:'01-NOV-26',TRUNC_END:'03-NOV-26',SHORT_RESV_STATUS:'CKIN'}]};
          ManualUpsells.useLiveSnapshot(S.snapshot,InGaugeWorkspace.tableRows(S.snapshot));window.journalSource=JSON.stringify(ManualUpsells.state.data);InGaugeWorkspace.showMonthly();
        });
        assert.match(await page.locator('.mt-metrics>div').first().innerText(),/AED 20.00/);
        await page.locator('.mt-mapping summary').click();await page.locator('[data-mt-code="3100"][data-mt-family="BB"]').click();
        assert.match(await page.locator('.mt-metrics>div').first().innerText(),/AED 50.00/,'chart-only override is separate from the saved breakfast code');
        await trigger.click();assert.equal(await page.locator('#igBreakfastCode').inputValue(),'2090');
        await page.locator('#igBreakfastCode').fill('1010');await page.locator('[data-ig-journal-save]').click();assert.match(await page.locator('#igSettingsError').innerText(),/conflicts/);assert.equal(await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state).breakfastCode),'2090');
        await page.evaluate(()=>{const S=InGaugeWorkspace.state;S.drafts.set('stale',makeDraft());S.reviewed=true;S.analysisDone=true;});
        await page.locator('#igBreakfastCode').fill('3100');await page.locator('#igBreakfastCode').press('Enter');
        assert.equal(await page.locator('#igSettingsError').isHidden(),true);assert.equal(await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state).breakfastCode),'3100');
        assert.deepEqual(await page.evaluate(()=>({drafts:InGaugeWorkspace.state.drafts.size,reviewed:InGaugeWorkspace.state.reviewed,result:ManualUpsells.state.result})),{drafts:0,reviewed:false,result:null});
        if(phone){await page.locator('.iga-journal-settings').scrollIntoViewIfNeeded();await page.screenshot({path:process.env.JOURNAL_CODE_SCREENSHOT||'/tmp/ingauge-breakfast587-phone.png'});}
        await page.locator('#igSettingsClose').click();assert.match(await page.locator('.mt-metrics>div').first().innerText(),/AED 30.00/,'a saved code replaces the old default and clears stale chart overrides');
        const analysis=await page.evaluate(async()=>{await ManualUpsells.run();InGaugeWorkspace.buildProposals();return {error:ManualUpsells.state.error,rows:ManualUpsells.state.result.rows.map(r=>({code:r.code,bucket:r.bucket,family:r.family})),draft:InGaugeWorkspace.state.drafts.get('t-902'),selected:InGaugeWorkspace.state.selected.size};});
        assert.equal(analysis.error,'');assert.equal(analysis.rows.find(r=>r.code==='3100').family,'BB');assert.equal(analysis.rows.find(r=>r.code==='3100').bucket,'add');assert.equal(analysis.rows.find(r=>r.code==='2090').bucket,'review');assert.equal(analysis.draft.productId,'8','Opera codes are not mistaken for IN-Gauge product codes');assert.equal(analysis.draft.statusAfter,'PENDING');assert.equal(analysis.selected,0);
        await trigger.click();assert.equal(await page.locator('#igBreakfastCode').inputValue(),'3100','saved code survives reopening');
        await page.evaluate(()=>InGaugeWorkspace.state.selected.add('t-902'));await page.locator('#igBreakfastCode').fill('3101');await page.locator('[data-ig-journal-save]').click();assert.match(await page.locator('#igSettingsError').innerText(),/unselect/);assert.equal(await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state).breakfastCode),'3100');
        await page.evaluate(()=>InGaugeWorkspace.state.selected.clear());await page.locator('[data-ig-journal-reset]').click();assert.equal(await page.locator('#igBreakfastCode').inputValue(),'2090');assert.equal(await page.evaluate(()=>journalSource===JSON.stringify(ManualUpsells.state.data)),true,'mapping changes never rewrite reports');
        await page.locator('#igSettingsClose').click();assert.equal(await page.evaluate(()=>requests.length),0);
        const independent=await page.evaluate(async()=>{
          const S=InGaugeWorkspace.state,original=S.binding;InGaugeWorkspace.updateJournalCodes({breakfastCode:'3100'});
          S.independent=true;S.legacyBinding=original;S.binding=InGaugeAuditCore.binding({...original,propertyId:'22',property:'Second hotel'});S.targetKey='second-hotel';S.targetContext={};
          S.snapshot={...S.snapshot,id:'second-hotel-snapshot',binding:S.binding,records:S.snapshot.records.map(r=>({...r,propertyId:'22'}))};
          S.reports={journal:{rows:ManualUpsells.state.data.journal.rows.map(r=>({...r,TRX_CODE:r.TRX_CODE==='3100'?'3101':r.TRX_CODE}))},reservations:ManualUpsells.state.data.reservations};
          const defaultCode=InGaugeSettings.journal(S).breakfastCode;InGaugeWorkspace.updateJournalCodes({breakfastCode:'3101'});InGaugeWorkspace.setScope('manual');
          S.from=S.snapshot.from;S.to=S.snapshot.to;document.getElementById('igFrom').value=S.from;document.getElementById('igTo').value=S.to;
          await InGaugeWorkspace.checkReports();return {defaultCode,rows:S.manualResult?.rows.map(r=>({code:r.code,bucket:r.bucket,family:r.family})),draft:S.drafts.get('t-902'),originalCode:InGaugeSettings.journal({binding:original}).breakfastCode,standaloneCode:ManualUpsells.journalContext().breakfastCode,sourceUnchanged:journalSource===JSON.stringify(ManualUpsells.state.data)};
        });
        assert.equal(independent.defaultCode,'2090');assert.equal(independent.originalCode,'3100');assert.equal(independent.standaloneCode,'3100');assert.equal(independent.rows.find(r=>r.code==='3101').bucket,'add');assert.equal(independent.draft.productId,'8');assert.equal(independent.sourceUnchanged,true,'auditing another hotel keeps the host reports and setting intact');

        // Save all code families and package IDs through the same controls used on phones.
        await page.evaluate(()=>{const S=InGaugeWorkspace.state;S.selected.clear();S.drafts.clear();InGaugeWorkspace.showMonthly();});
        await page.locator('[data-mt-packages]').click();
        assert.equal(await page.locator('.iga-settings-body').evaluate(e=>e.scrollTop),0,'opening the focused picker starts at its search and instructions');
        if(process.env.INGAUGE_SETTINGS_SCREENSHOT_DIR)await page.screenshot({path:process.env.INGAUGE_SETTINGS_SCREENSHOT_DIR+'/package-picker-'+(phone?'phone':'desktop')+'.png'});
        assert.equal(await page.locator('#igSettingsTitle').innerText(),'Choose what counts');assert.equal(await page.locator('[data-ig-setting]').count(),0,'the package task hides unrelated settings');
        assert.match(await page.locator('#igPackageCount').innerText(),/kept.*excluded/);assert.equal(await page.locator('#igJournalAmountBasis').inputValue(),'NET');await page.locator('#igJournalAmountBasis').selectOption('GROSS');assert.equal((await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state))).journalAmountBasis,'NET','choosing an amount basis is a draft until Save');await page.locator('.iga-package-advanced > summary').click();
        await page.locator('[data-ig-code-add]').click();const newRow=page.locator('[data-ig-code-row]').last();await newRow.locator('[data-ig-code]').fill('4020');await newRow.locator('[data-ig-code-family]').selectOption('ROOM');
        await page.locator('#igAllProducts').uncheck();await page.locator('[data-ig-product-id]').first().check();const selectedProduct=await page.locator('[data-ig-product-id]').first().getAttribute('data-ig-product-id');
        await page.locator('[data-ig-packages-save]').click();assert.equal(await page.locator('#igSettingsError').isHidden(),true);const configured=await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state));assert.equal(configured.codeMapping['4020'],'ROOM');assert.deepEqual(configured.productIds,[selectedProduct]);assert.equal(configured.journalAmountBasis,'GROSS','one Save persists the report basis with package choices');
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'package selector stays inside phone viewport');
        assert.equal(await page.locator('#igSettingsOverlay').isHidden(),true,'one Save updates the comparison and closes the picker');assert.match(await page.locator('.mt-package-choice').innerText(),/1 selected IN-Gauge packages/);
        await page.locator('[data-mt-packages]').click();assert.equal(await page.locator('[data-ig-code-row]').filter({has:page.locator('[data-ig-code][value="4020"]')}).count(),1,'saved code survives reopening');
        assert.equal(await page.locator('#igJournalAmountBasis').inputValue(),'GROSS','saved basis survives reopening');await page.locator('#igJournalAmountBasis').selectOption('NET');const customRow=page.locator('[data-ig-code-row]').filter({has:page.locator('[data-ig-code][value="4020"]')});
        await customRow.locator('[data-ig-code-keep]').uncheck();assert.match(await customRow.innerText(),/Excluded/);assert.equal((await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state))).codeMapping['4020'],'ROOM','toggling a row does not save it');
        await page.locator('#igSettingsDone').click();await page.locator('[data-mt-packages]').click();assert.equal(await page.locator('[data-ig-code][value="4020"]').evaluate(e=>e.closest('[data-ig-code-row]').querySelector('[data-ig-code-keep]').checked),true,'Cancel preserves the saved choices');assert.equal(await page.locator('#igJournalAmountBasis').inputValue(),'GROSS','Cancel discards an unsaved basis change');
        await page.locator('#igPackageSearch').fill('4020');assert.equal(await page.locator('.iga-package-pick:visible').count(),1,'search narrows the list without deleting other choices');await page.locator('#igPackageSearch').fill('');
        await page.locator('.iga-package-advanced > summary').click();await page.locator('[data-ig-code-add]').click();const unknown=page.locator('[data-ig-code-row]').last();await unknown.locator('[data-ig-code]').fill('9999');await unknown.locator('[data-ig-code-keep]').check();assert.match(await unknown.innerText(),/Needs review/);await page.locator('[data-ig-packages-save]').click();assert.match(await page.locator('#igSettingsError').innerText(),/package type/);assert.equal(await unknown.locator('[data-ig-code-keep]').isChecked(),true,'validation keeps the unsaved choices');await unknown.locator('[data-ig-code-remove]').click();
        await page.locator('[data-ig-packages-reset]').click();assert.equal((await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state))).codeMapping['4020'],'ROOM','default choices also wait for Save');await page.locator('[data-ig-packages-save]').click();const resetScope=await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state));assert.equal(resetScope.codeMapping['4020'],'exclude');assert.equal(resetScope.productIds,null);assert.equal(resetScope.journalAmountBasis,'GROSS','package-code reset cannot silently change the report basis');

        // Shared 2090 package codes: choices are reversible drafts until Save.
        await page.evaluate(()=>{const S=InGaugeWorkspace.state;S.independent=false;S.binding={...S.binding,property:'Aparthotel Adagio Dubai Deira'};S.snapshot.binding=S.binding;ManualUpsells.state.data.journal={rows:['BBSUM','BBWIN','UPS30BB','UPS40BB','UPS80BB','DIN50'].map((code,i)=>({TRX_NO:String(i+1),TRX_CODE:'2090',TRX_DESC:'Breakfast Upsell',BUSINESS_DATE:'2026-11-01',CASHIER_DEBIT:'40',CASHIER_CREDIT:'0',CURRENCY1:'AED',REFERENCE:'[NA Pkgs.'+code+']'}))};InGaugeWorkspace.open();});
        await page.locator('[data-mt-packages]').click();
        await page.locator('[data-ig-package-keep="DIN50"]').uncheck();
        await page.locator('[data-ig-package-adagio]').click();
        for(const code of ['BBSUM','BBWIN','DIN50'])assert.equal(await page.locator('[data-ig-package-keep="'+code+'"]').isChecked(),false);
        for(const code of ['UPS30BB','UPS40BB','UPS80BB'])assert.equal(await page.locator('[data-ig-package-keep="'+code+'"]').isChecked(),true);
        assert.equal((await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state))).excludedPackageCodes.length,0,'preset does not save before review');
        await page.locator('#igSettingsDone').click();await page.locator('[data-mt-packages]').click();assert(await page.locator('[data-ig-package-keep="BBSUM"]').isChecked(),'Cancel discards the unsaved exclusion');
        // Native drag/drop moves exactly the selected card; tap checkboxes work on phones.
        await page.locator('[data-ig-package-code-row="BBWIN"]').evaluate(el=>{const dt=new DataTransfer();el.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer:dt}));document.querySelector('[data-ig-package-drop="exclude"]').dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));});
        assert.equal(await page.locator('[data-ig-package-drop="exclude"] [data-ig-package-keep="BBWIN"]').isChecked(),false);
        await page.locator('[data-ig-package-keep="BBSUM"]').uncheck();await page.locator('[data-ig-packages-save]').click();
        const choices=await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state));assert.deepEqual(choices.excludedPackageCodes.sort(),['BBSUM','BBWIN']);assert.equal(choices.codeMapping['2090'],'BB');
        await page.locator('[data-mt-packages]').click();assert.equal(await page.locator('[data-ig-package-drop="exclude"] [data-ig-package-code-row]').count(),2);
        await page.locator('[data-ig-package-keep="DIN50"]').uncheck();await page.locator('#igJournalAmountBasis').selectOption('NET');
        // File drop uses the existing parser and preserves pending package choices.
        await page.locator('[data-ig-package-file-drop]').evaluate(el=>{const dt=new DataTransfer();dt.items.add(new File(['TRX_NO\tTRX_CODE\tBUSINESS_DATE\tCASHIER_DEBIT\tCASHIER_CREDIT\tGUEST_FULL_NAME\tROOM\tCURRENCY1\tREFERENCE\n101\t2090\t01-NOV-26\t32.66\t0\tSYNTHETIC GUEST\t101\tAED\t[NA Pkgs.UPS40BB]\n'], 'finjrnlbytrans-synthetic.txt',{type:'text/plain'}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer:dt}));});
        await page.waitForFunction(()=>!ManualUpsells.state.busy&&!InGaugeWorkspace.state.uploading);assert.equal(await page.evaluate(()=>ManualUpsells.state.data.journal?.rows[0]?.TRX_NO),'101',await page.locator('#igSettingsError').innerText());
        await page.waitForFunction(()=>document.querySelector('[data-ig-package-keep="DIN50"]')?.checked===false);
        assert.equal((await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state))).excludedPackageCodes.includes('DIN50'),false,'a source upload preserves but does not save the pending choice');assert.equal(await page.locator('#igJournalAmountBasis').inputValue(),'NET','source uploads retain an unsaved report basis');assert.equal((await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state))).journalAmountBasis,'GROSS','uploading does not save the draft basis');
        assert(await page.locator('#igSettingsOverlay [role=dialog]').evaluate(el=>el.getBoundingClientRect().right<=innerWidth+1),'package lists fit the phone');
        await page.locator('#igSettingsDone').click();

        // Both published package screens share explicit Count/Ignore choices.
        await page.addScriptTag({content:fs.readFileSync('upsell-lines.js','utf8')});
        await page.evaluate(()=>{const S=InGaugeWorkspace.state,key=S.targetKey||[S.binding.portalUrl,S.binding.tenantId,S.binding.propertyId,S.binding.departmentId].join('|');UpsellLines.save(key,{'2090|BBSUM':'count','2090|BBWIN':'count'});ManualUpsells.state.data.journal={rows:['BBSUM','BBWIN','UPS40BB'].map((code,i)=>({TRX_NO:String(i+1),TRX_CODE:'2090',TRX_DESC:'Breakfast Upsell',BUSINESS_DATE:'2026-11-01',CASHIER_DEBIT:'40',CASHIER_CREDIT:'0',CURRENCY1:'AED',REFERENCE:'[NA Pkgs.'+code+']'}))};InGaugeWorkspace.open();});
        await page.locator('[data-mt-packages]').click();assert(await page.locator('[data-ig-package-keep="BBSUM"]').isChecked(),'Count/Ignore overrides an older saved exclusion');
        await page.locator('[data-ig-package-keep="BBSUM"]').uncheck();await page.locator('[data-ig-packages-save]').click();
        assert.equal(await page.evaluate(()=>InGaugeSettings.lineRules(InGaugeWorkspace.state)['2090|BBSUM']),'ignore');
        assert.equal(await page.evaluate(()=>document.getElementById('igMonthlyTally')._mtComparison.lines.find(l=>l.pkg==='BBSUM').ignoredCount),1,'the monthly list is rebuilt from the saved picker choice');
        await page.locator('[data-mt-lines]').click();await page.locator('[data-move="2090|BBSUM"][data-to="count"]').click();await page.locator('.ul-x').click();
        await page.locator('[data-mt-packages]').click();assert(await page.locator('[data-ig-package-keep="BBSUM"]').isChecked(),'the detailed picker follows Keep in Count/Ignore');await page.locator('#igSettingsDone').click();

        // A background automatic monthly run keeps its amount basis stable until it finishes.
        await page.evaluate(()=>{InGaugeWorkspace.state.monthlyAutomation={stage:'reading'};});await page.locator('[data-mt-packages]').click();assert(await page.locator('#igJournalAmountBasis').isDisabled(),'an active monthly run locks the report basis');assert(await page.locator('[data-ig-packages-save]').isDisabled(),'package choices cannot be saved during the run');const basisDuringRun=await page.evaluate(()=>InGaugeSettings.journal(InGaugeWorkspace.state).journalAmountBasis);await page.locator('#igSettingsDone').click();await page.evaluate(()=>{InGaugeWorkspace.state.monthlyAutomation={stage:'attention'};});await page.locator('[data-mt-packages]').click();assert(await page.locator('#igJournalAmountBasis').isEnabled(),'a completed run unlocks the settings');assert.equal(await page.locator('#igJournalAmountBasis').inputValue(),basisDuringRun);await page.locator('#igSettingsDone').click();
        assert.equal(await page.evaluate(() => requests.length), 0); assert.deepEqual(errors, []);
      } finally { await page.close(); }
    }
    console.log('IN-Gauge settings passed on desktop and phone: accessible drawer, scoped persistence, live feature controls, financial guards, optional chart display and reset without source-data changes. Breakfast-code defaults, replacement, manual suggestions, monthly totals, invalidation, conflict/selection guards and reset passed. All external actions mocked.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exit(1); });
