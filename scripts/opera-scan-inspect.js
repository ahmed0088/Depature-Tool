'use strict';
// Read saved state only. Never writes a job, code, guest, report or financial record.
async function inspectSaved(FB,tag,hotel){
 if(!/^osc[a-z0-9]{8,60}$/.test(tag)||!/^[\w-]{1,80}$/.test(hotel))throw Error('Invalid private scan reference.');
 const base='operaScanRuns/'+tag+'/result',fields=['tag','hotel','state','stage','finishedAt','businessDate','requestedReports'],values=await Promise.all(fields.map(k=>FB.get(base+'/'+k))),meta=Object.fromEntries(fields.map((k,i)=>[k,values[i]]));
 const [property,activeTag,history]=await Promise.all([FB.get(base+'/target/property'),FB.get('operaScanActive/tag'),FB.get('operaScanHistory/'+tag)]),reports=[];
 for(let i=0;i<6;i++){const p=base+'/reports/'+i,kind=await FB.get(p+'/kind');if(!kind)continue;const keys=['state','bytes','period','amountBasis'],v=await Promise.all(keys.map(k=>FB.get(p+'/'+k)));reports.push({kind,...Object.fromEntries(keys.map((k,n)=>[k,v[n]]))});}
 return {tagMatches:meta.tag===tag,hotelMatches:meta.hotel===hotel,activeMatches:activeTag===tag,state:meta.state||'missing',stage:meta.stage||'',finishedAt:meta.finishedAt||null,businessDate:meta.businessDate||'',property:property||'',historyState:history?.state||'missing',historyCounts:history?{lists:history.lists||0,reports:history.reports||0}:null,reports};
}
module.exports={inspectSaved};
