import {useMemo,useState,useRef,useEffect,useCallback,useLayoutEffect,memo} from 'react';
import {createPortal} from 'react-dom';
import Icon from './Icon';
import PillToggle from './PillToggle';
import {calendarDays,monthShift,indexCalendarEvents,dayPreviewCapacity,dayPreviewCounts,type CalendarEvent} from '../lib/job-calendar';
import {artworkPlan} from '../lib/artwork-window';
import {date,monthLabel} from '../lib/dates';
import type {Job,Space} from '../lib/workspace-types';
type Mode='both'|'artwork'|'delivery';
type Props={jobs:Job[];spaces:Space[];today:string;isArtworkPending:(j:Job)=>boolean;statusLabel:(j:Job)=>string;onOpen:(j:Job)=>void};
const deskId=(j:Job)=>j.space_id??j.resolved_space_id??null;
const daysOfWeek=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const weekdayFormat=new Intl.DateTimeFormat('en-GB',{weekday:'long',timeZone:'UTC'});
const dayMonthFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',timeZone:'UTC'});
const calendarDayDate=(d:string)=>new Date(d+'T12:00:00Z');
const kindLabel=(kind:'artwork'|'delivery')=>kind==='artwork'?'Artwork':'Delivery';
const EMPTY_EVENTS:CalendarEvent<Job>[]=[];
type CellProps={day:string;label:string;events:CalendarEvent<Job>[];outside:boolean;selected:boolean;today:boolean;preview:boolean;capacity:number;onHover:(day:string,anchor:HTMLElement)=>void;onLeave:()=>void;onActivate:(day:string,anchor:HTMLElement,keyboard?:boolean)=>void;onEvent:(day:string,job:Job)=>void};
const CalendarCell=memo(function CalendarCell({day,label,events,outside,selected,today,preview,capacity,onHover,onLeave,onActivate,onEvent}:CellProps){
 const {visible,hidden,showMore}=dayPreviewCounts(events.length,capacity);
 return <div data-calendar-date={day} className={'calendar-day'+(outside?' outside':'')+(selected?' selected':'')+(today?' today':'')+(preview?' preview-active':'')} onPointerEnter={e=>{if(e.pointerType==='mouse')onHover(day,e.currentTarget)}} onPointerLeave={e=>{if(e.pointerType==='mouse')onLeave()}} onClick={e=>{if(!(e.target as HTMLElement).closest('button'))onActivate(day,e.currentTarget)}}>
  <button type="button" className="calendar-day-number" aria-label={label+' · '+events.length+' deadlines'} aria-pressed={selected} aria-current={today?'date':undefined} aria-expanded={preview} aria-controls={preview?'calendar-day-preview':undefined} onClick={e=>onActivate(day,e.currentTarget.parentElement!,e.detail===0)}><span>{Number(day.slice(-2))}</span>{events.length>0&&<small title={events.length+' deadlines — click to preview'}>{events.length}</small>}</button>
  <div className="calendar-day-dots" aria-hidden="true">{events.some(e=>e.kind==='artwork')&&<i className="calendar-dot artwork"/>}{events.some(e=>e.kind==='delivery')&&<i className="calendar-dot delivery"/>}</div>
  <div className="calendar-day-events">{events.slice(0,visible).map(e=><button key={e.job.id+'-'+e.kind} type="button" className={'calendar-event '+e.kind} title={kindLabel(e.kind)+': '+e.job.name} aria-label={kindLabel(e.kind)+' · '+e.job.name+' · '+label} onClick={()=>onEvent(day,e.job)}><i className={'calendar-dot '+e.kind}/>{e.urgent&&<Icon name="bolt"/>}<span>{e.job.name}</span></button>)}{showMore&&<button type="button" className="calendar-more" aria-label={'Show '+hidden+' more deadlines on '+label} onClick={e=>onActivate(day,e.currentTarget.closest<HTMLElement>('.calendar-day')!,e.detail===0)}>+{hidden} more</button>}</div>
 </div>;
});
export default function JobCalendar({jobs,spaces,today,isArtworkPending,statusLabel,onOpen}:Props){
 const [month,setMonth]=useState(()=>today.slice(0,7));
 const [selected,setSelected]=useState(today);
 const [mode,setMode]=useState<Mode>('both');
 const [desk,setDesk]=useState('all');
 const [includeClosed,setIncludeClosed]=useState(false);
 const [agendaLimit,setAgendaLimit]=useState(30);
 const [preview,setPreview]=useState<{day:string;anchor:HTMLElement;pinned:boolean;keyboard:boolean}|null>(null);
 const gridRef=useRef<HTMLDivElement>(null);
 const [capacity,setCapacity]=useState(2);
 useLayoutEffect(()=>{
  const grid=gridRef.current;if(!grid)return;
  let frame=0;
  const measure=()=>{const cell=grid.firstElementChild as HTMLElement|null;if(cell){const next=dayPreviewCapacity(cell.clientHeight);setCapacity(old=>old===next?old:next)}};
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)};
  measure();const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(schedule):null;
  observer?.observe(grid);window.addEventListener('resize',schedule);
  return()=>{cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',schedule)};
 },[]);
 const previewRef=useRef<HTMLDivElement>(null),leaveTimer=useRef<number|undefined>(undefined);
 const cancelLeave=useCallback(()=>{if(leaveTimer.current!==undefined){window.clearTimeout(leaveTimer.current);leaveTimer.current=undefined}},[]);
 const dismiss=useCallback((restore=false)=>{cancelLeave();if(restore)document.querySelector<HTMLButtonElement>('.calendar-day.preview-active .calendar-day-number')?.focus({preventScroll:true});setPreview(null)},[cancelLeave]);
 useEffect(()=>()=>cancelLeave(),[cancelLeave]);
 const leave=useCallback(()=>{cancelLeave();leaveTimer.current=window.setTimeout(()=>{leaveTimer.current=undefined;setPreview(old=>old?.pinned?old:null)},240)},[cancelLeave]);
 const hover=useCallback((day:string,anchor:HTMLElement)=>{cancelLeave();leaveTimer.current=window.setTimeout(()=>{leaveTimer.current=undefined;if(anchor.isConnected)setPreview(old=>old?.pinned?old:{day,anchor,pinned:false,keyboard:false})},120)},[cancelLeave]);
 useLayoutEffect(()=>{
  if(!preview)return;
  const position=()=>{
   const popup=previewRef.current;if(!popup)return;
   if(!preview.anchor.isConnected){dismiss();return}
   const rect=preview.anchor.getBoundingClientRect(),w=popup.offsetWidth,h=popup.offsetHeight,gap=7,pad=8;
   const right=rect.right+gap,left=rect.left-gap-w;
   const x=right+w<=window.innerWidth-pad?right:left>=pad?left:Math.max(pad,Math.min(rect.left,window.innerWidth-w-pad));
   const y=Math.max(pad,Math.min(rect.top,window.innerHeight-h-pad));
   popup.style.left=x+'px';popup.style.top=y+'px';
  };
  let frame=0;
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(position)};
  position();
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(schedule):null;
  if(previewRef.current)observer?.observe(previewRef.current);
  observer?.observe(preview.anchor);
  const scroll=(e:Event)=>{if(e.target instanceof Node&&previewRef.current?.contains(e.target))return;if(preview.pinned)schedule();else dismiss()};
  window.addEventListener('resize',schedule);window.addEventListener('scroll',scroll,true);
  return()=>{cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',schedule);window.removeEventListener('scroll',scroll,true)};
 },[preview,dismiss]);
 useEffect(()=>{
  if(!preview)return;
  const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!previewRef.current?.contains(e.target)&&!preview.anchor.contains(e.target))dismiss()};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();dismiss(preview.pinned)}};
  document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',key);
  if(preview.keyboard)previewRef.current?.querySelector<HTMLButtonElement>('.calendar-preview-close')?.focus({preventScroll:true});
  return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',key)};
 },[preview,dismiss]);
 const days=useMemo(()=>calendarDays(month),[month]);
 const names=useMemo(()=>new Map(spaces.map(s=>[s.id,s.name])),[spaces]);
 const labels=useMemo(()=>new Map(days.map(d=>[d,date(d)])),[days]);
 const eventIndex=useMemo(()=>{
  const events:CalendarEvent<Job>[]=[];
  for(const j of jobs){
   if(j.status==='Deleted'||j.status==='Cancelled')continue;
   const urgent=j.priority==='Urgent';
   events.push({date:j.due_date,kind:'delivery',job:j,urgent});
   if(isArtworkPending(j)){const plan=artworkPlan(j.date_in,j.due_date);if(plan)events.push({date:plan.target,kind:'artwork',job:j,urgent})}
  }
  return indexCalendarEvents(events);
 },[jobs,isArtworkPending]);
 const {groups,artworkCount,deliveryCount}=useMemo(()=>{
  const groups=new Map<string,CalendarEvent<Job>[]>();
  let artworkCount=0,deliveryCount=0;
  for(const day of days){
   const events=(eventIndex.get(day)||EMPTY_EVENTS).filter(e=>(mode==='both'||mode===e.kind)&&(includeClosed||e.job.status!=='Completed')&&(desk==='all'||String(deskId(e.job)??'unassigned')===desk));
   groups.set(day,events.length?events:EMPTY_EVENTS);
   if(day.startsWith(month))for(const e of events){if(e.kind==='artwork')artworkCount++;else deliveryCount++}
  }
  return {groups,artworkCount,deliveryCount};
 },[eventIndex,days,month,mode,desk,includeClosed]);
 const selectedEvents=groups.get(selected)||EMPTY_EVENTS;
 const pick=useCallback((day:string)=>{setSelected(day);setAgendaLimit(30);setMonth(old=>day.startsWith(old)?old:day.slice(0,7))},[]);
 const activateDay=useCallback((day:string,anchor:HTMLElement,keyboard=false)=>{pick(day);cancelLeave();setPreview(old=>old?.pinned&&old.day===day?null:{day,anchor,pinned:true,keyboard})},[pick,cancelLeave]);
 const openEvent=useCallback((day:string,job:Job)=>{dismiss();pick(day);onOpen(job)},[dismiss,pick,onOpen]);
 const changeMonth=(offset:number)=>{dismiss();const next=monthShift(month,offset);setMonth(next);setSelected(next===today.slice(0,7)?today:next+'-01');setAgendaLimit(30)};
 return <section className="panel job-calendar apple-calendar" aria-label="Job calendar">
  <div className="job-calendar-top"><div className="apple-calendar-title"><span className="apple-calendar-icon" aria-hidden="true"><Icon name="calendar"/></span><div><span className="eyebrow">TEAM SCHEDULE · MYT</span><h2>{monthLabel(month)}</h2><p>{artworkCount} artwork targets · {deliveryCount} delivery deadlines</p></div></div><div className="job-calendar-nav"><button type="button" className="btn small" aria-label="Previous month" onClick={()=>changeMonth(-1)}><span className="calendar-back"><Icon name="chevron"/></span></button><button type="button" className="btn small" onClick={()=>{dismiss();pick(today)}}>Today</button><button type="button" className="btn small" aria-label="Next month" onClick={()=>changeMonth(1)}><Icon name="chevron"/></button></div></div>
  <div className="job-calendar-tools"><div className="job-calendar-modes" role="group" aria-label="Calendar deadline type">{(['both','artwork','delivery'] as Mode[]).map(m=><button type="button" key={m} aria-pressed={mode===m} onClick={()=>{dismiss();setMode(m);setAgendaLimit(30)}}>{m==='both'?'All deadlines':m==='artwork'?'Artwork':'Delivery'}</button>)}</div><label className="calendar-desk"><span>Designer</span><select aria-label="Calendar designer" value={desk} onChange={e=>{dismiss();setDesk(e.target.value);setAgendaLimit(30)}}><option value="all">All designers</option><option value="unassigned">Unassigned</option>{spaces.map(s=><option key={s.id} value={String(s.id)}>{s.name}</option>)}</select></label><PillToggle className="calendar-closed" label="Show closed jobs" pressed={includeClosed} onChange={value=>{dismiss();setIncludeClosed(value);setAgendaLimit(30)}}/></div>
  <div className="job-calendar-legend"><span><i className="calendar-dot artwork"/>Artwork target</span><span><i className="calendar-dot delivery"/>Delivery due</span><span><Icon name="bolt"/>Urgent</span><span className="apple-calendar-hint">Pending artwork only · Closed delivery optional</span></div>
  <div className="job-calendar-body"><div className="job-calendar-month"><div className="job-calendar-weekdays" aria-hidden="true">{daysOfWeek.map(d=><span key={d}>{d}</span>)}</div>
  <div ref={gridRef} className="job-calendar-grid">{days.map(day=><CalendarCell key={day} day={day} label={labels.get(day)!} events={groups.get(day)||EMPTY_EVENTS} outside={!day.startsWith(month)} selected={selected===day} today={day===today} preview={preview?.day===day} capacity={capacity} onHover={hover} onLeave={leave} onActivate={activateDay} onEvent={openEvent}/>)}</div></div>
  <section className="calendar-agenda" aria-label="Selected day jobs"><div className="calendar-agenda-heading"><div className="apple-agenda-date"><span className="eyebrow">SELECTED DAY</span><div className="apple-agenda-day"><strong>{Number(selected.slice(-2))}</strong><div><h3>{weekdayFormat.format(calendarDayDate(selected))}</h3><small>{dayMonthFormat.format(calendarDayDate(selected))}</small></div></div></div><span className="apple-agenda-count">{selectedEvents.length} deadlines</span></div>{selectedEvents.length?<div className="calendar-agenda-list">{selectedEvents.slice(0,agendaLimit).map(e=><button key={e.job.id+'-'+e.kind} type="button" onClick={()=>{dismiss();onOpen(e.job)}}><span className={'calendar-agenda-kind '+e.kind}>{kindLabel(e.kind)}</span><span className="calendar-agenda-job"><strong>{e.job.name}</strong><small>{names.get(deskId(e.job)??-1)||'Unassigned'} · {statusLabel(e.job)}</small></span>{e.urgent&&<Icon name="bolt"/>}<Icon name="chevron"/></button>)}</div>:<div className="calendar-empty apple-calendar-empty"><Icon name="calendar"/><strong>No deadlines</strong><p>No matching deadlines for this date.</p></div>}{selectedEvents.length>agendaLimit&&<button type="button" className="btn small" onClick={()=>setAgendaLimit(n=>n+30)}>Show more ({selectedEvents.length-agendaLimit})</button>}</section></div>
 {preview&&createPortal(<div ref={previewRef} id="calendar-day-preview" className={'calendar-day-preview apple-calendar-preview'+(preview.pinned?' pinned':'')} role="region" aria-label={'Date preview '+date(preview.day)} onPointerEnter={cancelLeave} onPointerLeave={leave}>
  <header className="calendar-preview-head"><div><span>{preview.pinned?'DAY PREVIEW':'QUICK PREVIEW'}</span><h3>{weekdayFormat.format(calendarDayDate(preview.day))}, {dayMonthFormat.format(calendarDayDate(preview.day))}</h3><small>{(groups.get(preview.day)||[]).length} deadlines</small></div><button type="button" className="icon-btn calendar-preview-close" aria-label="Close date preview" onClick={()=>dismiss(preview.pinned)}><Icon name="close"/></button></header>
  <div className="calendar-preview-list">{(groups.get(preview.day)||[]).slice(0,8).map(e=><button key={e.job.id+'-'+e.kind} type="button" className={'calendar-preview-job '+e.kind} onClick={()=>{dismiss(true);pick(preview.day);onOpen(e.job)}}><i className={'calendar-dot '+e.kind}/><span><small>{kindLabel(e.kind)} · {statusLabel(e.job)}</small><strong>{e.job.name}</strong><small>{names.get(deskId(e.job)??-1)||'Unassigned'}</small></span>{e.urgent&&<Icon name="bolt"/>}<Icon name="chevron"/></button>)}{!(groups.get(preview.day)||[]).length&&<p className="calendar-preview-empty">No matching deadlines.</p>}</div>
  {(groups.get(preview.day)||[]).length>8&&<button type="button" className="calendar-preview-all" onClick={()=>{pick(preview.day);dismiss();requestAnimationFrame(()=>document.querySelector<HTMLElement>('.calendar-agenda')?.scrollIntoView({block:'nearest'}))}}>View all {(groups.get(preview.day)||[]).length} deadlines <Icon name="chevron"/></button>}
 </div>,document.body)}
 </section>;
}
