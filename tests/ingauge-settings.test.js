'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const plain = value => JSON.parse(JSON.stringify(value));
const binding = extra => ({ portalUrl: 'https://app.fpg-ingauge.com/', tenantId: '1', propertyId: '2', departmentId: '3', property: 'Example Hotel', department: 'Front Desk', ...extra });

function fixture() {
  const values = new Map(), writes = [];
  const sb = {
    console, JSON, Date, Map, Set, String, Object, Array, URL, InGaugeAuditCore:require('../ingauge-audit-core'),
    HOTEL_ID: 'private-example', uid: 'owner-one',
    document: { readyState: 'loading', addEventListener() {}, getElementById: () => null, querySelector: () => null },
    localStorage: { getItem: key => values.get(key) ?? null, setItem: (key, value) => { writes.push([key, value]); values.set(key, value); }, removeItem: key => values.delete(key) },
    addEventListener() {}, setTimeout: () => 0, clearTimeout() {},
    _ref: { child(p) { if (!/^ingauge\/journalChoices\//.test(p)) throw Error('Preferences must never write financial storage'); return { set: async v => { sb.fbWrites.push([p, v]); }, once: async () => ({ val: () => sb.fbRead || null }) }; } }, fbWrites: [],
  };
  sb.firebase = { auth: () => ({ currentUser: { uid: sb.uid } }) };
  sb.window = sb; sb.globalThis = sb;
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'ingauge-settings.js'), 'utf8'), sb);
  return { sb, api: sb.InGaugeSettings, values, writes, state: { binding: binding() } };
}

test('settings start with enabled features, ordinary layout and monthly landing', () => {
  const { api, state } = fixture(), prefs = plain(api.get(state));
  assert.deepEqual(prefs, plain(api.DEFAULTS));
  assert.equal(prefs.compact, false); assert.equal(prefs.landing, 'monthly');
  for (const key of ['monthly', 'manual', 'automatic', 'find', 'automation', 'add', 'edit', 'approve', 'deny', 'remove', 'graphs', 'breakdown', 'history', 'hints', 'autoOpenRun']) assert.equal(prefs[key], true, key);
});

test('preferences persist by complete target identity, account and private namespace', () => {
  const { sb, api, state } = fixture(), original = api.key(state);
  api.set(state, { graphs: false, compact: true, remove: false });
  assert.equal(api.get(state).graphs, false); assert.equal(api.get(state).compact, true);
  for (const change of [{ propertyId: '22' }, { departmentId: '33' }, { tenantId: '11' }, { portalUrl: 'https://other.fpg-ingauge.com/' }]) {
    const other = { binding: binding(change) };
    assert.notEqual(api.key(other), original, JSON.stringify(change));
    assert.equal(api.get(other).graphs, true, 'another target cannot inherit disabled graphs');
  }
  sb.uid = 'owner-two'; assert.notEqual(api.key(state), original); assert.equal(api.get(state).compact, false);
  sb.uid = 'owner-one'; sb.HOTEL_ID = 'private-other'; assert.notEqual(api.key(state), original); assert.equal(api.get(state).remove, true);
  sb.HOTEL_ID = 'private-example'; assert.equal(api.key(state), original); assert.equal(api.get(state).remove, false);
});

test('hotel display names do not change a target preference identity', () => {
  const { api, state } = fixture();
  api.set(state, { hints: false });
  const renamed = { binding: binding({ property: 'Renamed Hotel', department: 'Renamed Desk' }) };
  assert.equal(api.key(renamed), api.key(state)); assert.equal(api.get(renamed).hints, false);
});

test('malformed storage and nonboolean values fall back without disabling audit modes', () => {
  const { api, state, values } = fixture(), key = api.key(state);
  for (const raw of ['{bad', 'null', '[]', '"false"']) {
    values.set(key, raw); const prefs = api.get(state);
    assert.equal(prefs.graphs, true); assert.equal(prefs.manual || prefs.automatic, true);
  }
  values.set(key, JSON.stringify({ schema: 1, prefs: { graphs: 'false', compact: 1, manual: false, automatic: false, landing: 'unknown', unsafeBypassReview: true } }));
  const prefs = api.get(state);
  assert.equal(prefs.graphs, true); assert.equal(prefs.compact, false); assert.equal(prefs.manual || prefs.automatic, true);
  assert(['monthly', 'audit', 'edit'].includes(prefs.landing)); assert.equal('unsafeBypassReview' in prefs, false);
});

test('invalid patches and blocked device storage fail without pretending to save', () => {
  const { sb, api, state } = fixture();
  for (const patch of [{ graphs: 'false' }, { compact: 1 }, { landing: 'unknown' }, { unsafeBypassReview: true }, { manual: false, automatic: false }]) assert.throws(() => api.set(state, patch));
  assert.deepEqual(plain(api.get(state)), plain(api.DEFAULTS));
  sb.localStorage.setItem = () => { throw Error('Blocked storage'); };
  assert.throws(() => api.set(state, { graphs: false }), /saved|storage/i);
  assert.equal(api.get(state).graphs, true);
});

