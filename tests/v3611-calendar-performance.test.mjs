import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const js=ts.transpileModule(readFileSync(new URL('../app/lib/job-calendar.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {indexCalendarEvents,dayPreviewCapacity,dayPreviewCounts}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('calendar event index preserves 10000 records and date ordering',()=>{
 const events=Array.from({length:10000},(_,i)=>({date:'2026-12-'+String(1+i%31).padStart(2,'0'),kind:i%2?'delivery':'artwork',job:{id:i,name:'Job '+i},urgent:i===0}));
 const index=indexCalendarEvents(events);assert.equal(index.size,31);assert.equal([...index.values()].flat().length,10000);assert.equal(index.get('2026-12-01')[0].job.id,0);
});
test('day preview keeps fixed bounded capacity and never loses hidden counts',()=>{
 assert.deepEqual([dayPreviewCapacity(40),dayPreviewCapacity(49),dayPreviewCapacity(70),dayPreviewCapacity(91)],[0,1,2,3]);
 for(let count=0;count<100;count++)for(let cap=0;cap<=3;cap++){const p=dayPreviewCounts(count,cap);assert.equal(p.visible+p.hidden,count);assert.ok(p.visible+Number(p.showMore)<=cap)}
 assert.deepEqual(dayPreviewCounts(8,3),{visible:2,hidden:6,showMore:true});
});
