import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const source=readFileSync(new URL('../app/lib/artwork-window.ts',import.meta.url),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {artworkPlan,artworkBucket,artworkDeadlineLabel}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
test('standard window leaves production days without new inputs',()=>{
 assert.deepEqual(artworkPlan('2026-12-09','2026-12-16'),{target:'2026-12-11',window:5,artworkDays:2,productionDays:3,immediate:false});
 assert.equal(artworkPlan('2026-12-11','2026-12-15').target,'2026-12-14');
 assert.equal(artworkPlan('2026-12-09','2026-12-22').artworkDays,3);
});
test('same day, next day, weekend and invalid dates are safe',()=>{
 assert.equal(artworkPlan('2026-12-09','2026-12-09').target,'2026-12-09');
 assert.equal(artworkPlan('2026-12-09','2026-12-09').productionDays,0);
 assert.equal(artworkPlan('2026-12-11','2026-12-14').immediate,true);
 assert.equal(artworkPlan('2026-12-12','2026-12-15').target,'2026-12-14');
 assert.equal(artworkPlan('2026-12-09','2026-12-08'),null);
 assert.equal(artworkPlan('2026-02-30','2026-03-10'),null);
 assert.equal(artworkPlan('','2026-12-16'),null);
});
test('artwork target always stays inside order window and conserves business days',()=>{
 const start=new Date('2026-12-07T00:00:00Z');
 for(let offset=0;offset<7;offset++)for(let span=0;span<45;span++){
  const a=new Date(+start+offset*86400000).toISOString().slice(0,10),b=new Date(+start+(offset+span)*86400000).toISOString().slice(0,10);
  const p=artworkPlan(a,b);assert.ok(p.target>=a&&p.target<=b);assert.equal(p.artworkDays+p.productionDays,p.window);if(p.window>=2)assert.ok(p.productionDays>=1);
 }
});
test('radar partitions pending targets into exclusive date buckets',()=>{
 const now='2026-12-09';assert.equal(artworkBucket('2026-12-08',now),'overdue');assert.equal(artworkBucket(now,now),'today');assert.equal(artworkBucket('2026-12-10',now),'tomorrow');assert.equal(artworkBucket('2026-12-11',now),'upcoming');assert.equal(artworkDeadlineLabel('2026-12-08',now),'1 day overdue');
});