test('landing adapts to enabled tools and setting patches retain unrelated choices', () => {
  const { api, state } = fixture();
  api.set(state, { hints: false, landing: 'edit' });
  api.set(state, { find: false, monthly: false });
  assert.equal(api.get(state).landing, 'audit'); assert.equal(api.get(state).hints, false);
  assert.equal(api.get(state).automation, true); assert.equal(api.get(state).manual || api.get(state).automatic, true);
});

test('reset restores only personal preferences and leaves other hotels intact', () => {
  const { api, state, writes } = fixture(), other = { binding: binding({ propertyId: '22' }) };
  api.set(state, { automation: false, compact: true }); api.set(other, { graphs: false });
  api.reset(state);
  assert.deepEqual(plain(api.get(state)), plain(api.DEFAULTS)); assert.equal(api.get(other).graphs, false);
  assert(writes.length >= 2); assert(writes.every(([key]) => typeof key === 'string'));
});

test('breakfast code defaults to 2090, persists per hotel and uses stable identity across tool views',()=>{
 const {api,state,sb}=fixture();assert.equal(api.journal(state).breakfastCode,'2090');api.setJournal(state,{breakfastCode:' 2091 '});assert.equal(api.journal(state).breakfastCode,'2091');
 const same={targetKey:'a-different-view-key',binding:binding({property:'Renamed hotel',department:'Renamed department'})};assert.equal(api.journal(same).breakfastCode,'2091');
 for(const change of [{propertyId:'22'},{departmentId:'33'},{tenantId:'11'},{portalUrl:'https://other.fpg-ingauge.com/'}])assert.equal(api.journal({binding:binding(change)}).breakfastCode,'2090');
 sb.uid='owner-two';assert.equal(api.journal(state).breakfastCode,'2090');sb.uid='owner-one';sb.HOTEL_ID='other-space';assert.equal(api.journal(state).breakfastCode,'2090');sb.HOTEL_ID='private-example';assert.equal(api.journal(state).breakfastCode,'2091');
 api.reset(state);assert.equal(api.journal(state).breakfastCode,'2091','display preferences cannot silently change a financial mapping');api.setJournal(state,{breakfastCode:'2090'});assert.equal(api.journal(state).breakfastCode,'2090');
});
test('invalid, conflicting and unsaved journal code changes retain the last saved mapping',()=>{
 const {api,state,sb,writes,values}=fixture();api.setJournal(state,{breakfastCode:'3100'});const count=writes.length;
 for(const code of ['','0','100.50','2090,2091','1061','1062','1010','12345678901',2091,null,undefined,'<script>'])assert.throws(()=>api.setJournal(state,{breakfastCode:code}));
 assert.equal(writes.length,count);assert.equal(api.journal(state).breakfastCode,'3100');assert.throws(()=>api.setJournal({}, {breakfastCode:'2091'}));assert.equal(api.journal({}).breakfastCode,'2090');
 assert.equal(sb.fbWrites.length,1,'the saved choice also went to Firebase');
 sb.localStorage.setItem=()=>{throw Error('blocked storage')};assert.doesNotThrow(()=>api.setJournal(state,{breakfastCode:'2090'}),'blocked device storage no longer stops saving: Firebase keeps it');assert.equal(api.journal(state).breakfastCode,'2090');assert.equal(sb.fbWrites.length,2);assert.equal(JSON.parse(sb.fbWrites[1][1].json).breakfastCode,'2090');
 {const f=fixture();f.values.set(f.api.journalKey(f.state),JSON.stringify({schema:1,breakfastCode:'1010'}));assert.equal(f.api.journal(f.state).breakfastCode,'2090','invalid stored data is never applied');}
});


test('all package codes and product selections persist per hotel with strict validation',()=>{
 const {api,state}=fixture();const map={'4020':'ROOM','4021':'BB','7500':'exclude'};
 api.setJournal(state,{codeMapping:map,productIds:['42','43']});assert.deepEqual(plain(api.journal(state).codeMapping),map);assert.deepEqual(plain(api.journal(state).productIds),['42','43']);
 assert.equal(api.journal({binding:binding({propertyId:'adagio-other'})}).codeMapping,undefined);
 for(const bad of [{codeMapping:{}},{codeMapping:{4020:'payment'}},{codeMapping:{7500:'exclude'}},{productIds:[]},{productIds:['42','42']},{productIds:[42]}])assert.throws(()=>api.setJournal(state,bad));
 assert.deepEqual(plain(api.journal(state).codeMapping),map,'invalid input preserves the last saved mapping');
 api.setJournal(state,{breakfastCode:'4022'});assert.equal(api.journal(state).codeMapping['4020'],'ROOM');assert.equal(api.journal(state).codeMapping['4022'],'BB');
});

