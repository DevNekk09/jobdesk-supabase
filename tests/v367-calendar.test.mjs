import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const js=ts.transpileModule(readFileSync(new URL('../app/lib/job-calendar.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {calendarDays,monthShift,groupCalendarEvents}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('calendar is Monday-first, 42 date cells, including leap and year boundaries',()=>{
 assert.equal(calendarDays('2026-12')[0],'2026-11-30');assert.equal(calendarDays('2026-12').at(-1),'2027-01-10');
 assert.equal(calendarDays('2024-02').length,42);assert.ok(calendarDays('2024-02').includes('2024-02-29'));
 assert.equal(monthShift('2026-12',1),'2027-01');assert.equal(monthShift('2027-01',-1),'2026-12');
 for(let y=2024;y<=2028;y++)for(let m=1;m<=12;m++){const days=calendarDays(y+'-'+String(m).padStart(2,'0'));assert.equal(new Set(days).size,42);assert.equal(new Date(days[0]+'T00:00:00Z').getUTCDay(),1)}
});
test('bounded calendar grouping preserves every deadline and sorts urgent first',()=>{
 const days=calendarDays('2026-12'),d='2026-12-09';
 const events=Array.from({length:100},(_,i)=>({date:d,kind:i%2?'delivery':'artwork',job:{id:i,name:'Job '+i},urgent:i===99}));
 events.push({date:'2027-02-01',kind:'delivery',job:{id:101,name:'Outside'},urgent:false});
 const groups=groupCalendarEvents(events,days);assert.equal(groups.size,42);assert.equal(groups.get(d).length,100);assert.equal(groups.get(d)[0].job.id,99);assert.equal(groups.has('2027-02-01'),false);
});
