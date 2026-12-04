const test=require('node:test'),assert=require('node:assert');
global.window=global;
const C=require('../ingauge-audit-core.js');
const core=C.lineDecision?C:(global.InGaugeAuditCore||C);
test('one posting can be ignored without touching its code group',()=>{
  const a={TRX_NO:'589772699',TRX_CODE:'1009',REMARK:'LATE CANCELLATON CHARGES'},b={TRX_NO:'1',TRX_CODE:'1009',REMARK:'x'};
  const rules={'trx:589772699':'ignore'};
  assert.equal(core.lineDecision(a,'',{},rules,{}).ignore,true);
  assert.equal(core.lineDecision(b,'',{},rules,{}).ignore,false);
  assert.equal(core.lineDecision(a,'',{},{},{}).ignore,false);
});