test('saved package exclusions are isolated by hotel and reject malformed replacements',()=>{
 const {api,state}=fixture(),adagio={...state,binding:binding({propertyId:'44',property:'Adagio'})};
 api.setJournal(adagio,{excludedPackageCodes:['BBSUM','BBWIN']});assert.deepEqual(plain(api.journal(adagio).excludedPackageCodes),['BBSUM','BBWIN']);
 assert.equal(api.journal(state).excludedPackageCodes,undefined);assert.equal(api.journal({...state,binding:binding({propertyId:'55',property:'Mercure'})}).excludedPackageCodes,undefined);
 assert.throws(()=>api.setJournal(adagio,{excludedPackageCodes:['bad value']}));assert.deepEqual(plain(api.journal(adagio).excludedPackageCodes),['BBSUM','BBWIN']);
 api.setJournal(adagio,{excludedPackageCodes:[]});assert.deepEqual(plain(api.journal(adagio).excludedPackageCodes),[]);
});

test('package choices saved in Firebase come back on a device with no local copy (home-screen app)',async()=>{
 const a=fixture();a.api.setJournal(a.state,{breakfastCode:'3100'});const saved=a.sb.fbWrites[0][1];
 const b=fixture();b.sb.fbRead=saved;assert.equal(b.api.journal(b.state).breakfastCode,'2090','first read is the default');await new Promise(r=>setTimeout(r,20));
 assert.equal(b.api.journal(b.state).breakfastCode,'3100','after Firebase answers the saved choice is used');
});

test('cloud save failure with blocked browser storage is reported and does not pretend to persist choices',async()=>{const f=fixture();f.sb.localStorage.setItem=()=>{throw Error('blocked')};f.sb._ref.child=()=>({once:async()=>({val:()=>null}),set:async()=>{throw Error('offline')}});f.api.setJournal(f.state,{breakfastCode:'3100'});const status=await f.api.saveJournalStatus(f.state);assert.equal(status.stored,'none');assert.match(status.error,/not saved/);assert.equal(f.api.journal(f.state).breakfastCode,'2090');});
test('shared package choices use the same hotel and binding key across staff accounts',()=>{const f=fixture();f.api.setJournal(f.state,{breakfastCode:'3100'});const path=f.sb.fbWrites[0][0];f.sb.uid='another-owner';f.api.setJournal(f.state,{breakfastCode:'3101'});assert.equal(f.sb.fbWrites[1][0],path);});


test('journal amount basis defaults to Net for legacy choices and saves Gross in shared schema 2',()=>{
 const {api,state,sb,values}=fixture();assert.equal(api.journal(state).journalAmountBasis,'NET');values.set(api.journalKey(state),JSON.stringify({schema:1,breakfastCode:'3100'}));assert.equal(api.journal(state).journalAmountBasis,'NET');
 api.setJournal(state,{journalAmountBasis:'GROSS'});const rec=JSON.parse(sb.fbWrites.at(-1)[1].json);assert.equal(rec.schema,2);assert.equal(rec.journalAmountBasis,'GROSS');assert.equal(rec.breakfastCode,'3100');
 for(const patch of [{breakfastCode:'3101'},{codeMapping:{2090:'BB',1061:'EC'}},{productIds:['42']},{excludedPackageCodes:['BBSUM']}]){api.setJournal(state,patch);assert.equal(api.journal(state).journalAmountBasis,'GROSS');assert.equal(JSON.parse(sb.fbWrites.at(-1)[1].json).journalAmountBasis,'GROSS');}
 api.reset(state);assert.equal(api.journal(state).journalAmountBasis,'GROSS','display reset cannot change a financial report amount basis');
 for(const change of [{propertyId:'22'},{tenantId:'11'},{departmentId:'33'},{portalUrl:'https://other.fpg-ingauge.com/'}])assert.equal(api.journal({binding:binding(change)}).journalAmountBasis,'NET');
});
test('invalid journal amount choices never replace the saved basis or write settings',()=>{
 const f=fixture();f.api.setJournal(f.state,{journalAmountBasis:'GROSS'});const n=f.writes.length,shared=f.sb.fbWrites.length;
 for(const journalAmountBasis of [null,undefined,'','gross','Gross Revenue','GROSS,NET',false,1,{},[]])assert.throws(()=>f.api.setJournal(f.state,{journalAmountBasis}));
 assert.equal(f.api.journal(f.state).journalAmountBasis,'GROSS');assert.equal(f.writes.length,n);assert.equal(f.sb.fbWrites.length,shared);
 f.api.setJournal(f.state,{journalAmountBasis:'NET'});assert.equal(f.api.journal(f.state).journalAmountBasis,'NET');
});
test('shared amount basis survives cross-device pull, account changes and a later package update',async()=>{
 const a=fixture();a.api.setJournal(a.state,{journalAmountBasis:'GROSS',excludedPackageCodes:['BBSUM']});const saved=a.sb.fbWrites.at(-1)[1];
 const b=fixture();b.sb.uid='another-owner';b.sb.fbRead=saved;assert.equal(b.api.journal(b.state).journalAmountBasis,'NET');await new Promise(r=>setTimeout(r,20));assert.equal(b.api.journal(b.state).journalAmountBasis,'GROSS');
 b.api.setJournal(b.state,{productIds:['42']});const rec=JSON.parse(b.sb.fbWrites.at(-1)[1].json);assert.equal(rec.journalAmountBasis,'GROSS');assert.deepEqual(rec.excludedPackageCodes,['BBSUM']);assert.deepEqual(rec.productIds,['42']);
});
