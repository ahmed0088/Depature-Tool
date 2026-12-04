'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
test('the automatic monthly attach receives the full scan job (with its amount basis), not the bare active record',()=>{
 const src=fs.readFileSync(__dirname+'/../opera-scan.js','utf8');
 assert.match(src,/attachMonthlyScan\(auditImport\.automationId,job\)/);
 assert.doesNotMatch(src,/attachMonthlyScan\(auditImport\.automationId,active\)/);
 assert.match(src,/journalAmountBasis:auditImport\?\.journalAmountBasis\|\|scanAmountBasis\(c\)/);
 const ui=fs.readFileSync(__dirname+'/../ingauge-monthly-ui.js','utf8');
 assert.match(ui,/\(r\.settings\?\.journalAmountBasis\|\|'NET'\)!==\(scan\.journalAmountBasis\|\|'NET'\)/);
});
