// Personal IN-Gauge controls. Financial checks and target authorization stay in the audit engine.
(function (W) {
  'use strict';
  const SCHEMA = 1;
  const DEFAULTS = Object.freeze({ quickReview: true, monthly: true, manual: true, automatic: true, find: true, automation: true,
    add: true, edit: true, approve: true, deny: true, remove: true, graphs: true, breakdown: true,
    history: true, hints: true, compact: false, autoOpenRun: true, landing: W.InGaugeOverview ? 'overview' : 'monthly' });
  const KEYS = Object.freeze(Object.keys(DEFAULTS));
  const BOOL_KEYS = KEYS.filter(k => k !== 'landing');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let state = null, trigger = null, error = '', packageOnly=false, packageDraft=null;
  const doc = () => W.document;
  const overlay = () => doc()?.getElementById('igSettingsOverlay');
  function identity(S = {}) {
    const b = S.binding || {};
    return S.targetKey || JSON.stringify([b.portalUrl || '', b.tenantId || '', b.propertyId || '', b.departmentId || '']);
  }
  function key(S = {}) {
    let uid = '', space = '';
    try { uid = String(W.firebase?.auth?.().currentUser?.uid || ''); } catch (_) {}
    try { space = typeof HOTEL_ID !== 'undefined' ? String(HOTEL_ID || '') : ''; } catch (_) {}
    return 'ho_ingauge_settings_v1:' + [uid || space || 'local', space || 'local', identity(S)].map(encodeURIComponent).join(':');
  }
  function journalKey(S={}) {
    const C=W.InGaugeAuditCore;if(!C)throw Error('Refresh the app to load journal settings.');
    const b=C.binding(S.binding),base=key({...S,targetKey:'',binding:{}});
    return base.replace('ho_ingauge_settings_v1:','ho_ingauge_journal_codes_v1:')+':'+encodeURIComponent(JSON.stringify([b.portalUrl,b.tenantId,b.propertyId,b.departmentId]));
  }
  // Package choices live in Firebase per hotel (so a phone that blocks storage still keeps them);
  // this device's storage is only a cache. mem is the copy used right now.
  const mem = {}, pulled = {}, saves = {};
  const hotelRef = () => { try { return typeof _ref !== 'undefined' && _ref && typeof _ref.child === 'function' ? _ref : null; } catch (_) { return null; } };
  const fbPath = path => 'ingauge/journalChoices/' + (String(path).split('').reduce((h, c) => ((h * 33) ^ c.charCodeAt(0)) >>> 0, 5381).toString(36)) + '_' + String(path).length;
  function sharedPath(S){const b=W.InGaugeAuditCore.binding(S.binding);return 'ingauge/journalChoices/t'+encodeURIComponent(JSON.stringify([b.portalUrl,b.tenantId,b.propertyId,b.departmentId])).replace(/\./g,'%2E');}
  function saveJournalStatus(S){return saves[journalKey(S)]||Promise.resolve({stored:'device'});}
  function storedChoices(S) {
    const path = journalKey(S);
    if (mem[path]) return mem[path];
    let local = null; try { local = JSON.parse(W.localStorage.getItem(path) || 'null'); } catch (_) {}
    if (!pulled[path] && hotelRef()) { try { pull(S, path, local); } catch (_) { pulled[path] = false; } }
    return local;
  }
  function pull(S, path, local) {
    pulled[path] = true;
    const ref = hotelRef(); if (!ref) return;
    const owner=journalKey(S),shared=sharedPath(S);
    Promise.resolve(ref.child(shared).once('value')).then(async snap => {
      if(!snap?.val())snap=await ref.child(fbPath(path)).once('value');
      if(hotelRef()!==ref||journalKey(S)!==owner)return;
      const v = snap && snap.val(); if (!v || typeof v.json !== 'string'||v.binding&&!W.InGaugeAuditCore.sameBinding(v.binding,S.binding)) return;
      let rec; try { rec = JSON.parse(v.json); } catch (_) { return; }
      if (!rec || (rec.schema !== 1 && rec.schema !== 2)) return;
      const have = mem[path] || local; if (have && Number(have.at || 0) >= Number(v.at || 0)) return;
      mem[path] = { ...rec, at: Number(v.at || 0) };
      try { W.localStorage.setItem(path, JSON.stringify(mem[path])); } catch (_) {}
      try { W.MonthlyTally?.render(S, doc()?.getElementById('igMonthlyTally')); } catch (_) {}
      try { if (state === S) paint(); } catch (_) {}
    }).catch(() => { pulled[path] = false; });
  }
  function journal(S={}) {
    try {const stored=storedChoices(S);if(stored?.schema===2){const codeMapping=W.InGaugeAuditCore.journalMapping({codeMapping:stored.codeMapping});const productIds=validateProductIds(stored.productIds),extra=stored.excludedPackageCodes===undefined?{}:{excludedPackageCodes:W.InGaugeAuditCore.packageCodeScope(stored.excludedPackageCodes).codes};return {breakfastCode:stored.breakfastCode||'2090',codeMapping,productIds,journalAmountBasis:validateAmountBasis(stored.journalAmountBasis),...extra};}if(stored?.schema===1){const code=stored.breakfastCode;W.InGaugeAuditCore.journalMapping({breakfastCode:code});return {breakfastCode:code.trim(),journalAmountBasis:'NET'};}}catch(_){}
    return {breakfastCode:'2090',journalAmountBasis:'NET'};
  }
  function validateAmountBasis(value){if(value===undefined)return 'NET';if(!['NET','GROSS'].includes(value))throw Error('Choose Net Revenue or As posted (Gross Revenue) for the Opera report.');return value;}
  function validateProductIds(value){if(value==null)return null;if(!Array.isArray(value)||!value.length||value.length>1000||value.some(id=>typeof id!=='string'||!id.trim()||id.length>80)||new Set(value).size!==value.length)throw Error('Select at least one IN-Gauge package, or choose All packages.');return [...value];}
  function setJournal(S={},patch={}) {
    if(!patch||typeof patch!=='object'||Array.isArray(patch)||!Object.keys(patch).length||Object.keys(patch).some(k=>!['breakfastCode','codeMapping','productIds','excludedPackageCodes','journalAmountBasis'].includes(k)))throw Error('Choose valid package and journal code settings.');
    const before=journal(S),next={...before};
    if('breakfastCode' in patch){W.InGaugeAuditCore.journalMapping({breakfastCode:patch.breakfastCode});next.breakfastCode=patch.breakfastCode.trim();if(before.codeMapping&&!('codeMapping' in patch)){next.codeMapping={...before.codeMapping};if(next.codeMapping[before.breakfastCode]==='BB')delete next.codeMapping[before.breakfastCode];if(next.codeMapping[next.breakfastCode]&&next.codeMapping[next.breakfastCode]!=='BB')throw Error('The breakfast code is already assigned to another package family.');next.codeMapping[next.breakfastCode]='BB';}}
    if('codeMapping' in patch)next.codeMapping=W.InGaugeAuditCore.journalMapping({codeMapping:patch.codeMapping});
    if('excludedPackageCodes' in patch)next.excludedPackageCodes=W.InGaugeAuditCore.packageCodeScope(patch.excludedPackageCodes).codes;
    if('productIds' in patch)next.productIds=validateProductIds(patch.productIds);
    if('journalAmountBasis' in patch){if(patch.journalAmountBasis===undefined)throw Error('Choose the Opera report amount.');next.journalAmountBasis=validateAmountBasis(patch.journalAmountBasis);}
    const extended=next.codeMapping!==undefined||next.productIds!==undefined||next.excludedPackageCodes!==undefined||next.journalAmountBasis!==undefined;if(extended){next.codeMapping=W.InGaugeAuditCore.journalMapping(next);next.productIds=validateProductIds(next.productIds);}
    const path=journalKey(S);
    const rec = { schema: extended ? 2 : 1, ...next, at: Date.now() };
    const prior=mem[path];let cached=false;
    try{W.localStorage.setItem(path,JSON.stringify(rec));cached=true;}catch(_){}
    const ref=hotelRef();if(!ref&&!cached)throw Error('The package choices could not be saved. Check your connection and try again.');
    mem[path]=rec;
    if(ref){
      let write;try{write=ref.child(sharedPath(S)).set({json:JSON.stringify(rec),at:rec.at,binding:W.InGaugeAuditCore.binding(S.binding),by:String(W.firebase?.auth?.().currentUser?.uid||'')});}catch(e){write=Promise.reject(e);}
      saves[path]=Promise.resolve(write).then(()=>({stored:'cloud'}),()=>{
        if(cached)return {stored:'device',warning:'Saved on this device. Cloud sync failed; other devices may still show the previous choices.'};
        if(mem[path]===rec){if(prior)mem[path]=prior;else delete mem[path];}
        return {stored:'none',error:'Package choices were not saved. Reconnect and try again; this device cannot keep a local copy.'};
      });
    }else saves[path]=Promise.resolve({stored:'device'});
    return next;
  }
  const FAMILIES={ROOM:'Room upselling',EC:'Early check-in',LC:'Late checkout',BB:'Breakfast',DIN:'Dinner',LUNCH:'Lunch',HB:'Half board',FB:'Full board',exclude:'Exclude'};
  function lineRules(S={}){if(W.UpsellLines?.resolve)return W.UpsellLines.resolve(S).rules;return W.UpsellLines?.load(S.targetKey||[S.binding?.portalUrl,S.binding?.tenantId,S.binding?.propertyId,S.binding?.departmentId].join('|'))||{};}
  function packageLineChoices(){if(!W.UpsellLines)return null;const resolved=W.UpsellLines.resolve?W.UpsellLines.resolve(state):null,key=resolved?resolved.hotel:(state.targetKey||[state.binding?.portalUrl,state.binding?.tenantId,state.binding?.propertyId,state.binding?.departmentId].join('|')),rules=lineRules(state);for(const row of overlay().querySelectorAll('[data-ig-package-code-row]'))for(const tx of (row.dataset.transactions||'').split(' ').filter(Boolean))rules[tx+'|'+row.dataset.igPackageCodeRow]=row.querySelector('[data-ig-package-keep]').checked?'count':'ignore';return {key,rules};}
  function savePackageLines(choice){if(!choice)return;W.UpsellLines.save(choice.key,choice.rules);W.MonthlyTally?.render(state,doc().getElementById('igMonthlyTally'));}
  function packageCodeControls(S,codes,disabled){
    const C=W.InGaugeAuditCore,scope=C.packageCodeScope(codes.excludedPackageCodes||[]),source=S.independent?S.reports?.journal:W.ManualUpsells?.state?.data?.journal,groups=new Map(),adagio=/\badagio\b/i.test(S.binding?.property||'');
    for(const code of [...scope.codes,...(adagio?['BBSUM','BBWIN']:[])])groups.set(code,{code,count:0,cents:0,known:true,transactions:new Set(adagio&&['BBSUM','BBWIN'].includes(code)?['2090']:[])});
    for(const row of source?.rows||[]){const code=scope.codeOf(row);if(!code)continue;const g=groups.get(code)||{code,count:0,cents:0,known:true,transactions:new Set()};g.count++;g.transactions.add(String(row.TRX_CODE||''));const debit=W.ManualUpsells?.amount?.(row.CASHIER_DEBIT),credit=W.ManualUpsells?.amount?.(row.CASHIER_CREDIT);if(debit==null||credit==null)g.known=false;else g.cents+=debit-credit;groups.set(code,g);}
    const kept=g=>{if(!W.UpsellLines)return !scope.codes.includes(g.code);const rules=lineRules(S),lines=doc().getElementById('igMonthlyTally')?._mtComparison?.lines?.filter(l=>l.pkg===g.code)||[];if(lines.length)return lines.some(l=>l.ignoredCount<l.count);return [...g.transactions].some(tx=>{const rule=rules[tx+'|'+g.code];return rule==='count'||rule!=='ignore'&&!scope.codes.includes(g.code)&&!C.lineDecision({TRX_CODE:tx,REFERENCE:'[NA Pkgs.'+g.code+']'},'',{},rules).ignore;});};
    const rows=[...groups.values()].sort((a,b)=>a.code.localeCompare(b.code)).map(g=>`<label class="iga-settings-row iga-package-token" draggable="${!disabled}" data-ig-package-code-row="${esc(g.code)}" data-transactions="${esc([...g.transactions].join(' '))}"><span class="iga-settings-copy"><b>${esc(g.code)}</b><small>Transaction ${esc([...g.transactions].join(', ')||'not loaded')} · ${g.count} posting(s)${g.count&&g.known?' · '+(g.cents/100).toFixed(2)+' net':''}</small></span><input type="checkbox" data-ig-package-keep="${esc(g.code)}" aria-label="Keep package ${esc(g.code)}" ${kept(g)?'checked':''} ${disabled?'disabled':''}></label>`).join('');
    return `<section class="iga-settings-group"><h3>Package codes inside a shared transaction</h3><p class="iga-settings-context">A transaction such as 2090 can contain both booking packages and upsells. Drag a package code between the lists, or use its checkbox. Choices apply only to ${esc(S.binding?.property||'this hotel')}.</p><label class="iga-settings-row" data-ig-package-file-drop><span>Drop an Opera journal here or choose a file</span><input type="file" data-ig-package-journal accept=".txt,.tsv" ${disabled?'disabled':''}></label>${adagio?`<button type="button" class="btn" data-ig-package-adagio ${disabled?'disabled':''}>Adagio breakfast · exclude BBSUM / BBWIN</button><p class="iga-settings-context">Keeps transaction 2090 as Breakfast and keeps UPS…BB package codes.</p>`:''}<div class="iga-package-bins"><section data-ig-package-drop="keep"><h4>Keep as upsell</h4><div data-ig-package-items="keep">${rows||'<p>Load a journal to see its [NA Pkgs.CODE] package codes.</p>'}</div></section><section data-ig-package-drop="exclude"><h4>Exclude booking packages</h4><div data-ig-package-items="exclude"></div></section></div><p id="igPackageScopeCount" class="iga-settings-context" role="status"></p><small>Manual upsells without an automatic package marker stay included unless ignored in Count/Ignore. Reversals carrying an excluded package code are excluded with that package. No IN-Gauge record is deleted by these choices.</small></section>`;
  }
  function refreshPackageScope(){
    const root=overlay();if(!root)return;let keep=0,exclude=0;const focus=doc().activeElement,q=(doc().getElementById('igPackageSearch')?.value||'').trim().toLowerCase();
    for(const row of root.querySelectorAll('[data-ig-package-code-row]')){const checked=row.querySelector('[data-ig-package-keep]').checked,bin=checked?'keep':'exclude';if(checked)keep++;else exclude++;const holder=root.querySelector('[data-ig-package-items="'+bin+'"]');if(holder&&row.parentElement!==holder)holder.append(row);row.hidden=!!q&&!(row.dataset.igPackageCodeRow+' '+row.dataset.transactions).toLowerCase().includes(q);row.dataset.state=bin;}
    if(focus?.isConnected&&focus.matches?.('[data-ig-package-keep]')&&doc().activeElement!==focus)focus.focus({preventScroll:true});const count=doc().getElementById('igPackageScopeCount');if(count)count.textContent=keep+' package code(s) kept · '+exclude+' excluded';
  }
  function packageExclusions(){const next=new Set(journal(state).excludedPackageCodes||[]);for(const input of overlay().querySelectorAll('[data-ig-package-keep]')){if(input.checked)next.delete(input.dataset.igPackageKeep);else next.add(input.dataset.igPackageKeep);}return [...next];}
  async function dropPackageJournal(files){
    if(locked(state))throw Error('Wait for the current upload or automation to finish.');if(files.length!==1||! /\.(txt|tsv)$/i.test(files[0].name||''))throw Error('Choose one Opera journal text file.');
    const root=overlay(),codeMapping={};for(const row of root.querySelectorAll('[data-ig-code-row]')){const code=row.querySelector('[data-ig-code]').value.trim(),family=row.querySelector('[data-ig-code-family]').value,keep=row.querySelector('[data-ig-code-keep]');if(keep?.checked&&!family)throw Error('Choose the package type for '+code+' before replacing the journal. Your choices are kept.');codeMapping[code]=keep&&!keep.checked?'exclude':family;}
    packageDraft={...journal(state),journalAmountBasis:doc().getElementById('igJournalAmountBasis').value,codeMapping,excludedPackageCodes:packageExclusions(),productIds:doc().getElementById('igAllProducts').checked?null:[...root.querySelectorAll('[data-ig-product-id]:checked')].map(e=>e.dataset.igProductId)};
    await W.InGaugeWorkspace.upload('journal',files[0]);error='';paint();
  }
  function packageControls(S,codes,disabled){
    const mapping=W.InGaugeAuditCore.journalMapping(codes),source=S.independent?S.reports?.journal:W.ManualUpsells?.state?.data?.journal,found=new Map();
    for(const row of source?.rows||[]){const code=String(row.TRX_CODE||'').trim();if(/^\d{1,10}$/.test(code)&&!found.has(code))found.set(code,String(row.TRX_DESC||''));}
    const all=[...new Set([...Object.keys(mapping),...found.keys()])].sort((a,b)=>Number(found.has(b))-Number(found.has(a))||Number(a)-Number(b)),compared=doc().getElementById('igMonthlyTally')?._mtComparison,totals=new Map((compared?.codes||[]).map(row=>[row.code,row]));
    const codeLabel=code=>{const row=totals.get(code);return (found.get(code)||(!found.has(code)?'Saved code · '+(FAMILIES[mapping[code]]||'Package'):(mapping[code]&&mapping[code]!=='exclude'?FAMILIES[mapping[code]]:'Journal charge')))+(row?' · '+(compared.currency||'AED')+' '+(row.cents/100).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:2})+' · '+row.count+' posting(s)':'');};
    const extras=`<button type="button" class="btn" data-ig-code-add ${disabled?'disabled':''}>Add another code</button><h4>IN-Gauge packages</h4><label class="iga-settings-row"><span>Include all IN-Gauge packages</span><input id="igAllProducts" type="checkbox" ${codes.productIds==null?'checked':''} ${disabled?'disabled':''}></label><div id="igPackageProductRows">${(S.snapshot?.products||[]).map(p=>`<label class="iga-settings-row"><span class="iga-settings-copy"><b>${esc(p.name||'Unnamed package')}</b><small>Code: ${esc(p.code||'—')}${p.sku?' · SKU '+esc(p.sku):''} · ID ${esc(p.id)}</small></span><input type="checkbox" data-ig-product-id="${esc(p.id)}" ${codes.productIds==null||codes.productIds.includes(String(p.id))?'checked':''} ${disabled?'disabled':''}></label>`).join('')||'<p class="iga-settings-context">Fetch IN-Gauge records to load the package list.</p>'}</div><div class="iga-package-actions"><button type="button" class="btn gold" data-ig-packages-save ${disabled?'disabled':''}>Save choices</button><button type="button" class="btn" data-ig-packages-reset ${disabled?'disabled':''}>Use default choices</button></div>`;
    return `<section class="iga-settings-group iga-package-selection"><h3>${packageOnly?'Keep / Exclude':'Packages and Opera codes'}</h3><p class="iga-settings-context">Keep the packages your team added, including packages added with the booking. Seller credit follows the package activity log. Choices are saved for this hotel on this device.</p><div class="iga-journal-amount"><label for="igJournalAmountBasis"><b>Opera report amount</b></label><p class="iga-settings-context" id="igJournalAmountBasisHint">Use the same Revenue option as your manual journal. Automatic pulls use this choice for this hotel.</p><select id="igJournalAmountBasis" aria-describedby="igJournalAmountBasisHint" ${disabled?'disabled':''}><option value="NET" ${(codes.journalAmountBasis||'NET')==='NET'?'selected':''}>Net Revenue</option><option value="GROSS" ${codes.journalAmountBasis==='GROSS'?'selected':''}>As posted (Gross Revenue)</option></select></div>${packageOnly?'<label class="iga-package-search">Find a package or code<input id="igPackageSearch" type="search" placeholder="Name or Opera code…" autocomplete="off"></label><p id="igPackageCount" class="iga-settings-context" aria-live="polite"></p>':''}<div id="igPackageCodeRows">${all.map(code=>codeRow(code,mapping[code]||'exclude',codeLabel(code),disabled)).join('')}</div>${packageCodeControls(S,codes,disabled)}${packageOnly?'<details class="iga-package-advanced"><summary>Advanced options</summary>'+extras+'</details>':extras}</section>`;
  }
  function codeRow(code='',family='exclude',label='',disabled=false){
    const edit=`<label><span>Opera code</span><input data-ig-code type="text" inputmode="numeric" maxlength="10" value="${esc(code)}" aria-label="Opera transaction code" ${disabled?'disabled':''}></label><label><span>Package type</span><select data-ig-code-family aria-label="Package type for ${esc(code)}" ${disabled?'disabled':''}><option value="">Choose package type…</option>${Object.entries(FAMILIES).map(([f,n])=>`<option value="${f}" ${f===family?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
    if(!packageOnly)return `<div class="iga-package-code-row" data-ig-code-row>${edit}</div>`;
    const suggested=W.InGaugeAuditCore.kind(label)||W.InGaugeAuditCore.kind(code)||'';
    return `<article class="iga-package-pick" data-ig-code-row data-description="${esc(label)}" data-last-family="${family!=='exclude'?esc(family):''}" data-suggested-family="${esc(suggested)}"><div class="iga-package-pick-top"><div><b data-ig-code-title>${esc(code||'New code')}</b><p>${esc(label||FAMILIES[family]||'Check the journal description')}</p></div><label class="iga-package-keep"><input type="checkbox" data-ig-code-keep ${family!=='exclude'?'checked':''} ${disabled?'disabled':''}><span>Keep</span></label></div><span data-ig-code-status class="iga-package-status"></span><details class="iga-package-code-details" ${!code?'open':''}><summary>Details</summary><div class="iga-package-code-row">${edit}</div>${!code?'<button type="button" class="btn" data-ig-code-remove>Remove this new code</button>':''}</details></article>`;
  }
  function refreshPackageRows(){
    const root=overlay();if(!packageOnly||!root)return;let kept=0,excluded=0,review=0;const query=(doc().getElementById('igPackageSearch')?.value||'').trim().toLowerCase();
    for(const row of root.querySelectorAll('[data-ig-code-row]')){const keep=row.querySelector('[data-ig-code-keep]'),select=row.querySelector('[data-ig-code-family]'),code=row.querySelector('[data-ig-code]').value.trim();if(!keep)continue;const needs=keep.checked&&!select.value;row.dataset.state=needs?'review':keep.checked?'keep':'exclude';row.querySelector('[data-ig-code-title]').textContent=code||'New code';row.querySelector('[data-ig-code-status]').textContent=needs?'Needs review · choose package type':keep.checked?'Kept · '+(FAMILIES[select.value]||'Package'):'Excluded';if(needs)review++;else if(keep.checked)kept++;else excluded++;row.hidden=!!query&&!([code,row.dataset.description,FAMILIES[select.value]].join(' ').toLowerCase().includes(query));}
    refreshPackageScope();
    const count=doc().getElementById('igPackageCount');if(count)count.textContent=kept+' kept · '+excluded+' excluded'+(review?' · '+review+' need review':'');
  }
  function landingOptions(prefs) {
    return [...(W.InGaugeOverview ? [['overview', 'Daily overview']] : []), ['monthly', 'Compare totals'], ['audit', 'Review & fix'], ['edit', 'Find a sale']].filter(([value]) => value === 'overview' && !!W.InGaugeOverview || value === 'audit' || value === 'monthly' && prefs.monthly || value === 'edit' && prefs.find);
  }
  function normalize(value) {
    const next = { ...DEFAULTS };
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      for (const k of BOOL_KEYS) if (typeof value[k] === 'boolean') next[k] = value[k];
      if (['overview', 'monthly', 'audit', 'edit'].includes(value.landing)) next.landing = value.landing;
    }
    if (!next.manual && !next.automatic) { next.manual = true; next.automatic = true; }
    if (!landingOptions(next).some(([v]) => v === next.landing)) next.landing = 'audit';
    return next;
  }
  function get(S = {}) {
    try {
      const value = JSON.parse(W.localStorage.getItem(key(S)) || 'null');
      return normalize(value?.schema === SCHEMA ? value.prefs : null);
    } catch (_) { return { ...DEFAULTS }; }
  }
  function set(S = {}, patch = {}) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw Error('Choose valid settings.');
    for (const k of Object.keys(patch)) {
      if (!KEYS.includes(k)) throw Error('Unknown IN-Gauge setting.');
      if (k === 'landing' ? !['overview', 'monthly', 'audit', 'edit'].includes(patch[k]) : typeof patch[k] !== 'boolean') throw Error('Choose a valid value for this setting.');
    }
    const merged = { ...get(S), ...patch };
    if (!merged.manual && !merged.automatic) throw Error('Keep Manual upsells or Automatic packages switched on.');
    const next = normalize(merged);
    try { W.localStorage.setItem(key(S), JSON.stringify({ schema: SCHEMA, prefs: next })); }
    catch (_) { throw Error('Settings could not be saved on this device. Allow browser storage and try again.'); }
    return next;
  }
  function reset(S = {}) { return set(S, { ...DEFAULTS }); }
  const GROUPS = [
    ['Tools', [
      ['quickReview', 'Review list', 'A list for approvals, denials and individual package reviews.'],
      ['monthly', 'Monthly totals', 'Compare Opera postings with approved and pending sales.'],
      ['manual', 'Manual upsells', 'Check Journal sales and seller requests.'],
      ['automatic', 'Automatic packages', 'Check imported packages and automatic seller credit.'],
      ['find', 'Find a sale', 'Search and review existing packages.'],
      ['automation', 'Run reviewed changes', 'Apply only the changes you select and confirm.']
    ]],
    ['Allowed changes', [
      ['add', 'Add missing sales', 'Prepare new manual upsells for review.'],
      ['edit', 'Edit packages', 'Change a reviewed package, seller, dates or charge.'],
      ['approve', 'Approve pending requests', 'Review and approve existing seller requests.'],
      ['deny', 'Deny requests', 'Review a reason before denying a request.'],
      ['remove', 'Remove records', 'Review a reason before removing an eligible record.']
    ]],
    ['Display', [
      ['graphs', 'Revenue graphs', 'Show monthly and daily comparison charts.'],
      ['breakdown', 'Product breakdown', 'Show totals grouped by package type.'],
      ['history', 'Change history', 'Show saved runs and their verified outcomes.'],
      ['hints', 'Help and explanations', 'Show extra guidance beside controls.'],
      ['compact', 'Compact cards', 'Use less space in the review and search lists.'],
      ['autoOpenRun', 'Open run progress automatically', 'Open the progress window when a cloud run starts.']
    ]]
  ];
  function locked(S) {
    const stage=S?.monthlyAutomation?.stage||S?.monthlyAutomation?.state,monthlyActive=!!stage&&!['done','complete','completed','attention','cancelled','failed','error','held','needs_evidence','stopped'].includes(stage);
    return !!(S?.busy || S?.uploading || S?.switching || monthlyActive || W.InGaugeWorkspace?.settingsLocked?.());
  }
  function focusable(root) {
    return [...root.querySelectorAll('button, input, select, summary, [tabindex="0"]')].filter(node => !node.disabled && !node.hidden && node.getClientRects().length);
  }
  function paint() {
    const root = overlay(); if (!root || root.hidden || !state) return;
    const prefs = get(state), codes={...journal(state),...(packageDraft||{})}, disabled = locked(state), body = root.querySelector('.iga-settings-body'), top = body?.scrollTop || 0;
    const focused = root.contains(doc().activeElement) ? doc().activeElement.id : '';
    const expanded = new Set([...root.querySelectorAll('details[open]')].map(node => node.dataset.igSettingGroup));
    const firstPaint = !root.querySelector('.iga-settings-panel');
    const row = ([name, title, description]) => `<label class="iga-settings-row" for="igSetting-${name}"><span class="iga-settings-copy"><b>${esc(title)}</b><small>${esc(description)}</small></span><input id="igSetting-${name}" type="checkbox" role="switch" data-ig-setting="${name}" ${prefs[name] ? 'checked' : ''} ${disabled ? 'disabled' : ''}></label>`;
    root.innerHTML = `<section class="iga-editor iga-settings-panel" role="dialog" aria-modal="true" aria-labelledby="igSettingsTitle" aria-describedby="igSettingsContext"><header class="iga-settings-header"><div><span class="iga-eyebrow">PERSONAL PREFERENCES</span><h2 id="igSettingsTitle">IN-Gauge settings</h2><p class="iga-settings-context" id="igSettingsContext">${esc(state.binding?.property || 'Choose a hotel to keep its settings separate')} · saved on this device</p></div><button type="button" id="igSettingsClose" data-ig-settings-close aria-label="Close settings">×</button></header><div class="iga-settings-body"><section class="iga-settings-group"><h3>Hotel connection</h3><p class="iga-settings-context">${esc(state.binding?.property || 'No hotel selected')} · ${esc(state.binding?.department || 'Choose the hotel and department to audit.')}</p><button type="button" class="btn" id="igSettingsHotel" data-ig-settings-hotel ${disabled ? 'disabled' : ''}>${state.binding ? 'Change hotel or connection' : 'Choose IN-Gauge hotel'}</button></section>${packageControls(state,codes,disabled||!state.binding)}<section class="iga-settings-group iga-journal-settings"><h3>Quick breakfast code</h3><p class="iga-settings-context">Used by Manual upsells and Monthly totals for this hotel. Saved on this device.</p><label for="igBreakfastCode">Breakfast upsell code</label><div class="iga-journal-code-input"><input id="igBreakfastCode" type="text" inputmode="numeric" autocomplete="off" maxlength="10" value="${esc(codes.breakfastCode)}" ${disabled||!state.binding?'disabled':''} aria-describedby="igBreakfastCodeHint"><button type="button" class="btn" id="igBreakfastCodeSave" data-ig-journal-save ${disabled||!state.binding?'disabled':''}>Save code</button></div><p class="iga-settings-context" id="igBreakfastCodeHint">Default: 2090. Changing it replaces the old breakfast code and clears earlier audit suggestions. Seller notes and existing-request checks still apply.</p><button type="button" class="btn" id="igBreakfastCodeReset" data-ig-journal-reset ${disabled||!state.binding||codes.breakfastCode==='2090'?'disabled':''}>Use default 2090</button></section><p class="iga-settings-note">Hotel verification, seller review and amount checks always stay on.</p><p class="iga-settings-error" id="igSettingsError" role="alert" ${error ? '' : 'hidden'}>${esc(error)}</p>${disabled ? '<p class="iga-settings-note">Settings are locked while a run, report upload or hotel change is in progress.</p>' : ''}${GROUPS.map(([title, rows], i) => i === 0 ? `<section class="iga-settings-group"><h3>${title}</h3>${rows.map(row).join('')}</section>` : `<details class="iga-settings-group" data-ig-setting-group="${i}" ${expanded.has(String(i)) ? 'open' : ''}><summary>${title}</summary><div class="iga-settings-group-body">${rows.map(row).join('')}</div></details>`).join('')}<section class="iga-settings-group"><h3>Start page</h3><p class="iga-settings-context" id="igSettingLandingLabel">Open this page when the tool starts</p><div class="iga-settings-landing-options" role="radiogroup" aria-labelledby="igSettingLandingLabel">${landingOptions(prefs).map(([value, label]) => `<label for="igSetting-landing-${value}"><input id="igSetting-landing-${value}" type="radio" name="igSettingsLanding" data-ig-setting="landing" value="${value}" ${prefs.landing === value ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span>${label}</span></label>`).join('')}</div></section></div><footer class="iga-settings-footer"><button type="button" class="btn" id="igSettingsReset" data-ig-settings-reset ${disabled ? 'disabled' : ''}>Reset preferences</button><button type="button" class="btn gold" id="igSettingsDone" data-ig-settings-close>Done</button></footer></section>`;
    if(packageOnly){root.classList.add('is-package-picker');doc().getElementById('igSettingsTitle').textContent='Choose what counts';root.querySelector('.iga-eyebrow').textContent='PACKAGES';for(const child of [...root.querySelector('.iga-settings-body').children])if(!child.classList.contains('iga-package-selection')&&child.id!=='igSettingsError')child.remove();doc().getElementById('igSettingsReset').remove();const footer=root.querySelector('.iga-settings-footer'),save=root.querySelector('[data-ig-packages-save]');doc().getElementById('igSettingsDone').textContent='Cancel';doc().getElementById('igSettingsDone').classList.remove('gold');footer.append(save);refreshPackageRows();}else root.classList.remove('is-package-picker');
    const nextBody = root.querySelector('.iga-settings-body'); if (nextBody) nextBody.scrollTop = top;
    if (focused && doc().getElementById(focused)) doc().getElementById(focused).focus({ preventScroll: true });
    refreshPackageScope();
    if (firstPaint) doc().getElementById('igSettingsClose')?.focus({ preventScroll: true });
  }
  function ensure() {
    let root = overlay(); if (root) return root;
    root = doc().createElement('div'); root.id = 'igSettingsOverlay'; root.className = 'iga-overlay iga-settings-overlay'; root.hidden = true;
    root.addEventListener('click', async event => {
      if (event.target === root || event.target.closest('[data-ig-settings-close]')) { close(); return; }
      if (event.target.closest('[data-ig-settings-hotel]')) {
        try { if (typeof W.InGaugeWorkspace?.openHotelSettings !== 'function') throw Error('Refresh the app to load hotel settings.'); W.InGaugeWorkspace.openHotelSettings(); }
        catch (cause) { error = cause.message || 'Hotel settings could not be opened.'; paint(); }
        return;
      }
      if(event.target.closest('[data-ig-package-adagio]')){for(const input of root.querySelectorAll('[data-ig-package-keep]')){if(['BBSUM','BBWIN'].includes(input.dataset.igPackageKeep))input.checked=false;else if(/^UPS\d+BB$/.test(input.dataset.igPackageKeep))input.checked=true;}for(const row of root.querySelectorAll('[data-ig-code-row]'))if(row.querySelector('[data-ig-code]').value==='2090'){row.querySelector('[data-ig-code-family]').value='BB';const keep=row.querySelector('[data-ig-code-keep]');if(keep)keep.checked=true;}refreshPackageRows();refreshPackageScope();return;}
      if(event.target.closest('[data-ig-code-add]')){doc().getElementById('igPackageCodeRows').insertAdjacentHTML('beforeend',codeRow());refreshPackageRows();doc().getElementById('igPackageCodeRows').lastElementChild.querySelector('[data-ig-code]').focus();return;}
      if(event.target.closest('[data-ig-code-remove]')){event.target.closest('[data-ig-code-row]').remove();refreshPackageRows();return;}
      if(packageOnly&&event.target.closest('[data-ig-packages-reset]')){const defaults=W.InGaugeAuditCore.journalMapping();for(const row of root.querySelectorAll('[data-ig-code-row]')){const family=defaults[row.querySelector('[data-ig-code]').value.trim()]||'exclude';row.querySelector('[data-ig-code-family]').value=family;row.querySelector('[data-ig-code-keep]').checked=family!=='exclude';}doc().getElementById('igAllProducts').checked=true;root.querySelectorAll('[data-ig-product-id]').forEach(e=>e.checked=true);root.querySelectorAll('[data-ig-package-keep]').forEach(e=>e.checked=true);refreshPackageRows();return;}
      if(event.target.closest('[data-ig-packages-save]')||event.target.closest('[data-ig-packages-reset]')){
        try{let patch;if(event.target.closest('[data-ig-packages-reset]'))patch={breakfastCode:'2090',codeMapping:W.InGaugeAuditCore.journalMapping(),productIds:null,excludedPackageCodes:[]};else{const codeMapping={};for(const row of root.querySelectorAll('[data-ig-code-row]')){const code=row.querySelector('[data-ig-code]').value.trim();if(!code)throw Error('Enter a numeric Opera code for each row.');if(code in codeMapping)throw Error('Opera code '+code+' is listed twice. Use one package family per code.');const keep=row.querySelector('[data-ig-code-keep]'),family=row.querySelector('[data-ig-code-family]').value;if(keep?.checked&&!family)throw Error('Choose the package type for code '+code+'.');codeMapping[code]=keep&&!keep.checked?'exclude':family;}const productIds=doc().getElementById('igAllProducts').checked?null:[...root.querySelectorAll('[data-ig-product-id]:checked')].map(e=>e.dataset.igProductId);patch={codeMapping,productIds,excludedPackageCodes:packageExclusions(),journalAmountBasis:doc().getElementById('igJournalAmountBasis').value};}const lineChoices=packageLineChoices();await W.InGaugeWorkspace.updateJournalCodes(patch);savePackageLines(lineChoices);error='';if(packageOnly){close();return;}}catch(cause){error=cause.message||'Package choices could not be saved.';if(packageOnly){const message=doc().getElementById('igSettingsError');message.textContent=error;message.hidden=false;message.scrollIntoView({block:'nearest'});return;}}paint();return;
      }
      const saveCode=event.target.closest('[data-ig-journal-save]'),resetCode=event.target.closest('[data-ig-journal-reset]');
      if(saveCode||resetCode){
        try {if(typeof W.InGaugeWorkspace?.updateJournalCodes!=='function')throw Error('Refresh the app to load journal controls.');await W.InGaugeWorkspace.updateJournalCodes({breakfastCode:resetCode?'2090':doc().getElementById('igBreakfastCode').value.trim()});error='';}
        catch(cause){error=cause.message||'The journal code could not be saved.';}paint();return;
      }
      if (!event.target.closest('[data-ig-settings-reset]')) return;
      try {
        if (typeof W.InGaugeWorkspace?.updateSettings !== 'function') throw Error('Refresh the app to load settings controls.');
        await W.InGaugeWorkspace.updateSettings({ ...DEFAULTS }); error = '';
      } catch (cause) { error = cause.message || 'Settings could not be updated.'; }
      paint();
    });
    root.addEventListener('dragstart',event=>{const row=event.target.closest('[data-ig-package-code-row]');if(!row||locked(state))return;event.dataTransfer.setData('application/x-hotelops-package',row.dataset.igPackageCodeRow);event.dataTransfer.effectAllowed='move';});
    root.addEventListener('dragover',event=>{if([...event.dataTransfer.types].includes('Files')||event.target.closest('[data-ig-package-drop]')){event.preventDefault();event.stopPropagation();}});
    root.addEventListener('drop',async event=>{event.preventDefault();event.stopPropagation();try{if(event.dataTransfer.files.length){await dropPackageJournal([...event.dataTransfer.files]);return;}if(locked(state))return;const bin=event.target.closest('[data-ig-package-drop]'),code=event.dataTransfer.getData('application/x-hotelops-package'),input=[...root.querySelectorAll('[data-ig-package-keep]')].find(e=>e.dataset.igPackageKeep===code);if(bin&&input){input.checked=bin.dataset.igPackageDrop==='keep';refreshPackageScope();}}catch(cause){error=cause.message;const node=doc().getElementById('igSettingsError');if(node){node.hidden=false;node.textContent=error;}}});
    root.addEventListener('input',event=>{if(event.target.id==='igPackageSearch'||event.target.hasAttribute('data-ig-code'))refreshPackageRows();});
    root.addEventListener('change', async event => {
      if(event.target.hasAttribute('data-ig-package-keep')){refreshPackageScope();return;}
      if(event.target.hasAttribute('data-ig-package-journal')){try{await dropPackageJournal([...event.target.files]);}catch(cause){error=cause.message;const node=doc().getElementById('igSettingsError');if(node){node.hidden=false;node.textContent=error;}}return;}
      if(packageOnly&&event.target.hasAttribute('data-ig-code-keep')){const row=event.target.closest('[data-ig-code-row]'),select=row.querySelector('[data-ig-code-family]');if(event.target.checked){select.value=row.dataset.lastFamily||row.dataset.suggestedFamily||'';if(!select.value){row.querySelector('details').open=true;select.focus();}}else{if(select.value&&select.value!=='exclude')row.dataset.lastFamily=select.value;select.value='exclude';}refreshPackageRows();return;}
      if(packageOnly&&event.target.hasAttribute('data-ig-code-family')){const row=event.target.closest('[data-ig-code-row]'),family=event.target.value;row.querySelector('[data-ig-code-keep]').checked=family!=='exclude';if(family&&family!=='exclude')row.dataset.lastFamily=family;refreshPackageRows();return;}

      if(event.target.id==='igAllProducts'){root.querySelectorAll('[data-ig-product-id]').forEach(e=>e.checked=event.target.checked);return;}if(event.target.dataset.igProductId){doc().getElementById('igAllProducts').checked=false;return;}
      const name = event.target.dataset.igSetting; if (!name) return;
      try {
        if (typeof W.InGaugeWorkspace?.updateSettings !== 'function') throw Error('Refresh the app to load settings controls.');
        await W.InGaugeWorkspace.updateSettings({ [name]: name === 'landing' ? event.target.value : event.target.checked }); error = '';
      } catch (cause) { error = cause.message || 'Settings could not be updated.'; }
      paint();
    });
    root.addEventListener('keydown', event => {
      if(event.key==='Enter'&&event.target.id==='igBreakfastCode'){event.preventDefault();doc().getElementById('igBreakfastCodeSave')?.click();return;}
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); }
      if (event.key !== 'Tab') return;
      const items = focusable(root), first = items[0], last = items.at(-1);
      if (!first) return;
      if (event.shiftKey && (doc().activeElement === first || !root.contains(doc().activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (doc().activeElement === last || !root.contains(doc().activeElement))) { event.preventDefault(); first.focus(); }
    });
    doc().body.appendChild(root); return root;
  }
  function open(S, source, onlyPackages=false) {
    packageDraft=null;packageOnly=onlyPackages;state = S; trigger = source || doc().activeElement; error = '';
    const root = ensure(); root.hidden = false; trigger?.setAttribute?.('aria-expanded', 'true'); paint();const body=root.querySelector('.iga-settings-body');if(body)body.scrollTop=0; doc().getElementById('igSettingsClose')?.focus({ preventScroll: true });
  }
  function close() {
    packageDraft=null;
    const root = overlay(); if (root) root.hidden = true;
    trigger?.setAttribute?.('aria-expanded', 'false'); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); trigger = null;
  }
  function sync(S) { state = S; paint(); }
  W.InGaugeSettings = {lineRules, SCHEMA, DEFAULTS, KEYS, get, key, set, reset, journalKey, journal, setJournal, saveJournalStatus, open, openPackages:(S,source)=>open(S,source,true), close, sync };
})(typeof window !== 'undefined' ? window : globalThis);
