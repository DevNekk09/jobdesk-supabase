import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
test('auto-close is atomic and opt-in for compact clients, with legacy compatibility',()=>{
 const api=read('api.ts');assert.equal(api,read('supabase/functions/jobdesk-api/api.ts'));
 const branches=api.slice(api.indexOf("}else if(action==='select-progress'"),api.indexOf("}else if(action==='space'"));
 const run=new Function('action','b','j','role','fail','stage','compactStage','compactWorkflow','workflow','u','method','update','message','if(false){'+branches+'}return {update,message}');
 const compact=['Confirmed','Preparing Master Files','Set Files - Ready to Print'],legacy=['Confirmed','Preparing Master Files','Master Files Ready','Prepare Set Files','Set Files - Ready to Print'];
 const execute=(action,b,j={status:compact[1],confirmed_at:'yes'},roleName='Designer')=>run(action,b,j,(u,a)=>{if(!a.includes(u.role))throw Error('role')},m=>{throw Error(m)},j=>j.status,s=>['Master Files Ready','Prepare Set Files'].includes(s)?compact[1]:s,compact,legacy,{role:roleName},'POST',{},'');
 for(const action of ['progress','select-progress']){
  assert.equal(execute(action,{status:compact[2],compact:true,autoClose:true}).update.status,'Completed');
  assert.equal(execute(action,{status:compact[2],compact:true}).update.status,compact[2]);
  assert.throws(()=>execute(action,{status:compact[2],compact:true,autoClose:true},{status:compact[1],confirmed_at:'yes',production_status:'Printing'}));
  assert.throws(()=>execute(action,{status:compact[2],compact:true,autoClose:true},{status:'Completed',confirmed_at:'yes'}));
  assert.throws(()=>execute(action,{status:compact[2],compact:true,autoClose:true},{status:compact[1],confirmed_at:'yes'},'Print'));
 }
 assert.equal(execute('progress',{status:compact[1],compact:true,autoClose:true},{status:compact[0],confirmed_at:'yes'}).update.status,compact[1]);
 assert.ok(api.includes('WHERE id=? AND version=?'));
});
test('scroll boundary is limited to job panel results and settings is unchanged',()=>{
 const page=read('app/page.tsx'),css=read('app/styles/workspace-v36.css');
 assert.ok(page.includes('className="job-results-scroll" role="region"'));
 assert.ok(css.includes('.job-panel .job-results-scroll{'));
 assert.ok(!page.includes('Close jobsheet'));
});
