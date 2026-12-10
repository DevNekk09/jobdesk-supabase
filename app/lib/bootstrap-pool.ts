/** In-tab bootstrap sharing. No persistence, no cross-identity sharing, no reuse after writes. */
export class BootstrapPool {
 private generation=0;
 private pending=new Map<string,Promise<unknown>>();
 private snapshots=new Map<string,{value:unknown;at:number}>();
 constructor(private readonly ttl=15000,private readonly limit=4,private readonly clock=()=>Date.now()){}
 invalidate(){this.generation++;this.pending.clear();this.snapshots.clear()}
 read<T>(key:string,fetcher:()=>Promise<T>,reuse=false):Promise<T>{
  const running=this.pending.get(key);if(running)return running as Promise<T>;
  const saved=this.snapshots.get(key),age=saved?this.clock()-saved.at:Infinity;
  if(reuse&&saved&&age>=0&&age<=this.ttl)return Promise.resolve(saved.value as T);
  const generation=this.generation;
  const task=Promise.resolve().then(fetcher).then(value=>{
   // Only validated bootstrap-shaped responses may be reused; failures never cached.
   const b=value as {jobs?:unknown;users?:unknown;spaces?:unknown};
   if(generation===this.generation&&b&&Array.isArray(b.jobs)&&Array.isArray(b.users)&&Array.isArray(b.spaces)){
    this.snapshots.delete(key);this.snapshots.set(key,{value,at:this.clock()});
    while(this.snapshots.size>this.limit)this.snapshots.delete(this.snapshots.keys().next().value!);
   }
   return value;
  }).catch(error=>{if(generation===this.generation)this.snapshots.delete(key);throw error}).finally(()=>{if(this.pending.get(key)===task)this.pending.delete(key)});
  this.pending.set(key,task);return task;
 }
}
export function refreshInterval(idleMs:number,failed:boolean){return failed?120000:idleMs>=180000?180000:60000}
