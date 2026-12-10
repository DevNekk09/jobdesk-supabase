import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import ts from 'typescript';
const js=ts.transpileModule(readFileSync(new URL('../app/lib/bootstrap-pool.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {BootstrapPool,refreshInterval}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const snapshot=(n)=>({jobs:[{id:n}],users:[],spaces:[]});
test('simultaneous bootstrap callers share one request; explicit refresh bypasses completed snapshot',async()=>{
 let now=1000,calls=0;const pool=new BootstrapPool(15000,4,()=>now);
 const fetch=async()=>snapshot(++calls);
 const [a,b]=await Promise.all([pool.read('all:designer',fetch),pool.read('all:designer',fetch,true)]);
 assert.equal(calls,1);assert.equal(a,b);
 now+=1000;assert.equal(await pool.read('all:designer',fetch,true),a);assert.equal(calls,1);
 assert.equal((await pool.read('all:designer',fetch)).jobs[0].id,2);
 now+=15001;assert.equal((await pool.read('all:designer',fetch,true)).jobs[0].id,3);
 now-=20000;assert.equal((await pool.read('all:designer',fetch,true)).jobs[0].id,4);
});
test('write invalidation prevents stale in-flight results populating cache or joining new requests',async()=>{
 const pool=new BootstrapPool();let release;
 const old=pool.read('all',()=>new Promise(resolve=>{release=resolve}));await Promise.resolve();
 pool.invalidate();const fresh=await pool.read('all',async()=>snapshot(2));release(snapshot(1));await old;
 assert.equal((await pool.read('all',async()=>snapshot(3),true)).jobs[0].id,2);assert.equal(fresh.jobs[0].id,2);
 pool.invalidate();assert.equal((await pool.read('all',async()=>snapshot(4),true)).jobs[0].id,4);
});
test('identity scopes, errors and bounded memory preserve safe bootstrap reuse',async()=>{
 const pool=new BootstrapPool(15000,2);let calls=0;const get=async()=>snapshot(++calls);
 await pool.read('a',get);await pool.read('b',get);await pool.read('c',get);
 assert.equal((await pool.read('a',get,true)).jobs[0].id,4);
 await assert.rejects(pool.read('error',async()=>{throw Error('failed')}));assert.equal((await pool.read('error',get,true)).jobs[0].id,5);
 await pool.read('invalid',async()=>({error:'invalid'}));assert.equal((await pool.read('invalid',get,true)).jobs[0].id,6);
});
test('active interval, idle interval and error backoff are bounded',()=>{
 assert.equal(refreshInterval(0,false),60000);assert.equal(refreshInterval(179999,false),60000);assert.equal(refreshInterval(180000,false),180000);assert.equal(refreshInterval(0,true),120000);
});
