import {useState} from 'react';
import Icon from './Icon';
import type {Data,Job} from '../lib/workspace-types';
import {due,time} from '../lib/dates';
import {notificationJobs} from '../lib/workspace-notifications';
import type {useNotificationReads} from '../hooks/workspace-insights';
type Filter='unread'|'deadlines'|'activity';
const PAGE=30;
export default function NotificationContent({data,filter,setFilter,reads,openJob}:{data:Data;filter:Filter;setFilter:(v:Filter)=>void;reads:ReturnType<typeof useNotificationReads>;openJob:(j:Job)=>void}){
 const [limit,setLimit]=useState(PAGE);
 const reminders=notificationJobs(data.jobs);
 const activities=data.activity||[];
 const key=(j:Job)=>reads.deadlineKey(j.id,j.version);
 const keys=[...reminders.map(key),...activities.map(reads.activityKey)];
 const unread=keys.filter(k=>!reads.isRead(k)).length;
 const shown=reminders.filter(j=>filter!=='unread'||!reads.isRead(key(j)));
 const events=activities.filter(a=>filter!=='unread'||!reads.isRead(reads.activityKey(a)));
 // Keep the original reminder eligibility and chronological ordering.
 const rows=shown.map(job=>({job,days:due(job)}));
 const groups=[
  {label:'Overdue',tone:'late',rows:rows.filter(r=>r.days<0)},
  {label:'Urgent',tone:'urgent',rows:rows.filter(r=>r.days>=0&&(r.days<2||r.job.priority==='Urgent'))},
  {label:'Upcoming',tone:'upcoming',rows:rows.filter(r=>r.days>=2&&r.job.priority!=='Urgent')}
 ];
 let remaining=limit;
 return <div className="notification-simple">
  <div className="v36-notification-tools"><div className="notification-summary"><span aria-live="polite">{unread} unread</span><button type="button" className="notification-read-all" disabled={!unread} onClick={()=>reads.mark(keys)}><Icon name="check"/>Mark all as read</button></div><div className="v30-view-switch" role="group" aria-label="Notification filter">{([{value:'deadlines',label:'Jobs'},{value:'unread',label:'Unread'},{value:'activity',label:'Activity'}] as const).map(v=><button type="button" key={v.value} aria-pressed={v.value===filter} onClick={()=>{setLimit(PAGE);setFilter(v.value)}}>{v.label}</button>)}</div></div>
  {filter!=='activity'&&<div className="notification-groups">{groups.map(group=>{
   const visible=group.rows.slice(0,remaining);remaining=Math.max(0,remaining-visible.length);
   if(!visible.length)return null;
   return <section key={group.tone} className={'notification-group '+group.tone}><h3>{group.label}<span>{group.rows.length}</span></h3><div className="v30-utility-list">{visible.map(({job:j,days:d})=>{
    const read=reads.isRead(key(j));const label=d<0?(-d)+' '+(d===-1?'day':'days')+' overdue':d===0?'Due today':d===1?'Due tomorrow':'Due in '+d+' days';
    return <button key={j.id} type="button" className="notification-job-row" onClick={()=>{reads.mark([key(j)]);openJob(j)}}><span className="notification-status-icon"><Icon name={group.tone==='late'?'clock':group.tone==='urgent'?'bolt':'calendar'}/></span><span className="notification-row-text"><b>{j.name}</b><small>{label}{j.priority==='Urgent'?' · Manual urgent':''}</small></span>{!read&&<i className="v36-unread-dot" aria-label="Unread"/>}<Icon name="chevron"/></button>
   })}</div></section>
  })}{!shown.length&&<div className="notification-empty"><Icon name="check"/><strong>All clear</strong><p>No matching reminders.</p></div>}{shown.length>limit&&<button type="button" className="notification-more" onClick={()=>setLimit(n=>n+PAGE)}>Show more ({shown.length-limit})</button>}</div>}
  {filter!=='deadlines'&&<section className="notification-group activity"><h3>Recent activity<span>{events.length}</span></h3><div className="v30-utility-list">{events.slice(0,limit).map(a=><button key={a.id} type="button" className="notification-activity-row" onClick={()=>reads.mark([reads.activityKey(a)])}><span className="notification-status-icon"><Icon name="check"/></span><span className="notification-row-text"><b>{a.job_name||a.action}</b><small>{a.job_name?a.action+' · ':''}{a.user_name} · {time(a.created_at)}</small></span>{!reads.isRead(reads.activityKey(a))&&<i className="v36-unread-dot" aria-label="Unread"/>}</button>)}</div>{!events.length&&<p className="muted notification-empty-activity">No matching activity.</p>}{events.length>limit&&<button type="button" className="notification-more" onClick={()=>setLimit(n=>n+PAGE)}>Show more activity ({events.length-limit})</button>}</section>}
 </div>
}
