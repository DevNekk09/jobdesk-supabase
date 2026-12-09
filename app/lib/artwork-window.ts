/** Derived artwork planning targets. Delivery dates remain authoritative. Mon–Fri only; no holiday/capacity assumption. */
const DAY=86400000;
const asDay=(s:string)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return NaN;
 const n=Date.parse(s+'T00:00:00Z');
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n/DAY:NaN;
};
const iso=(n:number)=>new Date(n*DAY).toISOString().slice(0,10);
const weekday=(n:number)=>((n+4)%7+7)%7;
const working=(n:number)=>weekday(n)!==0&&weekday(n)!==6;
/** Business days after order date through delivery date, inclusive of the latter if working. */
function workingDays(from:number,to:number){
 const span=to-from;
 if(span<=0)return 0;
 let total=Math.floor(span/7)*5;
 for(let i=1;i<=span%7;i++)if(working(from+i))total++;
 return total;
}
export function artworkPlan(ordered:string,delivery:string){
 const start=asDay(ordered),end=asDay(delivery);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return null;
 const window=workingDays(start,end);
 // 7–8 working days: 2; 9+: 3. 4: 1; 5–6: 2. 2–3: 1. 0–1: immediate.
 const budget=window>=9?3:window>=5?2:window>=2?1:0;
 let target=start,remaining=budget;
 while(remaining>0){target++;if(working(target))remaining--}
 target=Math.min(target,end);
 return {target:iso(target),window,artworkDays:budget,productionDays:workingDays(target,end),immediate:budget===0};
}
export type ArtworkBucket='overdue'|'today'|'tomorrow'|'upcoming';
export const artworkBucket=(target:string,now:string):ArtworkBucket=>target<now?'overdue':target===now?'today':asDay(target)-asDay(now)===1?'tomorrow':'upcoming';
export function artworkDeadlineLabel(target:string,now:string){
 const days=asDay(target)-asDay(now);
 return days<0?(-days)+' '+(days===-1?'day':'days')+' overdue':days===0?'Due today':days===1?'Due tomorrow':'In '+days+' days';
}
