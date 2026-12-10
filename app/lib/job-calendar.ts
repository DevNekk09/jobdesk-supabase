/** UTC calendar arithmetic on MYT date-only strings; no local timezone drift. */
const DAY=86400000;
export function monthShift(month:string,offset:number){
 const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+offset);return d.toISOString().slice(0,7);
}
export function calendarDays(month:string){
 const first=new Date(month+'-01T00:00:00Z');
 const offset=(first.getUTCDay()+6)%7; // Monday first
 return Array.from({length:42},(_,i)=>new Date(+first+(i-offset)*DAY).toISOString().slice(0,10));
}
export type CalendarEvent<T>={date:string;kind:'artwork'|'delivery';job:T;urgent:boolean};
export function groupCalendarEvents<T extends {id:number;name:string}>(events:CalendarEvent<T>[],days:string[]){
 const groups=new Map<string,CalendarEvent<T>[]>(days.map(d=>[d,[]]));
 for(const event of events)groups.get(event.date)?.push(event);
 for(const entries of groups.values())entries.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||Number(a.kind==='delivery')-Number(b.kind==='delivery')||a.job.name.localeCompare(b.job.name)||a.job.id-b.job.id);
 return groups;
}

/** Build once per data snapshot; month navigation reads only 42 date buckets. */
export function indexCalendarEvents<T extends {id:number;name:string}>(events:CalendarEvent<T>[]){
 const index=new Map<string,CalendarEvent<T>[]>();
 for(const e of events){const bucket=index.get(e.date);if(bucket)bucket.push(e);else index.set(e.date,[e])}
 for(const entries of index.values())entries.sort((a,b)=>Number(b.urgent)-Number(a.urgent)||Number(a.kind==='delivery')-Number(b.kind==='delivery')||a.job.name.localeCompare(b.job.name)||a.job.id-b.job.id);
 return index;
}
/** Keep a readable date header, fixed-height chips, and reserve space for overflow. */
export function dayPreviewCapacity(cellHeight:number){
 if(!Number.isFinite(cellHeight))return 1;
 return Math.max(0,Math.min(3,Math.floor((cellHeight-28)/21)));
}
export function dayPreviewCounts(total:number,capacity:number){
 const cap=Math.max(0,Math.min(3,Math.floor(capacity)));
 const visible=total<=cap?total:Math.max(0,cap-1);
 return {visible,hidden:Math.max(0,total-visible),showMore:total>visible&&cap>0};
}
