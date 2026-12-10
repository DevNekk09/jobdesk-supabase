import {useMemo,useState} from 'react';
import Icon from './Icon';
import {calendarDays,monthShift,groupCalendarEvents,type CalendarEvent} from '../lib/job-calendar';
import {artworkPlan} from '../lib/artwork-window';
import {date,monthLabel} from '../lib/dates';
import type {Job,Space} from '../lib/workspace-types';
type Mode='both'|'artwork'|'delivery';
type Props={jobs:Job[];spaces:Space[];today:string;isArtworkPending:(j:Job)=>boolean;statusLabel:(j:Job)=>string;onOpen:(j:Job)=>void};
const deskId=(j:Job)=>j.space_id??j.resolved_space_id??null;
const daysOfWeek=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
export default function JobCalendar({jobs,spaces,today,isArtworkPending,statusLabel,onOpen}:Props){
 const [month,setMonth]=useState(()=>today.slice(0,7));
 const [selected,setSelected]=useState(today);
 const [mode,setMode]=useState<Mode>('both');
 const [desk,setDesk]=useState('all');
 const [includeClosed,setIncludeClosed]=useState(false);
 const [agendaLimit,setAgendaLimit]=useState(30);
 const days=useMemo(()=>calendarDays(month),[month]);
 const names=useMemo(()=>new Map(spaces.map(s=>[s.id,s.name])),[spaces]);
 const {groups,artworkCount,deliveryCount}=useMemo(()=>{
  const events:CalendarEvent<Job>[]=[];
  const rangeStart=days[0],rangeEnd=days[days.length-1];
  for(const j of jobs){
   if(j.status==='Deleted'||j.status==='Cancelled'||(!includeClosed&&j.status==='Completed')||(desk!=='all'&&String(deskId(j)??'unassigned')!==desk))continue;
   const urgent=j.priority==='Urgent';
   if(mode!=='artwork'&&j.due_date>=rangeStart&&j.due_date<=rangeEnd)events.push({date:j.due_date,kind:'delivery',job:j,urgent});
   if(mode!=='delivery'&&isArtworkPending(j)){const plan=artworkPlan(j.date_in,j.due_date);if(plan&&plan.target>=rangeStart&&plan.target<=rangeEnd)events.push({date:plan.target,kind:'artwork',job:j,urgent})}
  }
  let artworkCount=0,deliveryCount=0;
  for(const e of events)if(e.date.startsWith(month)){if(e.kind==='artwork')artworkCount++;else deliveryCount++}
  return {groups:groupCalendarEvents(events,days),artworkCount,deliveryCount};
 },[jobs,days,month,mode,desk,includeClosed,isArtworkPending]);
 const selectedEvents=groups.get(selected)||[];
 const pick=(day:string)=>{setSelected(day);setAgendaLimit(30);if(!day.startsWith(month))setMonth(day.slice(0,7))};
 const changeMonth=(offset:number)=>{const next=monthShift(month,offset);setMonth(next);setSelected(next===today.slice(0,7)?today:next+'-01');setAgendaLimit(30)};
 const kindLabel=(kind:'artwork'|'delivery')=>kind==='artwork'?'Artwork':'Delivery';
 return <section className="panel job-calendar" aria-label="Job calendar">
  <div className="job-calendar-top"><div><span className="eyebrow">TEAM SCHEDULE · MYT</span><h2>{monthLabel(month)}</h2><p>{artworkCount} artwork targets · {deliveryCount} delivery deadlines</p></div><div className="job-calendar-nav"><button type="button" className="btn small" aria-label="Previous month" onClick={()=>changeMonth(-1)}><span className="calendar-back"><Icon name="chevron"/></span></button><button type="button" className="btn small" onClick={()=>pick(today)}>Today</button><button type="button" className="btn small" aria-label="Next month" onClick={()=>changeMonth(1)}><Icon name="chevron"/></button></div></div>
  <div className="job-calendar-tools"><div className="job-calendar-modes" role="group" aria-label="Calendar deadline type">{(['both','artwork','delivery'] as Mode[]).map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>{setMode(m);setAgendaLimit(30)}}>{m==='both'?'All deadlines':m==='artwork'?'Artwork':'Delivery'}</button>)}</div><label className="calendar-desk"><span>Designer</span><select aria-label="Calendar designer" value={desk} onChange={e=>{setDesk(e.target.value);setAgendaLimit(30)}}><option value="all">All designers</option><option value="unassigned">Unassigned</option>{spaces.map(s=><option key={s.id} value={String(s.id)}>{s.name}</option>)}</select></label><label className="calendar-closed"><input type="checkbox" checked={includeClosed} onChange={e=>{setIncludeClosed(e.target.checked);setAgendaLimit(30)}}/> Show closed jobs</label></div>
  <div className="job-calendar-legend"><span><i className="calendar-dot artwork"/>Artwork target</span><span><i className="calendar-dot delivery"/>Delivery due</span><span><Icon name="bolt"/>Manual urgent</span><span>Pending artwork only · Closed delivery optional</span></div>
  <div className="job-calendar-body"><div className="job-calendar-month"><div className="job-calendar-weekdays" aria-hidden="true">{daysOfWeek.map(d=><span key={d}>{d}</span>)}</div>
  <div className="job-calendar-grid">{days.map(day=>{const events=groups.get(day)||[];const outside=!day.startsWith(month);return <div key={day} className={'calendar-day'+(outside?' outside':'')+(selected===day?' selected':'')+(day===today?' today':'')}><button type="button" className="calendar-day-number" aria-label={date(day)+' · '+events.length+' deadlines'} aria-pressed={selected===day} aria-current={day===today?'date':undefined} onClick={()=>pick(day)}><span>{Number(day.slice(-2))}</span>{events.length>0&&<small>{events.length}</small>}</button><div className="calendar-day-dots" aria-hidden="true">{events.some(e=>e.kind==='artwork')&&<i className="calendar-dot artwork"/>}{events.some(e=>e.kind==='delivery')&&<i className="calendar-dot delivery"/>}</div><div className="calendar-day-events">{events.slice(0,3).map(e=><button key={e.job.id+'-'+e.kind} type="button" className={'calendar-event '+e.kind} title={kindLabel(e.kind)+': '+e.job.name} aria-label={kindLabel(e.kind)+' · '+e.job.name+' · '+date(day)} onClick={()=>{pick(day);onOpen(e.job)}}>{e.urgent&&<Icon name="bolt"/>}<span>{e.job.name}</span></button>)}{events.length>3&&<button type="button" className="calendar-more" onClick={()=>pick(day)}>+{events.length-3} more</button>}</div></div>})}</div></div>
  <section className="calendar-agenda" aria-label="Selected day jobs"><div className="calendar-agenda-heading"><div><span className="eyebrow">SELECTED DAY</span><h3>{date(selected)}</h3></div><span>{selectedEvents.length} deadlines</span></div>{selectedEvents.length?<div className="calendar-agenda-list">{selectedEvents.slice(0,agendaLimit).map(e=><button key={e.job.id+'-'+e.kind} type="button" onClick={()=>onOpen(e.job)}><span className={'calendar-agenda-kind '+e.kind}>{kindLabel(e.kind)}</span><span className="calendar-agenda-job"><strong>{e.job.name}</strong><small>{names.get(deskId(e.job)??-1)||'Unassigned'} · {statusLabel(e.job)}</small></span>{e.urgent&&<Icon name="bolt"/>}<Icon name="chevron"/></button>)}</div>:<p className="calendar-empty">No matching deadlines for this date.</p>}{selectedEvents.length>agendaLimit&&<button type="button" className="btn small" onClick={()=>setAgendaLimit(n=>n+30)}>Show more ({selectedEvents.length-agendaLimit})</button>}</section></div>
 </section>;
}
