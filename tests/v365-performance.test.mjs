import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('MYT day cache avoids repeated Intl work and resets at midnight and clock rollback',async()=>{
 const js=ts.transpileModule(read('app/lib/dates.ts'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const realNow=Date.now,realFormat=Intl.DateTimeFormat.prototype.formatToParts;
 let clock=Date.parse('2026-12-09T15:59:59Z'),calls=0;
 Date.now=()=>clock;
 Intl.DateTimeFormat.prototype.formatToParts=function(...args){calls++;return realFormat.apply(this,args)};
 try{
 const {today,due}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 for(let i=0;i<10000;i++)assert.equal(due({due_date:'2026-12-10'}),1);
 assert.equal(calls,1);assert.equal(today(),'2026-12-09');
 clock+=1000;assert.equal(today(),'2026-12-10');assert.equal(due({due_date:'2026-12-10'}),0);assert.equal(calls,2);
 clock-=2000;assert.equal(today(),'2026-12-09');assert.equal(calls,3);
 }finally{Date.now=realNow;Intl.DateTimeFormat.prototype.formatToParts=realFormat}
});
test('workspace memoization and single-pass per-desk counts preserve filtering and server refresh',()=>{
 const p=read('app/page.tsx');
 assert.match(p,/const workspace=useMemo/);
 assert.match(p,/const filtered=useMemo/);
 assert.match(p,/for\(const j of monthJobs\)/);
 assert.match(p,/deskStats\.get\(desk.id\)/);
 assert.doesNotMatch(p,/monthJobs\.filter\(j=>jobSpace\(j\)===desk.id/);
 assert.match(p,/\[data,month,space,filter,todayLocal\]/);
 assert.match(p,/jobdeskRequest<Data & \{error\?:string\}>\('\/api\/bootstrap\?month='/);
});
