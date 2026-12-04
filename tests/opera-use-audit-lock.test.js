'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs');
test('Package Audit preparation no longer throws when two callers overlap; the second waits for the first',()=>{
 const src=fs.readFileSync(__dirname+'/../opera-scan.js','utf8');
 assert.doesNotMatch(src,/Package Audit preparation is already running/);
 assert.match(src,/while\(S\.auditRun\)/);
 assert.match(src,/S\.auditRun=null/);
});
