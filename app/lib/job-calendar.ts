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
