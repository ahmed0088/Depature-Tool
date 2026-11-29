'use strict';
// Oracle-style labelled combobox wrappers. Synthetic profiles and values only.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright-core');
(async()=>{const browser=await chromium.launch({headless:true,executablePath:['/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>fs.existsSync(p)),args:['--no-sandbox']});try{
 for(const control of ['<div id="gender" role="combobox"><input id="nativeGender"></div>','<div id="gender" role="combobox"><select id="nativeGender"><option value=""></option><option value="M">M</option></select></div>']){
  const p=await browser.newPage();await p.setContent('<h2>Mr. Synthetic Guest</h2><h3>Personal Details</h3><div><label for="gender">Gender</label>'+control+'</div><button id="save">Save</button>');await p.addScriptTag({content:fs.readFileSync('tools/hotelops-opera-fixer.console.js','utf8')});
  const result=await p.evaluate(async()=>{const t=__hoFixer._test;t.setDry(false);const item={room:'0101',name:'Synthetic Guest',fields:[{field:'gender',value:'M'}]};return t.fill(item);});assert.equal(result.done,1,JSON.stringify(result));assert.deepEqual(result.bad,[]);assert.equal(await p.inputValue('#nativeGender'),'M');await p.close();
 }
 {const p=await browser.newPage();await p.setContent('<h2>Mr. Synthetic Guest</h2><h3>Personal Details</h3><div><label for="gender">Gender</label><div id="gender" role="combobox"><input readonly value="F"></div></div>');await p.addScriptTag({content:fs.readFileSync('tools/hotelops-opera-fixer.console.js','utf8')});const result=await p.evaluate(async()=>{const t=__hoFixer._test;t.setDry(false);return t.fill({room:'0101',name:'Synthetic Guest',fields:[{field:'gender',value:'M'}]});});assert.equal(result.done,0);assert.deepEqual(result.bad,[]);assert.equal(await p.inputValue('input'),'F');await p.close();}
 console.log('Immigration native controls passed: wrapper resolves to its one visible native field, filled readonly values remain untouched.');
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1);});
