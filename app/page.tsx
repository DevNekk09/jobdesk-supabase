'use client';
import PillToggle from './components/PillToggle';
import {useState,useEffect,useRef,useCallback,useDeferredValue,useMemo} from 'react';
import Icon from './components/Icon';
import JobCalendar from './components/JobCalendar';
import {BoardColumns} from './components/BoardColumns';
import NotificationContent from './components/NotificationContent';
import {notificationJobs} from './lib/workspace-notifications';
import {useFocusJobs,useNotificationReads} from './hooks/workspace-insights';
import {validUndoResult, newerRecord} from './lib/workspace-stability';
import QuickDock from './components/QuickDock';
import Modal from './components/JobdeskModal';
import QuickDeadlineFilters from './components/QuickDeadlineFilters';
import {matchesJobSearch} from './lib/jobdesk-search';
import {isJobConflict,saveErrorMessage} from './lib/jobdesk-sync';
import JobSaveFeedback, {type SaveFeedbackState} from './components/JobSaveFeedback';
import {today,day,due,add,date,time,monthLabel} from './lib/dates';
import {artworkPlan,artworkBucket,artworkDeadlineLabel,type ArtworkBucket} from './lib/artwork-window';
import {jobdeskRequest,publicBase,pagesOnly} from './services/jobdesk-api';
import {refreshInterval} from './lib/bootstrap-pool';
import type {Space,Job,User,Activity,Data} from './lib/workspace-types';
type Tab='overview'|'jobs'|'settings'|'calendar';
type Filter='active'|'waiting'|'confirmed'|'completed'|'archived'|'deleted';
type Deadline='all'|'urgent'|'today'|'tomorrow'|'soon'|'overdue';
type JobView='ticket'|'list'|'board';
type ArtworkWindow='all'|'pending'|ArtworkBucket;
const artworkChoices=[{key:'overdue',label:'Overdue'},{key:'today',label:'Today'},{key:'tomorrow',label:'Tomorrow'},{key:'upcoming',label:'Upcoming'}] as const;
type UndoToken={id:number;version:number;name:string;actor:number;action:'undo-progress'|'undo-production'};
const active=(j:Job)=>!['Completed','Cancelled','Deleted'].includes(j.status);
const initials=(n:string)=>n.split(/\s+/).map(s=>s[0]).slice(0,2).join('').toUpperCase();
const recentDeskStorageKey='jobdesk-last-selected-designer-v1';
const workflow=['Confirmed','Preparing Master Files','Set Files - Ready to Print'];
const stageLabel=(value:string)=>({'Confirmed':'Confirmation','Preparing Master Files':'Master & Set','Set Files - Ready to Print':'Complete'} as Record<string,string>)[value]||value;
const jobSpace=(j:Job)=>j.space_id??j.resolved_space_id??null;
const stage=(j:Job)=>({'Ready for Print File':'Confirmed','Preparing Print File':'Preparing Master Files','Master Files Ready':'Preparing Master Files','Prepare Set Files':'Preparing Master Files','Ready to Print':'Set Files - Ready to Print','Printing':'Set Files - Ready to Print'}[j.status]||j.status);
const status=(j:Job)=>j.status==='Completed'?'Completed':j.status==='Deleted'?'In Trash':j.status==='Cancelled'?'Archived':j.status==='On Hold'?'On hold':j.confirmed_at?stageLabel(stage(j)):'Awaiting confirmation';
const nextStage=(j:Job)=>workflow[workflow.indexOf(stage(j))+1];
const artworkPending=(j:Job)=>active(j)&&!j.production_status&&!(j.confirmed_at&&stage(j)===workflow.at(-1));
const isUrgent=(j:Job)=>active(j)&&(j.priority==='Urgent'||(due(j)>=0&&due(j)<2));
const deadlineText=(j:Job)=>!active(j)?status(j):due(j)<0?`${-due(j)} ${due(j)===-1?'day':'days'} overdue`:due(j)===0?'Due today':due(j)===1?'Due tomorrow':`In ${due(j)} days`;
// Calendar order first, manual urgency breaks ties only. No stored priorities change.
const sort=(a:Job,b:Job)=>a.due_date.localeCompare(b.due_date)||Number(b.priority==='Urgent')-Number(a.priority==='Urgent')||a.id-b.id;


const scheduleMonths=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function scheduleRange(job:Job){
 const [od,om,oy]=date(job.date_in).split('/');
 const [dd,dm,dy]=date(job.due_date).split('/');
 return `${Number(od)} ${scheduleMonths[Number(om)-1]}${oy!==dy?' '+oy:''} – ${Number(dd)} ${scheduleMonths[Number(dm)-1]} ${dy}`;
}
type ScheduleMode='designer'|'production'|'trash';
function deadlineReminder(job:Job,mode:ScheduleMode){
 const days=due(job);
 const live=mode==='production'?!['Deleted','Cancelled'].includes(job.status)&&job.production_status!=='Ready to Collect':mode==='designer'&&active(job);
 const tone=!live?'inactive':days<0?'late':days===0?'today':days===1?'tomorrow':days===2?'two-days':days===3?'three-days':'normal';
 const detail=!live?'':days<0?`${-days} ${days===-1?'day':'days'} overdue`:days===0?'Due today':days===1?'Due tomorrow':`Due in ${days} days`;
 return {live,tone,detail};
}
function JobDeadlineReminder({job,mode='designer'}:{job:Job;mode?:ScheduleMode}){
 const {live,tone,detail}=deadlineReminder(job,mode);
 if(!live)return null;
 return <span className={'ticket-reminder reminder-'+tone}><Icon name="bell"/><span className="schedule-detail">{detail}</span></span>;
}
function JobSchedule({job,mode='designer'}:{job:Job;mode?:ScheduleMode}){
 const [dd,dm]=date(job.due_date).split('/');
 const dueMonth=scheduleMonths[Number(dm)-1];
 const {live,tone}=deadlineReminder(job,mode);
 const fullDates=`Date ordered: ${date(job.date_in)}; Due date: ${date(job.due_date)}`;
 return <div className={'job-schedule schedule-'+tone} title={fullDates}>
  <span className="schedule-calendar" aria-label={'Due date '+date(job.due_date)}><span className="schedule-month">{dueMonth}</span><strong>{Number(dd)}</strong></span>
  {!live&&<span className="schedule-detail">{mode==='trash'?'Original due date':mode==='production'?'Ready to collect':status(job)}</span>}
 </div>;
}

function ArtworkTarget({ordered,delivery,preview=false}:{ordered:string;delivery:string;preview?:boolean}){
 const plan=artworkPlan(ordered,delivery);if(!plan)return null;
 return <div className={'artwork-target'+(plan.immediate?' artwork-immediate':'')}><Icon name="calendar"/><div><small>{preview?'Recommended artwork submission':'Artwork submission target'}</small><strong>{date(plan.target)}{plan.immediate?' · Immediate':''}</strong><span>{plan.immediate?'Short order window — confirm production capacity.':plan.productionDays+' estimated production working '+(plan.productionDays===1?'day':'days')+' remaining after target'}</span><span className="artwork-method">Mon–Fri estimate · Excludes public holiday adjustments</span></div></div>;
}
function JobWorkspaceSummary({job}:{job:Job}){
 const mode:ScheduleMode=job.status==='Deleted'?'trash':'designer';
 const {live,tone,detail}=deadlineReminder(job,mode);
 const reached=job.status==='Completed'?workflow.length:job.confirmed_at?Math.max(0,workflow.indexOf(stage(job))+1):0;
 const fullDate=date(job.due_date),[dd,mm]=fullDate.split('/');
 return <div className="job-dates apple-job-summary">
  <div className={'apple-summary-card apple-deadline-card schedule-'+tone}>
   <Icon name="calendar"/>
   <span className="apple-summary-label">Delivery due</span>
   <strong className="apple-summary-value">{Number(dd)} {scheduleMonths[Number(mm)-1]}</strong>
   <span className="apple-full-date">{fullDate}</span>
   {live?<span className="apple-summary-reminder"><Icon name="bell"/>{detail}</span>:<span className="apple-summary-reminder">{mode==='production'?'Ready to collect':status(job)}</span>}
   <span className="apple-order-date">Ordered {date(job.date_in)}</span>
  </div>
  <div className="apple-summary-card apple-progress-card">
   <svg viewBox="0 0 48 48" className="apple-progress-ring" aria-hidden="true"><circle className="apple-ring-track" cx="24" cy="24" r="19"/><circle className="apple-ring-value" cx="24" cy="24" r="19" strokeDasharray={String(2*Math.PI*19*reached/workflow.length)+' '+String(2*Math.PI*19)} transform="rotate(-90 24 24)"/>{reached===workflow.length&&<path d="m16 24 5 5 11-12" className="apple-ring-check"/>}</svg>
   <span className="apple-summary-label">File preparation</span>
   <strong className="apple-summary-value apple-progress-value"><span>{reached}</span><small> / {workflow.length}</small></strong>
   <span className="apple-full-date">Stages reached</span>
   <div className="apple-stage-segments" aria-hidden="true">{workflow.map((w,i)=><i key={w} className={i<reached?'reached':''}/>)}</div>
   <span className="apple-stage-caption">{status(job)}</span>
  </div>
 </div>;
}

function downloadFile(name:string,text:string,type='text/csv'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export default function Home(){
 const [motion,setMotion]=useState(true);
 const [jobView,setJobView]=useState<JobView>(()=>{try{const v=localStorage.getItem('jobdesk-view-v3');return v==='list'||v==='board'?v:'ticket'}catch{return 'ticket'}});
 const [utility,setUtility]=useState<'search'|'notifications'|null>(null),[globalQuery,setGlobalQuery]=useState('');
 const [globalData,setGlobalData]=useState<Data|null>(null),[globalLoading,setGlobalLoading]=useState(false),[globalError,setGlobalError]=useState('');
 const [undoToken,setUndoToken]=useState<UndoToken|null>(null);
 const [notificationFilter,setNotificationFilter]=useState<'unread'|'deadlines'|'activity'>('deadlines');
 const [searchLimit,setSearchLimit]=useState(30);
 useEffect(()=>{try{localStorage.setItem('jobdesk-view-v3',jobView)}catch{}},[jobView]);
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!document.querySelector('[role="dialog"]')){e.preventDefault();setGlobalQuery('');setUtility('search')}};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[]);
 useEffect(()=>{if(!utility)return;let cancelled=false;setGlobalData(null);setGlobalLoading(true);setGlobalError('');jobdeskRequest<Data>('/api/bootstrap?month=all','GET',undefined,'',true).then(value=>{if(!cancelled){if(!Array.isArray(value.jobs)||!Array.isArray(value.spaces))throw Error('Search data unavailable.');setGlobalData(value)}}).catch(e=>{if(!cancelled)setGlobalError((e as Error).message)}).finally(()=>{if(!cancelled)setGlobalLoading(false)});return()=>{cancelled=true}},[utility]);
 const [online,setOnline]=useState(true);
 const mutationInFlight=useRef(false);
 useEffect(()=>{
  const update=()=>setOnline(navigator.onLine);
  update();
  window.addEventListener('online',update);
  window.addEventListener('offline',update);
  return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)};
 },[]);
 const [month,setMonth]=useState('all');
 const [loadedMonth,setLoadedMonth]=useState('');
 const [revealJob,setRevealJob]=useState<{id:number;month:string;space:number|'all'}|null>(null);
 useEffect(()=>{if(!revealJob)return;const timer=window.setTimeout(()=>{const row=document.querySelector<HTMLElement>('[data-job-id="'+revealJob.id+'"]');row?.scrollIntoView({block:'nearest',behavior:'auto'})},200);return()=>window.clearTimeout(timer)},[revealJob]);
 const [todayLocal,setTodayLocal]=useState(today);
 useEffect(()=>{
  const update=()=>setTodayLocal(today());
  // Kuala Lumpur is UTC+08:00 without daylight saving time.
  const remaining=86400000-((Date.now()+28800000)%86400000)+100;
  const timer=window.setTimeout(update,remaining);
  document.addEventListener('visibilitychange',update);
  window.addEventListener('focus',update);
  return()=>{window.clearTimeout(timer);document.removeEventListener('visibilitychange',update);window.removeEventListener('focus',update)};
 },[todayLocal]);
 const [recentDeskId,setRecentDeskId]=useState<number|null>(()=>{
  try{const id=Number(localStorage.getItem(recentDeskStorageKey));return Number.isSafeInteger(id)&&id>0?id:null}catch{return null}
 });
 const sidebarScrollRef=useRef<HTMLDivElement>(null);
 useEffect(()=>{try{if(recentDeskId!==null)localStorage.setItem(recentDeskStorageKey,String(recentDeskId))}catch{}},[recentDeskId]);
 const [identityPicker,setIdentityPicker]=useState(false),[deviceLabel,setDeviceLabel]=useState('Work PC');
 const [adminUnlock,setAdminUnlock]=useState(false),[adminPin,setAdminPin]=useState('');
 useEffect(()=>{setMotion(localStorage.getItem('jobdesk-motion')!=='off');setDeviceLabel(localStorage.getItem('jobdesk-device-label')||'Work PC')},[]);
 useEffect(()=>{document.documentElement.dataset.motion=motion?'on':'off'},[motion]);
 const [settingsTab,setSettingsTab]=useState<'general'|'team'|'spaces'>('general'),[desksExpanded,setDesksExpanded]=useState(true);
 const [manageSpaces,setManageSpaces]=useState(false),[spaceName,setSpaceName]=useState(''),[confirmAction,setConfirmAction]=useState<{title:string;text:string;run:()=>Promise<void>}|null>(null);
 const [space,setSpace]=useState<number|'all'>('all'),[sidebarOpen,setSidebarOpen]=useState(false),[spacePicker,setSpacePicker]=useState<'add'|'view'|false>(false),[formSpace,setFormSpace]=useState<number|null>(null),[stageFilter,setStageFilter]=useState('all');
 const [data,setData]=useState<Data|null>(null),[tab,setTab]=useState<Tab>('overview'),[filter,setFilter]=useState<Filter>('active'),[deadline,setDeadline]=useState<Deadline>('all'),[search,setSearch]=useState(''),[mine,setMine]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [artworkWindow,setArtworkWindow]=useState<ArtworkWindow>('all');
 const [stageDraft,setStageDraft]=useState<{id:number;version:number;actor:number;value:string}|null>(null);
 const [jobForm,setJobForm]=useState<Job|'new'|null>(null),[draft,setDraft]=useState(()=>({name:'',date_in:today(),due_date:''})),[selected,setSelected]=useState<Job|null>(null),[history,setHistory]=useState<Activity[]>([]),[note,setNote]=useState(''),[teamForm,setTeamForm]=useState<User|'new'|null>(null),[person,setPerson]=useState({name:'',email:'',role:'Designer',active:true,space_id:''}),[formError,setFormError]=useState(''),[limit,setLimit]=useState(20);
 useEffect(()=>{window.scrollTo({top:0,behavior:'instant'})},[tab,space,settingsTab]);
 const [syncWarning,setSyncWarning]=useState('');
 const focus=useFocusJobs(loadedMonth===month?data:null,month,todayLocal,tab==='overview'&&space==='all'&&!loading);
 const reads=useNotificationReads(data?.me.id,todayLocal);
 const knownNotifications=useMemo(()=>data?notificationJobs(data.jobs):[],[data,todayLocal]);
 const unreadCount=reads.unreadActivity(data?.activity||[])+knownNotifications.filter(j=>!reads.isRead(reads.deadlineKey(j.id,j.version))).length;
 const searchResults=useMemo(()=>{if(!globalData)return [];const names=new Map(globalData.spaces.map(s=>[s.id,s.name]));return globalData.jobs.filter(j=>!['Deleted','Cancelled'].includes(j.status)&&(globalQuery.trim()?matchesJobSearch(j,globalQuery,names.get(jobSpace(j)??-1)||''):active(j))).sort(sort)},[globalData,globalQuery]);
 useEffect(()=>setSearchLimit(30),[globalQuery,utility]);
 const noticeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(noticeTimer.current)clearTimeout(noticeTimer.current)},[]);
 const deferredSearch=useDeferredValue(search);
 const [saveFeedback,setSaveFeedback]=useState<SaveFeedbackState|null>(null);
 const openSequence=useRef(0);
 const saveFeedbackSequence=useRef(0);
 const loadSequence=useRef(0);
  const lastSuccessfulLoad=useRef(0);
  const lastAttempt=useRef(0),lastInteraction=useRef(Date.now()),lastLoadFailed=useRef(false);
  useEffect(()=>{const active=()=>{lastInteraction.current=Date.now()};window.addEventListener('pointerdown',active,{passive:true});window.addEventListener('keydown',active);return()=>{window.removeEventListener('pointerdown',active);window.removeEventListener('keydown',active)}},[]);
  const loadInFlight=useRef(false);
 const dataRef=useRef(data);useEffect(()=>{dataRef.current=data},[data]);
 useEffect(()=>{if(data&&space!=='all'&&!data.spaces.some(d=>d.id===space)){setSpace('all');setTab(t=>t==='settings'?t:'overview')}},[data,space]);
 useEffect(()=>{if(!saveFeedback)return;const t=window.setTimeout(()=>{setSaveFeedback(null);setUndoToken(null)},undoToken?8500:3700);return()=>window.clearTimeout(t)},[saveFeedback,undoToken]);
 function notify(t:string){if(noticeTimer.current)clearTimeout(noticeTimer.current);setNotice(t);noticeTimer.current=setTimeout(()=>setNotice(''),4500)}
 function animateSave(kind:'created'|'updated'|'production',title:string,detail:string,undo:UndoToken|null=null){setUndoToken(undo);setNotice('');setSaveFeedback({id:++saveFeedbackSequence.current,kind,title,detail})}
 async function request(path:string,method='GET',body?:unknown){return await jobdeskRequest<{error?:string;job:Job;activity:Activity[];user:User;session?:string;invite?:string;user_id?:number;user_name?:string;ok?:boolean;archived_space_ids?:number[]}>(path,method,body,dataRef.current?.csrf||'')}
 const load=useCallback(async():Promise<boolean>=>{
  const sequence=++loadSequence.current;
   lastAttempt.current=Date.now();loadInFlight.current=true;
  try{
   const b=await jobdeskRequest<Data & {error?:string}>('/api/bootstrap?month='+encodeURIComponent(month));
   if(sequence!==loadSequence.current)return false;
   if(!Array.isArray(b.users)||!Array.isArray(b.jobs)||!Array.isArray(b.spaces))throw Error('Supabase returned an unexpected Jobdesk response.');
    if(b.jobs.some(j=>!j||!Number.isInteger(j.id)||typeof j.name!=='string'||typeof j.status!=='string'||typeof j.due_date!=='string'||typeof j.date_in!=='string'))throw Error('Some jobs returned incomplete data. Please refresh and try again.');
   setData({...b,spaces:b.spaces||[]});setLoadedMonth(month);
    lastSuccessfulLoad.current=Date.now();lastLoadFailed.current=false;
   setError('');setSyncWarning('');
   return true;
  }catch(e){
   if(sequence!==loadSequence.current)return false;
   lastLoadFailed.current=true;
   const reason=(e as Error).message;
   if(dataRef.current){setSyncWarning('Saved data may be newer than this view. '+reason)}
   else setError(reason);
   return false;
  }finally{if(sequence===loadSequence.current){loadInFlight.current=false;setLoading(false)}}
 },[month]);
 useEffect(()=>{
  const params=new URLSearchParams(location.search);
  // Clean up legacy private invite state. The plain Jobdesk URL is all that is required.
  localStorage.removeItem('jobdesk-workspace-token');
  localStorage.removeItem('jobdesk-staff-session');
  if(location.hash||params.has('workspace')||params.has('staff')||params.has('owner'))
   window.history.replaceState(null,'',publicBase);
  void load();
 },[load]);
 useEffect(()=>{
  const eligible=()=>document.visibilityState==='visible'&&navigator.onLine&&!mutationInFlight.current&&!document.querySelector('[role="dialog"]')&&!loadInFlight.current;
  const refresh=()=>{if(eligible()&&Date.now()-lastAttempt.current>=refreshInterval(Date.now()-lastInteraction.current,lastLoadFailed.current))void load()};
  const visible=()=>{if(document.visibilityState!=='visible')return;lastInteraction.current=Date.now();if(eligible()&&Date.now()-lastSuccessfulLoad.current>=30000&&(!lastLoadFailed.current||Date.now()-lastAttempt.current>=30000))void load()};
  const id=setInterval(refresh,30000);document.addEventListener('visibilitychange',visible);
  return()=>{clearInterval(id);document.removeEventListener('visibilitychange',visible)};
 },[load]);
 useEffect(()=>{if(online&&dataRef.current&&!loadInFlight.current&&!mutationInFlight.current&&!document.querySelector('[role="dialog"]')&&Date.now()-lastSuccessfulLoad.current>30000)void load()},[online,load]);
 async function useDeviceProfile(id:number){
  const member=data?.users.find(u=>u.id===id&&u.active);
  if(!member)throw Error('Choose an active team member.');
  const label=deviceLabel.trim();if(!label||label.length>60)throw Error('Enter a device label (up to 60 characters).');
  setBusy(true);setFormError('');
  try{
   if(sessionStorage.getItem('jobdesk-admin-session')){await request('/api/admin/lock','POST',{});sessionStorage.removeItem('jobdesk-admin-session')}
   await request('/api/device','POST',{user_id:id,label});;
   localStorage.setItem('jobdesk-device-user',String(id));localStorage.setItem('jobdesk-device-label',label);
   await load();;
   setIdentityPicker(false);notify(`This browser now uses ${member.name}.`);
  }catch(e){setFormError((e as Error).message)}finally{setBusy(false)}
 }
 async function unlockAdmin(){
  setBusy(true);setFormError('');
  try{
   if(!/^[0-9]{6}$/.test(adminPin))throw Error('Enter the 6-digit Admin PIN.');
   const result=await request('/api/admin/unlock','POST',{pin:adminPin});
   if(!result.session)throw Error('Admin session was not issued.');
   sessionStorage.setItem('jobdesk-admin-session',result.session);
   localStorage.removeItem('jobdesk-device-user');
   setAdminPin('');setAdminUnlock(false);setIdentityPicker(false);
   await load();notify('Admin mode unlocked for this browser session.');
  }catch(e){setFormError((e as Error).message)}finally{setBusy(false)}
 }
 async function lockAdmin(){
  setBusy(true);setFormError('');
  try{
   await request('/api/admin/lock','POST',{});
   sessionStorage.removeItem('jobdesk-admin-session');
   setTab('overview');setIdentityPicker(false);await load();notify('Admin mode locked.');
  }catch(e){setFormError((e as Error).message)}finally{setBusy(false)}
 }
 
 
 
 function closeDetails(){++openSequence.current;setStageDraft(null);setSelected(null);setHistory([]);setNote('');setFormError('')}
 function newJob(j?:Job,target?:Space){const chosen=target||data?.spaces.find(s=>space==='all'?false:s.id===space);if(!j&&!chosen&&(data?.spaces.length||0)>0){setSpacePicker('add');return}closeDetails();setFormSpace(j?jobSpace(j):(chosen?.id??null));setSpacePicker(false);setJobForm(j||'new');setDraft(j?{name:j.name,date_in:j.date_in,due_date:j.due_date}:{name:'',date_in:today(),due_date:''})}
 function chooseSpace(id:number|'all'){
  // Keep the selected designer desk first; no drag-and-drop controls.
  if(id!=='all'){
   setRecentDeskId(id);
   sidebarScrollRef.current?.scrollTo({top:0,behavior:'smooth'});
  }
  setSpace(id);setSidebarOpen(false);setMine(false);setFilter('active');setArtworkWindow('all');setDeadline('all');setStageFilter('all');setSearch('');setLimit(20);setTab('overview');
 }
 async function open(j:Job){const seq=++openSequence.current;setStageDraft(null);setSelected(j);setHistory([]);setNote('');setFormError('');try{const r=await request('/api/jobs/'+j.id);if(seq===openSequence.current){setSelected(current=>current?.id===j.id?newerRecord(current,r.job):current);setHistory(r.activity||[])}}catch(e){if(seq===openSequence.current)setFormError((e as Error).message)}}
 function undoFor(job:Job|undefined,action:UndoToken['action'],before:Job,expected:string,actorAtStart:number|undefined):UndoToken|null{
  const actor=dataRef.current?.me.id;
  if(!job||actor===undefined||actor!==actorAtStart||!validUndoResult(before,job,action,expected))return null;
  if(action==='undo-progress'&&(!active(job)||!job.confirmed_at||workflow.indexOf(stage(job))<=0||job.production_status))return null;
  if(action==='undo-production'&&(!job.production_status||!job.confirmed_at||['Deleted','Cancelled'].includes(job.status)))return null;
  return {id:job.id,version:job.version,name:job.name,actor,action};
 }
 async function undoRecent(){
  const token=undoToken,seq=openSequence.current;
  if(!token||mutationInFlight.current||!navigator.onLine||dataRef.current?.me.id!==token.actor)return;
  mutationInFlight.current=true;setBusy(true);setUndoToken(null);
  try{
   const result=await request('/api/jobs/'+token.id+'/'+token.action,'POST',{version:token.version,...(token.action==='undo-progress'?{compact:true}:{})});
   if(result.job){setData(prev=>prev?{...prev,jobs:prev.jobs.map(j=>j.id===token.id?newerRecord(j,result.job):j)}:prev);setSelected(prev=>seq===openSequence.current&&prev?.id===token.id?newerRecord(prev,result.job):prev)}
   await load();
   if(selected?.id===token.id){try{const latest=await request('/api/jobs/'+token.id);if(seq===openSequence.current){setSelected(prev=>prev?.id===token.id?newerRecord(prev,latest.job):prev);setHistory(latest.activity||[])}}catch{}}
   animateSave('updated','Progress restored',token.name);
  }catch(e){setSaveFeedback(null);setSyncWarning(saveErrorMessage((e as Error).message));await load()}
  finally{mutationInFlight.current=false;setBusy(false)}
 }
 async function quickAdvance(j:Job){
  const seq=openSequence.current,actor=dataRef.current?.me.id;
  if(mutationInFlight.current||!['Admin','Designer'].includes(dataRef.current?.me.role||''))return;
  if(!navigator.onLine){setSyncWarning('You are offline. Reconnect before updating a job.');return}
  const next=nextStage(j),action=next?'progress':'complete';
  if(!active(j)||!j.confirmed_at||j.production_status||!workflow.includes(stage(j)))return;
  mutationInFlight.current=true;setBusy(true);setFormError('');
  try{
   const result=await request('/api/jobs/'+j.id+'/'+action,'POST',{...(next?{status:next,compact:true,autoClose:true}:{}),version:j.version});
   if(result.job){
    setData(prev=>prev?{...prev,jobs:prev.jobs.map(item=>item.id===j.id?newerRecord(item,result.job):item)}:prev);
    if(seq===openSequence.current)setSelected(prev=>prev?.id===j.id?newerRecord(prev,result.job):prev);
   }
   const synced=await load();
   const closed=result.job?.status==='Completed';
   animateSave('updated',closed?'Jobsheet completed':'Progress updated',j.name+' · '+(closed?'Complete':next?stageLabel(next):'Completed')+(synced?'':' · sync refresh pending'),next&&!closed?undoFor(result.job,'undo-progress',j,next,actor):null);
  }catch(e){
   const message=(e as Error).message;
   if(isJobConflict(message))await load();
   setSyncWarning(saveErrorMessage(message));
  }finally{mutationInFlight.current=false;setBusy(false)}
 }
 async function mutate(action:string,body:Record<string,unknown>={}){
  if(!selected||!data||mutationInFlight.current)return;
  if(!navigator.onLine){setFormError('You are offline. Reconnect before saving changes.');return}
  const seq=openSequence.current,before=selected,actor=dataRef.current?.me.id;
  mutationInFlight.current=true;setBusy(true);setFormError('');try{
  const jobId=selected.id,jobName=selected.name;
  const result=await request(`/api/jobs/${jobId}/${action}`,'POST',{...body,...(['progress','undo-progress'].includes(action)?{compact:true}:{}),...(['progress','select-progress','reopen'].includes(action)?{autoClose:true}:{}),version:selected.version});
  if(result.job){
   if(seq===openSequence.current)setSelected(prev=>prev?.id===jobId?newerRecord(prev,result.job):prev);
   setData(prev=>prev?{...prev,jobs:prev.jobs.map(item=>item.id===jobId?newerRecord(item,result.job):item)}:prev);
  }
  const synced=await load();
  if(result.job?.status==='Completed'&&['progress','select-progress','complete'].includes(action)){
   if(seq===openSequence.current)closeDetails();
   animateSave('updated','Jobsheet completed',jobName+' · Complete'+(synced?'':' · sync refresh pending'));return;
  }
  try{const h=await request('/api/jobs/'+jobId);if(seq===openSequence.current){if(h.activity)setHistory(h.activity);if(h.job)setSelected(prev=>prev?.id===jobId?newerRecord(prev,h.job):prev)}}catch{setSyncWarning('Jobsheet saved, but its activity history could not be refreshed.')}
  if(action==='comment'&&seq===openSequence.current)setNote('');
  if(action==='select-progress'&&seq===openSequence.current)setStageDraft(null);
  animateSave('updated','Jobsheet updated',`${jobName} saved to Supabase.${synced?'':' Refresh pending.'}`,action==='progress'?undoFor(result.job,'undo-progress',before,String(body.status),actor):null);
 }catch(e){
  const message=(e as Error).message;
  if(seq===openSequence.current)setFormError(saveErrorMessage(message));else setSyncWarning(saveErrorMessage(message));
  if(isJobConflict(message)){await load();try{const latest=await request('/api/jobs/'+before.id);if(seq===openSequence.current){if(latest.job)setSelected(prev=>prev?.id===before.id?newerRecord(prev,latest.job):prev);if(latest.activity)setHistory(latest.activity)}}catch{}}
 }finally{mutationInFlight.current=false;setBusy(false)}}
 async function saveJob(e:React.FormEvent){
  e.preventDefault();if(mutationInFlight.current)return;
  if(!navigator.onLine){setFormError('You are offline. Reconnect before saving changes.');return}
  mutationInFlight.current=true;
  const fields=new FormData(e.currentTarget as HTMLFormElement);setBusy(true);setFormError('');try{
  const values={name:String(fields.get('name')||'').trim(),date_in:String(fields.get('date_in')||''),due_date:String(fields.get('due_date')||'')};
  if(!values.name||!values.date_in||!values.due_date)throw Error('Complete all three fields.');
  if(values.due_date<values.date_in)throw Error('Due date must be on or after the date ordered.');
  const creating=jobForm==='new';
  const result=await request(creating?'/api/jobs':'/api/jobs/'+jobForm!.id,creating?'POST':'PATCH',{...values,space_id:formSpace,...(!creating?{version:jobForm!.version}:{})});
  if(!result.job||!Number.isInteger(result.job.id))throw Error('The save response could not be confirmed. Refresh jobs before retrying.');
  const saved=result.job;
  setData(prev=>prev?{...prev,jobs:prev.jobs.some(j=>j.id===saved.id)?prev.jobs.map(j=>j.id===saved.id?newerRecord(j,saved):j):[...prev.jobs,saved],available_months:[...new Set([...(prev.available_months||[]),saved.due_date.slice(0,7)])]}:prev);
  setJobForm(null);
  const savedMonth=saved.due_date.slice(0,7),targetMonth=month==='all'?'all':savedMonth,targetSpace=jobSpace(saved)??'all';
  if(creating){
   setSpace(targetSpace);setMonth(targetMonth);setTab('jobs');setFilter('active');setArtworkWindow('all');setDeadline('all');setStageFilter('all');setMine(false);setSearch('');setLimit(20);
   setRevealJob({id:saved.id,month:targetMonth,space:targetSpace});
  }
  // A changed month triggers its own load effect; never refresh the previous month over the new record.
  const synced=creating&&targetMonth!==month?true:await load();
  animateSave(creating?'created':'updated',creating?'Jobsheet created':'Changes saved',`${values.name} saved to Supabase.${creating?' · '+monthLabel(savedMonth):''}${synced?'':' Refresh pending.'}`);
 }catch(e){const message=(e as Error).message;setFormError(saveErrorMessage(message));if(isJobConflict(message))await load()}finally{mutationInFlight.current=false;setBusy(false)}}
 function editUser(u?:User,role='Designer'){setTeamForm(u||'new');setPerson(u?{name:u.name,email:u.email,role:u.role,active:u.active,space_id:String(data?.spaces.find(s=>s.owner_user_id===u.id)?.id||'')}:{name:'',email:'',role,active:true,space_id:''});setFormError('')}
 async function saveUser(e:React.FormEvent){
 e.preventDefault();setBusy(true);setFormError('');let remaining:string[]=[];let saved=0;
 try{
 const names=teamForm==='new'?person.name.split(/[,\n]+/).map(n=>n.trim()).filter(Boolean):[person.name.trim()];
 if(!names.length||names.length>20)throw Error('Enter between 1 and 20 names.');
 if(names.some(n=>n.length>100))throw Error('Each name must be under 100 characters.');
 if(new Set(names.map(n=>n.toLowerCase())).size!==names.length)throw Error('Remove duplicate names before saving.');
 if(teamForm==='new'&&names.length>1&&person.space_id)throw Error('Choose automatic Jobdesks when adding several members.');
 remaining=[...names];
 for(const name of names){const values={...person,name,space_id:person.role==='Print'?'':person.space_id};
 await request(teamForm==='new'?'/api/users':'/api/users/'+(teamForm as User).id,teamForm==='new'?'POST':'PATCH',values);;
 remaining.shift();saved++;
 }
 await load();;setTeamForm(null);notify(saved>1?`${saved} team members added`:'Team member saved');
 }catch(e){if(saved){await load();;setPerson(p=>({...p,name:remaining.join('\n')}))}setFormError((saved?`${saved} saved. Remaining names: `:'')+(e as Error).message)}finally{setBusy(false)}
 }
 // Expensive workspace calculations depend on the loaded snapshot and actual filters, not modal typing or animations.
 const workspace=useMemo(()=>{
  if(!data)return null;
 const allJobs=data.jobs,monthOptions=Array.from(new Set([today().slice(0,7),...(data.available_months||[]),...allJobs.map(j=>j.due_date.slice(0,7))])).sort().reverse(),monthJobs=month==='all'?allJobs:allJobs.filter(j=>j.due_date.startsWith(month)),currentSpace=data.spaces.find(s=>s.id===space),scoped=space==='all'?monthJobs:monthJobs.filter(j=>jobSpace(j)===space),jobs=scoped.filter(j=>filter==='deleted'||j.status!=='Deleted'),openJobs=jobs.filter(active),soon=openJobs.filter(j=>due(j)>=0&&due(j)<=3),late=openJobs.filter(j=>due(j)<0),urgent=openJobs.filter(isUrgent),waiting=openJobs.filter(j=>!j.confirmed_at),completed=jobs.filter(j=>j.status==='Completed');
 const overdueCount=month==='all'?late.length:space==='all'?Number(data.overdue_total||0):Number(data.overdue_by_space?.find(row=>Number(row.space_id)===space)?.count||0);
 const urgentCount=month==='all'?urgent.length:space==='all'?Number(data.urgent_total||0):Number(data.near_deadline_by_space?.find(row=>Number(row.space_id)===space)?.urgent_count||0);
 const soonCount=month==='all'?soon.length:space==='all'?Number(data.soon_total||0):Number(data.near_deadline_by_space?.find(row=>Number(row.space_id)===space)?.soon_count||0);
 const counts={active:openJobs.length,waiting:waiting.length,confirmed:openJobs.filter(j=>j.confirmed_at).length,completed:completed.length,archived:scoped.filter(j=>j.status==='Cancelled').length,deleted:scoped.filter(j=>j.status==='Deleted').length};
  const spaceById=new Map(data.spaces.map(s=>[s.id,s]));
  const deskStats=new Map<number,{active:number;overdue:number;soon:number}>();
  let monthActiveCount=0;
  for(const j of monthJobs){
   if(!active(j))continue;monthActiveCount++;
   const id=jobSpace(j);if(id===null)continue;
   let stats=deskStats.get(id);if(!stats){stats={active:0,overdue:0,soon:0};deskStats.set(id,stats)}
   stats.active++;const days=due(j);if(days<0)stats.overdue++;else if(days<=3)stats.soon++;
  }
  const artworkById=new Map<number,NonNullable<ReturnType<typeof artworkPlan>>>();
  const artworkCounts={overdue:0,today:0,tomorrow:0,upcoming:0};
  const pendingArtwork:Job[]=[];
  for(const j of openJobs){if(!artworkPending(j))continue;const plan=artworkPlan(j.date_in,j.due_date);if(!plan)continue;artworkById.set(j.id,plan);artworkCounts[artworkBucket(plan.target,todayLocal)]++;pendingArtwork.push(j)}
  const artworkSort=(a:Job,b:Job)=>artworkById.get(a.id)!.target.localeCompare(artworkById.get(b.id)!.target)||Number(b.priority==='Urgent')-Number(a.priority==='Urgent')||sort(a,b);
  const priorityJobs=pendingArtwork.sort(artworkSort).slice(0,5);
  return {allJobs,monthOptions,monthJobs,currentSpace,scoped,jobs,openJobs,soon,late,urgent,waiting,completed,overdueCount,urgentCount,soonCount,counts,spaceById,deskStats,monthActiveCount,priorityJobs,artworkById,artworkCounts,artworkSort};
 },[data,month,space,filter,todayLocal]);
 const filtered=useMemo(()=>{
  if(!workspace||!data)return [];
  const {jobs}=workspace;
 return jobs.filter(j=>(filter==='active'?active(j):filter==='waiting'?active(j)&&!j.confirmed_at:filter==='confirmed'?active(j)&&!!j.confirmed_at:filter==='deleted'?j.status==='Deleted':filter==='archived'?j.status==='Cancelled':j.status==='Completed')&&(!mine||j.assigned_to===data.me.id)&&(artworkWindow==='all'||(workspace.artworkById.has(j.id)&&(artworkWindow==='pending'||artworkBucket(workspace.artworkById.get(j.id)!.target,todayLocal)===artworkWindow)))&&(matchesJobSearch(j,deferredSearch,workspace.spaceById.get(jobSpace(j)??-1)?.name||''))&&(stageFilter==='all'||stage(j)===stageFilter)&&(deadline==='all'||deadline==='urgent'&&isUrgent(j)||deadline==='today'&&active(j)&&due(j)===0||deadline==='tomorrow'&&active(j)&&due(j)===1||deadline==='soon'&&active(j)&&due(j)>=0&&due(j)<=3||deadline==='overdue'&&active(j)&&due(j)<0)).sort(artworkWindow==='all'?sort:workspace.artworkSort);
 },[workspace,data,mine,deferredSearch,stageFilter,deadline,filter,todayLocal,artworkWindow]);
 if(loading)return null;
 if(error&&!data)return <div className="start-screen" role="alert"><div className="load-failure"><div className="brand brand-ksl"><img src={publicBase+"icon.svg"} alt=""/><span className="brand-stack"><strong>Jobdesk</strong><small>KSL Job Management</small></span></div><h1>Could not open the workspace.</h1><p>{error}</p><button type="button" className="btn primary" onClick={()=>{setLoading(true);void load()}}>Try again</button>{!pagesOnly&&<p><a href="/api/health" target="_blank" rel="noopener noreferrer">Check API server status</a></p>}</div></div>;
 if(!data)return <div className="start-screen" role="alert"><div className="load-failure"><h1>Jobdesk could not finish loading.</h1><p>Reload to reconnect to your shared jobs.</p><button className="btn primary" onClick={()=>window.location.reload()}>Reload Jobdesk</button></div></div>;
 const designerSpaces=data.spaces.filter(s=>!s.archived_at&&data.users.find(u=>u.id===s.owner_user_id)?.role!=='Print');
 const designerSidebarSpaces=designerSpaces.slice().sort((a,b)=>Number(b.id===recentDeskId)-Number(a.id===recentDeskId));
 const designerMembers=data.users.filter(u=>u.role!=='Print');
 const isNewToday=(j:Job)=>!!j.created_at&&Number.isFinite(Date.parse(j.created_at))&&date(j.created_at)===date(todayLocal);
 const {allJobs,monthOptions,monthJobs,currentSpace,scoped,jobs,openJobs,soon,late,urgent,waiting,completed,overdueCount,urgentCount,soonCount,counts,spaceById,deskStats,monthActiveCount,priorityJobs,artworkById,artworkCounts,artworkSort}=workspace!;
 async function permanentDelete(j:Job){{await request('/api/jobs/'+j.id+'/purge','POST',{version:j.version,confirmation:'DELETE JOB'});await load()}closeDetails();notify('Job permanently deleted')}
 async function clearTrash(){if(month!=='all')throw Error('Select All months before permanently clearing Trash.');const snapshot=allJobs.filter(j=>j.status==='Deleted').map(j=>({id:j.id,version:j.version}));{await request('/api/trash/clear','POST',{jobs:snapshot,confirmation:'CLEAR TRASH'});await load()}closeDetails();notify('Trash cleared permanently')}
 // Reveal the saved record without disturbing the established due-date sort.
 const revealedIndex=revealJob&&revealJob.month===month&&revealJob.space===space&&tab==='jobs'&&filter==='active'&&deadline==='all'&&artworkWindow==='all'&&stageFilter==='all'&&!search?filtered.findIndex(j=>j.id===revealJob.id):-1;
 const visibleLimit=tab==='overview'&&!currentSpace?7:Math.max(limit,revealedIndex+1);
 const selectedDesk=selected?data.spaces.find(s=>s.id===jobSpace(selected)):undefined;
 const canEdit=['Admin','Sales','Designer'].includes(data.me.role);
 const canUpdateSelected=!!selected&&['Admin','Sales','Designer'].includes(data.me.role);
 const canConfirm=canUpdateSelected&&['Admin','Sales','Designer'].includes(data.me.role),canFinish=canUpdateSelected&&['Admin','Designer'].includes(data.me.role);
 const canSelectStage=!!selected&&canFinish&&active(selected)&&!!selected.confirmed_at&&!selected.production_status&&workflow.includes(stage(selected));
 const chosenStage=selected&&stageDraft?.id===selected.id&&stageDraft.version===selected.version&&stageDraft.actor===data.me.id?stageDraft.value:selected?stage(selected):'';
 const stageChanged=canSelectStage&&!!selected&&workflow.includes(chosenStage)&&chosenStage!==stage(selected);
 function openCalendar(){chooseSpace('all');setMonth('all');setTab('calendar')}
 function go(t:Tab){setArtworkWindow('all');setTab(t);setSearch('');setLimit(20)}
 function metric(d:Deadline){if(d==='overdue'||d==='urgent'||d==='soon'||d==='today'||d==='tomorrow')setMonth('all');setArtworkWindow('all');setDeadline(d);setFilter('active');setTab('jobs');setLimit(20)}
 function focusDeadline(d:Deadline){setMonth('all');setSpace('all');setMine(false);setSearch('');setStageFilter('all');setFilter('active');setArtworkWindow('all');setDeadline(d);setLimit(20);setTab('jobs')}
 function openArtworkWindow(value:ArtworkWindow){setSpace('all');setMine(false);setSearch('');setStageFilter('all');setFilter('active');setDeadline('all');setArtworkWindow(value);setLimit(20);setTab('jobs')}
 function exportJobs(){const cell=(v:string)=>'"'+(/^[\s]*[=+@-]/.test(v)?"'":'')+v.replaceAll('"','""')+'"';downloadFile(`Jobdesk_Jobs_${today()}.csv`,'\uFEFF'+[['Job sheet name','Date ordered','Due date','Reference','Progress','Jobdesk space'],...filtered.map(j=>[j.name,date(j.date_in),date(j.due_date),j.invoice_id,status(j),spaceById.get(jobSpace(j)??-1)?.name||'Unassigned'])].map(r=>r.map(cell).join(',')).join('\r\n'));notify('Jobs exported')}
 const viewSwitcher=<div className="v30-view-switch" role="group" aria-label="Job list view">{(['ticket','list','board'] as JobView[]).map(v=><button type="button" key={v} aria-pressed={jobView===v} onClick={()=>setJobView(v)}>{v==='ticket'?'Ticket':v==='list'?'List':'Board'}</button>)}</div>;
 const board=(items:Job[])=>{
  const stageBoard=filter==='active'||filter==='confirmed'||filter==='waiting';
  const columns=stageBoard?[...workflow.map(stageLabel),'Other']:['Completed','Archived','In Trash','Other'];
  const group=(j:Job)=>{const label=status(j);if(stageBoard&&label==='Awaiting confirmation')return 'Confirmation';return columns.includes(label)?label:'Other'};
  return <BoardColumns columns={columns} items={items} totals={filtered} group={group} label="Designer stage board" stageBoard={stageBoard} render={j=>{const label=status(j),plan=artworkById.get(j.id),ready=label==='Complete',canAdvance=active(j)&&j.confirmed_at&&!j.production_status&&workflow.includes(stage(j))&&['Admin','Designer'].includes(data.me.role);return <article key={j.id} className={'v30-board-job board-job-v368'+(plan&&plan.target<todayLocal?' board-artwork-late':'')}><div className="board-card-top"><button className="job-link" onClick={()=>open(j)}>{j.name}</button>{isUrgent(j)&&<span className="board-urgent" title="Urgent job" aria-label="Urgent job"><Icon name="bolt"/></span>}</div><div className="board-card-meta"><span>{spaceById.get(jobSpace(j)??-1)?.name||'Unassigned'}</span><span className={ready?'board-state ready':'board-state'}>{ready?'Files ready':label}</span></div><div className="board-card-dates">{plan&&<span className={'board-date-line artwork-'+artworkBucket(plan.target,todayLocal)}><Icon name="file"/><span>Artwork</span><strong>{date(plan.target)}</strong></span>}<span className="board-date-line"><Icon name="calendar"/><span>Delivery</span><strong>{date(j.due_date)}</strong></span></div><JobDeadlineReminder job={j} mode={filter==='deleted'?'trash':'designer'}/><div className="v30-board-actions">{canAdvance?<button type="button" disabled={busy||!online} className="btn small board-advance" onClick={()=>void quickAdvance(j)}>{nextStage(j)?stageLabel(nextStage(j)):'Complete'}<Icon name="chevron"/></button>:null}<button type="button" className="icon-btn" aria-label={'Open '+j.name} onClick={()=>open(j)}><Icon name="chevron"/></button></div></article>}}/>;
 };
 const table=<section className={"panel job-panel v23-job-list schedule-list ticket-list view-"+jobView+(filter==='deleted'?' is-trash-list':'')}><div className="panel-title"><div><h2>{currentSpace?`${currentSpace.name}’s jobs`:tab==='overview'?'Team job list':'All jobs'} <span className="counter">{filter==='deleted'?counts.deleted:openJobs.length}</span></h2><p>{filter==='deleted'?'Review deleted jobs before restoring or removing them permanently.':`${jobs.length} total jobs · ${openJobs.length} active · ${soon.length} due in 3 days · ${late.length} overdue`}</p></div><div className="row-actions">{viewSwitcher}<button type="button" className="icon-btn" onClick={()=>void load()} aria-label="Refresh job list" title="Refresh job list"><Icon name="refresh"/></button><button className="icon-btn" onClick={exportJobs} aria-label="Export job list"><Icon name="download"/></button></div></div><div className="list-tabs" role="tablist" aria-label="Job status">{([['active','Active'],['waiting','Unconfirmed'],['confirmed','Confirmed'],['completed','Completed'],['archived','Archived'],['deleted','Trash']] as [Filter,string][]).map(([v,l])=><button role="tab" aria-selected={filter===v} className={filter===v?'selected':''} key={v} onClick={()=>{setArtworkWindow('all');setFilter(v);if(v==='deleted'||v==='archived'){setArtworkWindow('all');setDeadline('all');setStageFilter('all');setMonth('all')}setLimit(20)}}>{l}<span>{counts[v]}</span></button>)}</div>{filter==='deleted'&&<div className="trash-toolbar trash-overview"><div className="trash-overview-main"><span className="trash-emblem"><Icon name="trash"/></span><div><strong>Deleted jobs <span className="trash-count">{counts.deleted}</span></strong><p>{data.me.role==='Admin'?'Review jobs to restore or permanently delete.':'Review jobs to restore. Permanent deletion is Admin only.'}</p></div></div>{data.me.role==='Admin'&&<button className="btn danger" disabled={month!=='all'||!allJobs.some(j=>j.status==='Deleted')} title={month!=='all'?'Select All months to clear entire Trash':undefined} onClick={()=>{setFormError('');setConfirmAction({title:'Permanently clear all Trash?',text:`This permanently removes ${allJobs.filter(j=>j.status==='Deleted').length} trashed jobs across every Jobdesk, including their job activity. This cannot be undone.`,run:clearTrash})}}><Icon name="trash"/><span>Clear all Trash ({allJobs.filter(j=>j.status==='Deleted').length})</span></button>}</div>}<div className="list-tools"><label className="search-field"><Icon name="search"/><input aria-label="Search jobs" placeholder={filter==='deleted'?'Search deleted jobs…':'Search job sheets…'} value={search} onChange={e=>{setSearch(e.target.value);setLimit(20)}}/></label>{filter!=='deleted'&&<><select aria-label="Filter by deadline" value={deadline} onChange={e=>{setArtworkWindow('all');setDeadline(e.target.value as Deadline)}}><option value="all">All deadlines</option><option value="today">Due today</option><option value="tomorrow">Due tomorrow</option><option value="urgent">Urgent only</option><option value="soon">Due in 3 days</option><option value="overdue">Overdue</option></select><select className="stage-filter" aria-label="Filter by file progress" value={stageFilter} onChange={e=>setStageFilter(e.target.value)}><option value="all">All progress</option>{workflow.map(w=><option key={w} value={w}>{stageLabel(w)}</option>)}</select></>}</div>{filter==='active'&&<QuickDeadlineFilters value={deadline} onChange={v=>{setArtworkWindow('all');setDeadline(v);setLimit(20)}} counts={{all:openJobs.length,today:openJobs.filter(j=>due(j)===0).length,tomorrow:openJobs.filter(j=>due(j)===1).length,soon:soon.length,overdue:late.length}} label="Designer quick deadline filters"/>}{artworkWindow!=='all'&&<div className="artwork-filter-chip"><span>Artwork target · {artworkWindow==='pending'?'All pending':artworkChoices.find(x=>x.key===artworkWindow)?.label}</span><button type="button" className="text-btn" onClick={()=>{setArtworkWindow('all');setLimit(20)}}>Clear artwork filter</button></div>}{filtered.length?jobView==='board'?board(filtered.slice(0,visibleLimit)):<div className="table-scroll"><table><thead><tr><th>Job sheet name</th><th className="schedule-heading">Schedule</th><th>{filter==='deleted'?'Status':'Progress'}</th><th className="job-actions-heading">Actions</th></tr></thead><tbody>{filtered.slice(0,visibleLimit).map(j=><tr key={j.id} data-job-id={j.id}><td className="ticket-title-cell"><div className="job-title-cell"><div><span className="job-name-inline"><button className="job-link" onClick={()=>open(j)}>{j.name}</button>{isUrgent(j)&&<span className="ticket-urgent" title="Urgent job" aria-label="Urgent job"><Icon name="bolt"/></span>}{filter!=='deleted'&&isNewToday(j)&&<span className="job-new-label" title="Created today (Malaysia time)">NEW</span>}</span><span className="job-ref ticket-meta"><b className="space-tag">{spaceById.get(jobSpace(j)??-1)?.name||'Unassigned'}</b><span className="ticket-meta-divider" aria-hidden="true">·</span><span className="schedule-range">{scheduleRange(j)}</span></span><JobDeadlineReminder job={j} mode={filter==='deleted'?'trash':'designer'}/>{filter!=='deleted'&&artworkById.has(j.id)&&<span className={'artwork-row-target artwork-'+artworkBucket(artworkById.get(j.id)!.target,todayLocal)}>Artwork target · {date(artworkById.get(j.id)!.target)}</span>}</div></div></td><td className="schedule-cell"><JobSchedule job={j} mode={filter==='deleted'?'trash':'designer'}/></td><td className="ticket-progress">{filter==='deleted'?<span className="trash-state"><span className="trash-state-dot"/>In trash</span>:<><span className={'status '+(j.status==='Completed'?'done':j.confirmed_at?'progress':'waiting')+(j.status!=='Completed'&&j.confirmed_at?' progress-color-'+Math.max(0,workflow.indexOf(stage(j))):'')}>{j.status==='Completed'&&<Icon name="check"/>}{status(j)}</span>{active(j)&&j.confirmed_at&&<span className="mini-progress" aria-label={`${Math.max(1,workflow.indexOf(stage(j))+1)} of ${workflow.length} stages`}>{workflow.map((w,i)=><i key={w} className={i<=workflow.indexOf(stage(j))?'filled progress-color-'+i:''}/>)}</span>}</>}</td><td className="v23-row-actions ticket-actions">{active(j)&&j.confirmed_at&&!j.production_status&&workflow.includes(stage(j))&&['Admin','Designer'].includes(data.me.role)&&<button className="v23-quick-next" type="button" disabled={busy||!online} aria-label={'Advance '+j.name} title={nextStage(j)?'Move to '+stageLabel(nextStage(j)):'Complete'} onClick={()=>void quickAdvance(j)}><Icon name="check"/><span>{nextStage(j)?stageLabel(nextStage(j)):'Complete'}</span></button>}<button className={filter==='deleted'?'open-job trash-review':'open-job'} aria-label={'Open '+j.name} onClick={()=>open(j)}>{filter==='deleted'&&<span>Review</span>}<Icon name="chevron"/></button></td></tr>)}</tbody></table></div>:filter==='deleted'?<div className="empty trash-empty"><span className="empty-icon"><Icon name={counts.deleted?'search':'trash'}/></span><h3>{counts.deleted?'No deleted jobs match your search.':'Trash is empty'}</h3><p>{counts.deleted?'Try a different search.':'Deleted jobs will appear here until restored or permanently removed.'}</p>{counts.deleted>0&&search&&<button className="btn" onClick={()=>{setSearch('');setLimit(20)}}>Clear search</button>}</div>:<div className="empty"><span className="empty-icon"><Icon name={jobs.length?'search':'file'}/></span><h3>{jobs.length?'No jobs match these filters.':'Your first job starts here.'}</h3><p>{jobs.length?'Your jobs are still saved. Clear filters to show them.':'Add a job sheet name and two dates. We’ll keep everything in order.'}</p>{jobs.length?<button type="button" className="btn primary" onClick={()=>{setMonth('all');setSpace('all');setMine(false);setFilter('active');setArtworkWindow('all');setDeadline('all');setStageFilter('all');setSearch('');setLimit(20);setTab('jobs')}}><Icon name="refresh"/>Show all jobs</button>:canEdit&&<button className="btn primary" onClick={()=>newJob()}><Icon name="plus"/>Add your first job</button>}</div>}<div className="list-footer"><span>{filtered.length?`Showing ${Math.min(filtered.length,visibleLimit)} of ${filtered.length} jobs`:'No jobs to show'}</span>{filtered.length>visibleLimit&&<button className="text-btn" onClick={()=>tab==='overview'?setTab('jobs'):setLimit(visibleLimit+20)}>{tab==='overview'?'View all jobs':'Show more'}</button>}<span className="updated-label"><i/>Saved to workspace</span></div></section>;
 return <><div className={'sidebar-shade '+(sidebarOpen?'show':'')} onClick={()=>setSidebarOpen(false)}/><aside className={'sidebar '+(sidebarOpen?'open':'')}><a className="brand brand-ksl" href={publicBase} aria-label="Jobdesk home"><img src={publicBase + "icon.svg"} alt=""/><span className="brand-stack"><strong>Jobdesk</strong><small>KSL Team Job Management</small></span></a><div className="sidebar-caption">TEAM OPERATIONS WORKSPACE</div><div className="sidebar-fixed-nav"><div className="sidebar-section-label">OVERVIEW</div><nav className="sidebar-nav" aria-label="Workspace"><button className={space==='all'&&tab==='overview'?'active':''} onClick={()=>{chooseSpace('all');setTab('overview')}}><Icon name="grid"/>Team overview</button><button className={space==='all'&&tab==='jobs'?'active':''} onClick={()=>{chooseSpace('all');setTab('jobs')}}><Icon name="file"/>All jobs<span className="side-count">{monthActiveCount}</span></button><button className={tab==='calendar'?'active':''} aria-current={tab==='calendar'?'page':undefined} onClick={openCalendar}><Icon name="calendar"/>Calendar</button></nav></div><div className="sidebar-designer-section"><div className="sidebar-section-label spaces-heading"><button className="section-toggle" aria-expanded={desksExpanded} onClick={()=>setDesksExpanded(!desksExpanded)}>DESIGNER JOBDESKS<Icon name="chevron"/></button><span className="sidebar-team-label">Team</span></div><div className="sidebar-scroll" ref={sidebarScrollRef}>{desksExpanded&&<nav className="space-nav designer-space-nav" aria-label="Designer job spaces">{designerSidebarSpaces.map((desk,i)=>{const own=deskStats.get(desk.id);const overdue=own?.overdue??0;return <button key={desk.id} data-designer-desk={desk.id} className={space===desk.id&&tab!=='settings'?'active':''} onClick={()=>chooseSpace(desk.id)} aria-current={space===desk.id&&tab==='overview'?'page':undefined} title={`${desk.name}: ${(own?.active??0)} active jobs, ${overdue} overdue.`}><span className={'space-avatar color-'+i%4}>{initials(desk.name)}</span><span>{desk.name}<small>{space===desk.id&&tab==='overview'?'Viewing Jobdesk':overdue?`${(own?.active??0)} active · ${overdue} late`:`${(own?.active??0)} active jobs`}</small></span><span className={'side-count '+(overdue?'has-late':'')}>{(own?.active??0)}</span></button>})}</nav>}</div></div><div className="sidebar-bottom"><button className={'sidebar-settings '+(tab==='settings'?'active':'')} onClick={()=>{go('settings');setSidebarOpen(false)}} aria-current={tab==='settings'?'page':undefined}><Icon name="settings"/><span>Settings<small>People, spaces & workspace</small></span><Icon name="chevron"/></button><div className="sidebar-profile"><span className="account-avatar">{initials(data.me.name)}</span><div><b>{data.me.name}</b><small>Shared workspace</small></div></div></div></aside><div className={'app-main'+(tab==='calendar'?' calendar-view':'')}><header className="topbar"><button className="icon-btn mobile-sidebar-toggle" onClick={()=>setSidebarOpen(!sidebarOpen)} aria-label="Open job spaces"><Icon name="menu"/></button><div className="topbar-context"><span>Workspace</span><Icon name="chevron"/><b>{tab==='settings'?'Settings':tab==='calendar'?'Calendar':currentSpace?`${currentSpace.name}’s Jobdesk`:'All designers'}</b>{currentSpace&&tab!=='settings'&&<span className="shared-pill"><Icon name="team"/>Shared view</span>}</div><div className="account"><button className="icon-btn v30-top-tool" aria-label="Global search" title="Search all months (Ctrl K)" onClick={()=>{setGlobalQuery('');setUtility('search')}}><Icon name="search"/></button><button className="icon-btn v30-top-tool" aria-label="Notifications" onClick={()=>setUtility('notifications')}><Icon name="bell"/>{unreadCount>0&&<i className="v30-notification-dot v36-notification-count" title="Unread in loaded jobs and recent activity">{unreadCount>99?'99+':unreadCount}</i>}</button><span className="topbar-date"><Icon name="calendar"/>{date(today(),true)}</span><button className="icon-btn refresh" aria-label="Refresh jobs" onClick={()=>load()}><Icon name="refresh"/></button><button className="device-switch" onClick={()=>{setFormError('');setIdentityPicker(true)}} aria-label="Choose team identity" title="Team identity saved on this browser"><span className="account-avatar">{initials(data.me.name)}</span><span className="device-switch-name">{data.me.name}<small>Switch user</small></span><Icon name="chevron"/></button></div></header><main className={'workspace'+(tab==='calendar'?' calendar-workspace':'')} key={`${tab}-${space}-${tab==='settings'?settingsTab:''}`}><div className="page-heading"><div><div className="eyebrow">{tab==='settings'?'SETTINGS':tab==='calendar'?'TEAM SCHEDULE':currentSpace?'DESIGNER JOBDESK':'TEAM OVERVIEW'}</div><h1>{tab==='settings'?'Workspace settings.':tab==='calendar'?'Job calendar.':currentSpace?`${currentSpace.name}’s Jobdesk`:tab==='overview'?'Team overview.':'All team jobs.'}</h1><p>{tab==='settings'?'Manage your team and shared Jobdesk spaces.':tab==='calendar'?'Preview artwork targets and delivery deadlines by date.':currentSpace?'A shared view of jobs, deadlines, and file progress.':'Your design priorities, all in one place.'}</p></div><div className="heading-actions">{tab==='overview'&&<button type="button" className="btn calendar-shortcut" onClick={openCalendar}><Icon name="calendar"/>Calendar</button>}{tab!=='settings'&&tab!=='calendar'&&<label className="month-filter"><Icon name="calendar"/><span>Month</span><select aria-label="Filter jobs by due month" value={month} onChange={e=>{setMonth(e.target.value);setLimit(20);setArtworkWindow('all');setDeadline('all');setStageFilter('all')}}><option value="all">All months</option>{monthOptions.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>}<span className="today-label"><Icon name="calendar"/>{date(today(),true)}</span>{tab==='settings'?null:canEdit&&<button className="btn primary" onClick={()=>newJob()}><Icon name="plus"/>Add job</button>}</div></div>{tab==='overview'&&currentSpace&&<><div className="stats personal-stats">{[{label:'Jobsheet',value:openJobs.length,icon:'file',color:'blue',hint:'Jobs in progress',key:'all'},{label:'Urgent jobs',value:urgentCount,icon:'bolt',color:'urgent',hint:'Manual urgent or due in under 2 days',key:'urgent'},{label:'Due in 3 days',value:soonCount,icon:'calendar',color:'orange',hint:'Today through next 3 days',key:'soon'},{label:'Overdue',value:overdueCount,icon:'clock',color:'red',hint:overdueCount?'Needs attention':'All on track',key:'overdue'}].map(c=><button className={'stat '+c.color} key={c.key} onClick={()=>metric(c.key as Deadline)}><div className="stat-top"><span>{c.label}</span><span className="stat-icon"><Icon name={c.icon}/></span></div><div className="stat-number">{c.value}</div><p>{c.hint}</p></button>)}</div><section className="compact-workflow" aria-label="Filter jobs by preparation stage">{[{value:'Awaiting confirmation',label:'Awaiting'},...workflow.map(value=>({value,label:stageLabel(value)}))].map(({value,label})=><button key={value} className={'progress-color-'+Math.max(0,workflow.indexOf(value))+(value==='Awaiting confirmation'?' progress-awaiting':'')} title={value} onClick={()=>{setStageFilter(value==='Awaiting confirmation'?'all':value);setFilter(value==='Awaiting confirmation'?'waiting':'confirmed');setTab('jobs')}}><span>{label}</span><b>{openJobs.filter(j=>value==='Awaiting confirmation'?!j.confirmed_at:!!j.confirmed_at&&stage(j)===value).length}</b></button>)}</section></>}{tab==='overview'&&!currentSpace&&<>
<section className="team-dashboard-hero" aria-label="Team workspace overview"><div className="dash-hero-copy"><span className="dash-kicker"><Icon name="bolt"/> LIVE WORKSPACE · {month==='all'?'ALL MONTHS':monthLabel(month).toUpperCase()}</span><h2>One team.<br/><em>Every job in focus.</em></h2><p>A clear picture of design deadlines, file preparation and what needs attention next.</p><div className="dash-hero-badges"><span><Icon name="team"/>{designerMembers.filter(u=>u.active).length} designers</span></div></div><div className="dash-hero-visual"><div className="dash-orbit" aria-hidden="true"/><div className="dash-count-content"><span className="dash-big-count">{String(openJobs.length).padStart(2,'0')}</span><span className="dash-count-label">Active jobs</span><span className="dash-count-caption">Design &amp; file preparation</span></div></div></section>
<div className="stats team-metrics">{[{label:'Jobsheet',value:openJobs.length,icon:'file',color:'blue',hint:'Currently in progress',key:'all'},{label:'Urgent jobs',value:urgentCount,icon:'bolt',color:'urgent',hint:'Manual urgent or due in under 2 days',key:'urgent'},{label:'Due in 3 days',value:soonCount,icon:'calendar',color:'orange',hint:'Upcoming design deadlines',key:'soon'},{label:'Overdue',value:overdueCount,icon:'clock',color:'red',hint:'Needs attention',key:'overdue'}].map(c=><button className={'stat '+c.color} key={c.key} onClick={()=>metric(c.key as Deadline)}><div className="stat-top"><span>{c.label}</span><span className="stat-icon"><Icon name={c.icon}/></span></div><div className="stat-number">{String(c.value).padStart(2,'0')}</div><p>{c.hint}</p></button>)}</div>
<section className="v30-focus panel" aria-label="Today's focus"><div><h2>Today's focus</h2><p>Delivery deadlines · All months</p></div><div className="v30-focus-actions">{[{label:'Overdue',value:focus.overdue,key:'overdue',tone:'late'},{label:'Due today',value:focus.today,key:'today',tone:'today'},{label:'Due tomorrow',value:focus.tomorrow,key:'tomorrow',tone:'tomorrow'}].map(item=><button key={item.key} className={'focus-'+item.tone} onClick={()=>focusDeadline(item.key as Deadline)}><strong>{item.value??'—'}</strong><span>{item.label}</span><Icon name="chevron"/></button>)}</div></section><div className="team-dashboard-grid"><section className="panel dash-designer-panel"><div className="dash-panel-title"><div><span className="eyebrow">SHARED WORKSPACES</span><h2>Designer Jobdesks <span className="counter">{designerSpaces.length}</span></h2><p>Open any desk to view its jobs and file preparation.</p></div><span className="dash-title-icon"><Icon name="team"/></span></div><div className="dash-designer-list">{designerSpaces.map((desk,i)=>{const stats=deskStats.get(desk.id);const deskLate=stats?.overdue??0;const deskSoon=stats?.soon??0;return <button key={desk.id} className="dash-designer-row" onClick={()=>chooseSpace(desk.id)}><span className={'space-avatar color-'+i%4}>{initials(desk.name)}</span><span className="dash-designer-name"><strong>{desk.name}</strong><small>Designer · Shared desk</small></span><span className="dash-designer-pills"><span>{(stats?.active??0)} active</span>{deskLate>0?<span className="dash-danger">{deskLate} overdue</span>:deskSoon>0?<span className="dash-warn">{deskSoon} due soon</span>:<span className="dash-good">On track</span>}</span><Icon name="chevron"/></button>})}{!designerSpaces.length&&<p className="dash-empty">No designer desks yet. Add members from Settings.</p>}</div></section>
<div className="dash-side-stack"><section className="panel dash-priority-panel artwork-radar" aria-label="Artwork deadline radar"><div className="dash-panel-title"><div><span className="eyebrow">SMART DEADLINE WINDOW</span><h2>Deadline Radar</h2><p>Artwork targets · {month==='all'?'All months':monthLabel(month)}</p></div><span className="dash-title-icon"><Icon name="calendar"/></span></div><div className="artwork-radar-grid">{artworkChoices.map(item=><button type="button" key={item.key} className={'artwork-radar-cell artwork-'+item.key} onClick={()=>openArtworkWindow(item.key)} aria-label={'Artwork '+item.label+': '+artworkCounts[item.key]}><strong>{String(artworkCounts[item.key]).padStart(2,'0')}</strong><span>{item.label}<Icon name="chevron"/></span></button>)}</div><div className="artwork-queue-head"><div><h3>Needs Attention Now</h3><p>Top 5 pending artworks</p></div><button type="button" className="text-btn" onClick={()=>openArtworkWindow('pending')}>View all</button></div><div className="dash-priority-list">{priorityJobs.map(j=>{const target=artworkById.get(j.id)!.target;return <button key={j.id} onClick={()=>open(j)}><span className={'dash-date '+(target<todayLocal?'is-late':'')}><Icon name="calendar"/><span>{date(target).split('/')[0]}</span></span><span><strong>{j.name}</strong><small>{spaceById.get(jobSpace(j)??-1)?.name||'Unassigned'} · {artworkDeadlineLabel(target,todayLocal)} · {status(j)}</small></span><Icon name="chevron"/></button>})}{!priorityJobs.length&&<p className="dash-empty">No pending artwork targets in this view.</p>}</div></section></div></div></>}{tab==='calendar'?(loadedMonth==='all'?<JobCalendar jobs={data.jobs} spaces={designerSpaces} today={todayLocal} isArtworkPending={artworkPending} statusLabel={status} onOpen={j=>void open(j)}/>:<section className="panel calendar-loading" role="status"><p>{syncWarning?'All-month calendar could not be loaded.':'Loading all-month calendar…'}</p><button type="button" className="btn small" onClick={()=>void load()}>Refresh calendar</button></section>):tab==='settings'?<><div className="settings-tabs" role="tablist" aria-label="Settings sections">{([['general','General','grid'],['team','Team members','team'],['spaces','Jobdesk spaces','layers']] as const).map(([value,label,ic])=><button key={value} role="tab" aria-selected={settingsTab===value} className={settingsTab===value?'active':''} onClick={()=>setSettingsTab(value)}><Icon name={ic}/>{label}{value!=='general'&&<span>{value==='team'?data.users.length:designerSpaces.length}</span>}</button>)}</div>{settingsTab==='general'?<div className="settings-grid-new"><section className="panel settings-card-new"><span className="settings-icon"><Icon name="grid"/></span><h2>Workspace</h2><p>A shared home for design and file preparation.</p><dl><div><dt>Name</dt><dd>Jobdesk</dd></div><div><dt>Designer spaces</dt><dd>{designerSpaces.length}</dd></div><div><dt>Dates and deadlines</dt><dd>Malaysia time · MYT</dd></div></dl></section><section className="panel settings-card-new"><span className="settings-icon"><Icon name="team"/></span><h2>Shared test workspace</h2><p>Open the link and start working together. No account required.</p><dl><div><dt>Current browser name</dt><dd>{data.me.name}</dd></div><div><dt>Access</dt><dd>Open to everyone with the link</dd></div><div><dt>Permissions</dt><dd>Shared viewing and editing</dd></div><div><dt>Your Jobdesk</dt><dd>{'All designer spaces'}</dd></div></dl><button className="btn small" onClick={()=>{setFormError('');setIdentityPicker(true)}}><Icon name="team"/>Choose temporary user</button></section><section className="panel settings-card-new settings-wide device-registry"><div className="device-registry-heading"><div><span className="eyebrow">TEMPORARY USERS · NO PIN</span><h2>Remembered PCs & browsers</h2><p>Each browser remembers the selected member. Device labels are user-provided, not hardware detection. These are not secure logins.</p></div><button className="btn small" onClick={()=>{setFormError('');setIdentityPicker(true)}}><Icon name="plus"/>Use this PC</button></div><div className="device-registry-list">{data.devices?.length?data.devices.map(d=><div className="device-registry-row" key={d.device_key}><span className="device-mini"><Icon name="grid"/></span><span><b>{d.device_label}</b><small>{d.user_name} · last seen {time(d.last_seen)}</small></span>{d.device_key===data.device_key&&<span className="device-current">This browser</span>}</div>):<p className="muted">No remembered devices yet. Select a name on this PC to register it.</p>}</div></section><section className="panel settings-card-new settings-wide appearance-settings"><div><span className="eyebrow">PERSONAL PREFERENCE</span><h2>Make it feel like your workspace</h2><p>Smooth transitions and gentle movement. Your device’s reduced motion preference is always respected.</p></div><PillToggle label="Interface animations" pressed={motion} switchRole onChange={value=>{setMotion(value);localStorage.setItem('jobdesk-motion',value?'on':'off')}}/></section><section className="panel settings-card-new settings-wide"><h2>Who can update jobs?</h2><div className="permission-grid"><div><strong>Designers</strong><p>Everyone can view and update every shared Jobdesk, record progress, and add job notes.</p></div><div><strong>Team settings</strong><p>Add, edit, and remove members or Jobdesk spaces directly.</p></div></div></section>{data.me.role==='Admin'&&<section className="panel settings-card-new settings-wide"><span className="settings-icon"><Icon name="trash"/></span><h2>Danger zone — Full database reset</h2><p>Delete all jobs, archived and trashed jobs, members, Jobdesk spaces, device links and activity history permanently. The Admin PIN, authentication configuration and system tables remain intact. External artwork files are not deleted.</p><button type="button" className="btn small" disabled={busy} onClick={async()=>{setBusy(true);setFormError('');try{const backup=await request('/api/backup');downloadFile('Jobdesk_Backup_'+today()+'.json',JSON.stringify(backup,null,2),'application/json');notify('Jobdesk database backup downloaded. Store it securely.')}catch(e){setFormError((e as Error).message);notify('Backup failed: '+(e as Error).message)}finally{setBusy(false)}}}><Icon name="download"/>Download backup (JSON)</button><button type="button" className="btn danger" disabled={busy} onClick={()=>{const answer=window.prompt('PERMANENT RESET: All Jobdesk records and member data will be erased. Type RESET JOBDESK to continue.');if(answer!=='RESET JOBDESK')return;setFormError('');setConfirmAction({title:'Permanently reset Jobdesk database?',text:'This permanently removes ALL jobs, archived records, members, activity and spaces. It cannot be undone. The Admin PIN and database structure will remain. Ensure you have a backup.',run:async()=>{await request('/api/admin/reset-workspace','POST',{confirmation:'RESET JOBDESK',scope:'all-workspace-data'});localStorage.removeItem('jobdesk-device-user');setData(prev=>prev?{...prev,users:[],spaces:[],jobs:[],activity:[],devices:[],available_months:[],overdue_total:0,overdue_by_space:[],near_deadline_by_space:[],urgent_total:0,soon_total:0}:prev);closeDetails();setSpace('all');setMonth('all');setSettingsTab('general');await load();notify('Jobdesk workspace reset successfully.')}})}}><Icon name="trash"/>Full database reset</button></section>}</div>:settingsTab==='team'?<><section className="settings-intro panel"><div><h2>Team members <span className="counter">{data.users.length}</span></h2><p>Add or remove team members here only. Every Jobdesk remains shared.</p></div>{data.me.role==='Admin'&&<button className="btn primary" onClick={()=>editUser()}><Icon name="plus"/>Add user</button>}</section><div className="team-grid">{data.users.map(u=><section className="panel member" key={u.id}><div className="member-top"><span className="member-avatar">{initials(u.name)}</span><span className={'status '+(u.active?'done':'neutral')}>{u.active?'Active':'Inactive'}</span></div><h2>{u.name}</h2><p>Shared team member</p><div className="member-space"><Icon name="layers"/>{u.role==='Print'?'No linked Jobdesk':data.spaces.find(d=>d.owner_user_id===u.id)?.name||'No linked Jobdesk'}</div><div className="member-footer"><span>{u.role==='Print'?'Print (legacy)':u.role}</span>{data.me.role==='Admin'&&<button className="text-btn" onClick={()=>editUser(u)}>Manage user</button>}</div></section>)}</div><div className="settings-note"><Icon name="team"/><p>Everyone who opens the Jobdesk website can view and edit shared jobs. Only Admin mode (PIN required) can manage members, spaces and permanent deletion.</p></div></>:<><section className="settings-intro panel"><div><h2>Jobdesk spaces <span className="counter">{designerSpaces.length}</span></h2><p>Separate job lists, one shared team workspace.</p></div>{data.me.role==='Admin'&&<button className="btn primary" onClick={()=>{setFormError('');setManageSpaces(true)}}><Icon name="edit"/>Manage spaces</button>}</section><div className="settings-space-grid">{designerSpaces.map((desk,i)=><section className="panel settings-space-card" key={desk.id}><div className="settings-space-top"><span className={'space-avatar color-'+i%4}>{initials(desk.name)}</span><span className="shared-pill">Shared</span></div><h2>{desk.name}’s Jobdesk</h2><p>{data.users.find(u=>u.id===desk.owner_user_id)?.name||'No user linked yet'}</p><div className="settings-space-counts"><span><b>{allJobs.filter(j=>jobSpace(j)===desk.id&&active(j)).length}</b> active</span><span><b>{allJobs.filter(j=>jobSpace(j)===desk.id&&active(j)&&due(j)<0).length}</b> overdue</span></div><button className="btn small" onClick={()=>chooseSpace(desk.id)}>Open Jobdesk</button></section>)}</div></>}</>:tab==='jobs'||currentSpace?table:<div className="overview-clean-table">{table}</div>}<footer className="page-footer ksl-footer"><span><strong>APPLE SPORT SDN BHD</strong><i/>KSL Team Job Management</span><span>Jobdesk · Dates follow Malaysia time (MYT)</span></footer></main></div><QuickDock overviewActive={tab==='overview'} spacesOpen={!!(sidebarOpen||spacePicker)} canEdit={canEdit} onOverview={()=>{setTab('overview');setSidebarOpen(false);setSpacePicker(false)}} onCreate={()=>{if(!canEdit){setFormError('Choose an active team member to add a jobsheet.');setIdentityPicker(true);return}const own=data.spaces.find(s=>s.owner_user_id===data.me.id);newJob(undefined,data.me.role==='Designer'?own:undefined)}} onSpaces={()=>{if(window.matchMedia('(max-width:900px)').matches)setSidebarOpen(true);else setSpacePicker('view')}}/>{identityPicker&&<Modal title="Choose team identity" subtitle="Optional: choose a name for this browser. Everyone can view and edit jobs; Admin mode requires PIN." close={()=>setIdentityPicker(false)}><div className="modal-content identity-content">{formError&&<div className="form-error" role="alert">{formError}</div>}<label className="field"><span>PC / browser label</span><input maxLength={60} value={deviceLabel} onChange={e=>setDeviceLabel(e.target.value)} placeholder="e.g. Studio PC 01"/><small>Give each work PC a nickname so your team can identify it in Settings.</small></label><div className="identity-section-title">SELECT YOUR NAME</div><div className="identity-list">{data.users.filter(u=>u.active).map(u=><button key={u.id} type="button" disabled={busy} className={data.me.id===u.id?'chosen':''} onClick={()=>useDeviceProfile(u.id)}><span className="member-avatar">{initials(u.name)}</span><span><strong>{u.name}</strong><small>{u.role==='Print'?'Print (legacy)':u.role==='Admin'?'Designer / Admin':u.role}</small></span>{data.me.id===u.id?<Icon name="check"/>:<Icon name="chevron"/>}</button>)}{!data.users.some(u=>u.active)&&<p className="dash-empty">No staff profiles yet; the shared Jobdesk is still available.</p>}</div>{data.me.role==='Admin'?<button className="identity-reset admin-lock" type="button" disabled={busy} onClick={lockAdmin}><Icon name="logout"/>Lock Admin mode</button>:<button className="identity-reset admin-entry" type="button" disabled={busy} onClick={()=>{setFormError('');setAdminPin('');setIdentityPicker(false);setAdminUnlock(true)}}><Icon name="settings"/>Enter Admin mode <span className="admin-pin-hint">PIN required</span></button>}<p className="form-hint">The shared Jobdesk is open for viewing and editing; selecting a staff name is optional. Admin PIN protection is unchanged.</p></div><footer className="modal-footer"><button className="btn" onClick={()=>setIdentityPicker(false)}>Close</button></footer></Modal>}{adminUnlock&&<Modal title="Admin mode" subtitle="Enter the six-digit PIN to manage team members and workspace settings." close={()=>{setAdminUnlock(false);setAdminPin('');setFormError('')}}><form className="modal-content admin-pin-form" onSubmit={e=>{e.preventDefault();unlockAdmin()}}>{formError&&<div className="form-error" role="alert">{formError}</div>}<div className="admin-pin-symbol"><Icon name="settings"/></div><label className="field"><span>Admin PIN</span><input autoFocus type="password" inputMode="numeric" autoComplete="off" minLength={6} maxLength={6} pattern="[0-9]{6}" value={adminPin} onChange={e=>setAdminPin(e.target.value.replace(/[^0-9]/g,'').slice(0,6))} placeholder="••••••" aria-label="Six-digit admin PIN" required /></label><p className="form-hint">Protected by a time-limited server session. Five incorrect attempts temporarily lock Admin access.</p><button className="btn primary admin-unlock-btn" type="submit" disabled={busy||adminPin.length!==6}>{busy?'Checking PIN…':'Unlock Admin'}</button></form></Modal>}{spacePicker&&<Modal title="Choose a Jobdesk." subtitle={spacePicker==='add'?'Select whose space this job belongs to.':'Open a shared designer job space.'} close={()=>setSpacePicker(false)}><div className="modal-content space-picker">{designerSpaces.map((s,i)=><button key={s.id} onClick={()=>{if(spacePicker==='view'){chooseSpace(s.id);setSpacePicker(false)}else{setSpace(s.id);newJob(undefined,s)}}}><span className={'space-avatar color-'+i%4}>{initials(s.name)}</span><span>{s.name}<small>{(deskStats.get(s.id)?.active??0)} active jobs</small></span><Icon name="chevron"/></button>)}</div></Modal>}{jobForm&&<Modal title={jobForm==='new'?'Add a job.':'Edit job.'} subtitle="Just the essentials. We’ll take care of the rest." close={()=>setJobForm(null)}><form onSubmit={saveJob}><div className="modal-content"><div className="form-space-context"><Icon name="layers"/>Adding to <b>{formSpace===null?'Shared All Jobs':`${data.spaces.find(s=>s.id===formSpace)?.name||'Shared'}’s Jobdesk`}</b></div>{formError&&<div className="form-error" role="alert">{formError}</div>}<label className="field"><span>Job sheet name <em>*</em></span><input name="name" required maxLength={160} placeholder="Enter job sheet name" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></label><label className="field"><span>Date ordered <em>*</em></span><input name="date_in" type="date" lang="en-GB" required defaultValue={draft.date_in} onChange={e=>setDraft({...draft,date_in:e.target.value})}/></label><label className="field"><span>Delivery due <em>*</em></span><input name="due_date" type="date" lang="en-GB" required defaultValue={draft.due_date} onChange={e=>setDraft({...draft,due_date:e.target.value})}/></label><ArtworkTarget ordered={draft.date_in} delivery={draft.due_date} preview/><p className="form-hint"><Icon name="file"/>Select dates from the calendar. Dates are shown as DD/MM/YYYY across Jobdesk. A reference number is generated automatically.</p></div><footer className="modal-footer"><button className="btn" type="button" onClick={()=>setJobForm(null)}>Cancel</button><button className="btn primary" disabled={busy}>{busy?'Saving…':jobForm==='new'?'Add job':'Save changes'}</button></footer></form></Modal>}{selected&&<Modal wide variant="apple-job" title="Job sheet" close={closeDetails}><div className="modal-content detail apple-job-content"><div className="detail-heading"><h2>{selected.name}</h2><span className={'status '+(selected.status==='Completed'?'done':selected.confirmed_at?'progress':'waiting')}>{status(selected)}</span></div>{formError&&<div className="form-error" role="alert">{formError}</div>}<div className="detail-space-context"><Icon name="layers"/><span>{jobSpace(selected)===null?'Shared All Jobs':`${data.spaces.find(s=>s.id===jobSpace(selected))?.name||'Shared'}’s Jobdesk`}</span><span>Shared · Team can view and update</span></div><JobWorkspaceSummary job={selected}/><ArtworkTarget ordered={selected.date_in} delivery={selected.due_date}/><div className={'sales-record '+(selected.confirmed_at?'confirmed':'')}><span><Icon name={selected.confirmed_at?'check':'clock'}/></span><div><b>{selected.confirmed_at?'Job confirmed. Ready to proceed.':'Awaiting job confirmation.'}</b><p>{selected.confirmed_at?`Recorded by ${selected.confirmed_name||'the team'} · ${time(selected.confirmed_at)}`:'A designer can record confirmation once the order is approved.'}</p></div>{!selected.confirmed_at&&canConfirm&&active(selected)&&<button className="btn primary small" disabled={busy} onClick={()=>mutate('confirm')}>Confirm</button>}</div><section className="workflow-card"><div className="workflow-heading"><h3>File preparation</h3><span>{selected.status==='Deleted'?'In Trash':selected.status==='Cancelled'?'Archived':selected.status==='Completed'?'Completed':selected.confirmed_at?`${workflow.indexOf(stage(selected))+1} of ${workflow.length} stages`:'Confirmation needed'}</span></div><ol>{workflow.map((w,i)=>{const at=selected.status==='Completed'?workflow.length:workflow.indexOf(stage(selected));return <li key={w} className={(i<at?'finished ':i===at?'current ':'')+'progress-color-'+i}>{canSelectStage?<label className="stage-select-row"><input type="radio" name="file-preparation-stage" value={w} checked={chosenStage===w} disabled={busy||!online} onChange={()=>setStageDraft({id:selected.id,version:selected.version,actor:data.me.id,value:w})}/><span>{stageLabel(w)}</span></label>:<><span className="step-marker">{i<at||selected.status==='Completed'?<Icon name="check"/>:i===at?<i/>:null}</span><span>{stageLabel(w)}</span></>}{i===at&&<b>Current</b>}{stageChanged&&chosenStage===w&&<b className="stage-pending">Selected</b>}</li>})}</ol>{active(selected)&&selected.production_status&&<p className="legacy-progress-lock muted">File preparation is locked for this previously handed-over job. Its existing records are preserved.</p>}</section><section className="job-action-area" aria-label="Job actions">
 <div className="job-primary-actions">
  {canSelectStage&&<button type="button" className="btn primary job-next-action" disabled={busy||!online||!stageChanged} onClick={()=>void mutate('select-progress',{status:chosenStage})}><Icon name="check"/><span>Update Progress</span><Icon name="chevron"/></button>}
  {canFinish&&active(selected)&&stage(selected)===workflow.at(-1)&&!stageChanged&&<button type="button" className="btn primary job-next-action" disabled={busy||!online} onClick={()=>mutate('complete')}><Icon name="check"/>Complete<Icon name="chevron"/></button>}
  {canUpdateSelected&&selected.status==='Deleted'&&<button type="button" className="btn primary job-next-action" disabled={busy} onClick={()=>mutate('restore')}><Icon name="refresh"/>Restore job</button>}
  {canFinish&&selected.status==='Completed'&&<button type="button" className="btn job-next-action" disabled={busy} onClick={()=>mutate('reopen')}><Icon name="refresh"/>Reopen job</button>}
 </div>
 <div className="apple-job-tools">
 {canFinish&&active(selected)&&selected.confirmed_at&&workflow.indexOf(stage(selected))>0&&!selected.production_status&&<button type="button" className="btn job-undo-action" disabled={busy||!online} onClick={()=>setConfirmAction({title:'Undo progress?',text:'Return this job to '+stageLabel(workflow[workflow.indexOf(stage(selected))-1])+'. Job activity will be preserved.',run:async()=>{await mutate('undo-progress')}})}><Icon name="undo"/>Undo progress</button>}
 {canUpdateSelected&&active(selected)&&<div className="job-quick-actions">
  {selected.priority==='Urgent'?<button type="button" className="job-priority-switch is-urgent" disabled={busy} onClick={()=>mutate('priority',{priority:'Normal'})} aria-label="Remove manual urgent priority"><Icon name="star"/>Urgent · tap to remove</button>:isUrgent(selected)?<span className="job-auto-urgent"><Icon name="clock"/>Due soon · auto urgent</span>:<button type="button" className="job-priority-switch" disabled={busy} onClick={()=>mutate('priority',{priority:'Urgent'})}><Icon name="star"/>Mark urgent</button>}
 </div>}
 {canUpdateSelected&&(selected.status!=='Deleted'||data.me.role==='Admin')&&<details className="job-more-actions">
  <summary><Icon name="settings"/><span>More actions</span><Icon name="chevron"/></summary>
  <div className="job-secondary-actions">
   {active(selected)&&selected.confirmed_at&&<button type="button" className="btn small" disabled={busy} onClick={()=>setConfirmAction({title:'Cancel confirmation?',text:'This returns the job to Awaiting confirmation and resets its file-preparation progress. Activity history is kept.',run:async()=>{await mutate('unconfirm')}})}>Cancel confirmation</button>}
   {selected.status!=='Deleted'&&<button type="button" className="btn danger small" disabled={busy} onClick={()=>setConfirmAction({title:'Move job to Trash?',text:'The job leaves the active list. You can restore it from the Trash tab.',run:async()=>{await mutate('delete')}})}><Icon name="trash"/>Move to Trash</button>}
   {data.me.role==='Admin'&&['Deleted','Cancelled'].includes(selected.status)&&<button type="button" className="btn danger small" disabled={busy} onClick={()=>{setFormError('');setConfirmAction({title:'Permanently delete job?',text:`“${selected.name}” and its activity will be permanently removed from the system. External artwork and print-file URLs will no longer be listed, but files on external storage are not deleted. This cannot be undone.`,run:async()=>permanentDelete(selected)})}}>Delete permanently</button>}
  </div>
 </details>}
 </div>
 </section><details className="apple-job-activity"><summary className="history-heading"><h3>Job activity</h3><span>{history.length} updates</span><Icon name="chevron"/></summary><div className="history-list">{history.length?history.map(a=><div className="history-item" key={a.id}><span className="history-dot"/><div><p>{a.action}</p><small>{a.user_name} · {time(a.created_at)}</small></div></div>):<p className="muted">Updates and sales confirmation will appear here.</p>}</div><form className="note-form" onSubmit={e=>{e.preventDefault();mutate('comment',{message:note})}}><input aria-label="Add a job note" maxLength={2000} placeholder="Add a quick note…" required value={note} onChange={e=>setNote(e.target.value)}/><button className="btn small" disabled={busy||!note.trim()}>Add note</button></form></details></div><footer className="modal-footer"><button className="btn" onClick={closeDetails}>Close</button>{canUpdateSelected&&active(selected)&&<button className="btn" onClick={()=>newJob(selected)}><Icon name="edit"/>Edit job</button>}</footer></Modal>}{teamForm&&<Modal title={teamForm==='new'?'Add a team member.':'Manage team member.'} subtitle="Manage design team members. Everyone shares this workspace." close={()=>setTeamForm(null)}><form onSubmit={saveUser}><div className="modal-content">{formError&&<div className="form-error" role="alert">{formError}</div>}<label className="field"><span>{teamForm==='new'?'Member names':'Name'}</span>{teamForm==='new'?<><textarea required maxLength={2200} rows={4} placeholder={'Enter one member per line'} value={person.name} onChange={e=>setPerson({...person,name:e.target.value})}/><small>One name per line or separated by commas. Up to 20 members.</small></>:<input required maxLength={100} value={person.name} onChange={e=>setPerson({...person,name:e.target.value})}/>} </label><label className="field"><span>Role</span><select value={person.role} onChange={e=>setPerson({...person,role:e.target.value})}>{(teamForm!=='new'&&teamForm.role==='Admin'?['Admin']:teamForm!=='new'&&teamForm.role==='Print'?['Designer','Print']:['Designer']).map(r=><option key={r} value={r}>{r==='Print'?'Print (legacy)':r}</option>)}</select></label>{person.role!=='Print'&&<label className="field"><span>Jobdesk space</span><select value={person.space_id} onChange={e=>setPerson({...person,space_id:e.target.value})}><option value="">{teamForm==='new'?'Create a Jobdesk automatically':'No linked space'}</option>{data.spaces.filter(s=>!s.owner_user_id||teamForm!=='new'&&s.owner_user_id===teamForm.id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}{teamForm!=='new'&&<div className="member-active-control"><PillToggle label="Member is active" pressed={person.active} onChange={value=>setPerson(prev=>({...prev,active:value}))}/></div>}<p className="form-hint">Names organise the shared Jobdesks. No login, registration, or individual account is needed.</p></div><footer className="modal-footer">{teamForm!=='new'&&teamForm.id!==data.me.id&&<button type="button" className="btn danger" onClick={()=>{const id=teamForm.id;setConfirmAction({title:'Delete this user?',text:'Their member profile is removed. Existing jobs and activity history remain available to the team.',run:async()=>{
  const result=await request('/api/users/'+id+'/delete','POST',{});
  const archived=new Set(result.archived_space_ids||[]);
  // Remove the member and archived desk immediately; a slow refresh must not leave a ghost sidebar entry.
  setData(prev=>prev?{...prev,users:prev.users.filter(u=>u.id!==id),spaces:prev.spaces.filter(d=>!archived.has(d.id)&&d.owner_user_id!==id)}:prev);
  if(space!=='all'&&archived.has(space)){setSpace('all');setTab('overview')}
  setTeamForm(null);
  const synced=await load();
  notify(synced?'User removed; their Jobdesk is archived.':'User removed; refresh pending.');
 }})}}>Delete user</button>}<button type="button" className="btn" onClick={()=>setTeamForm(null)}>Cancel</button><button className="btn primary" disabled={busy}>{busy?'Saving…':teamForm==='new'?'Add members':'Save user'}</button></footer></form></Modal>}{manageSpaces&&<Modal title="Manage Jobdesk spaces" subtitle="Add, rename, or remove a shared designer space." close={()=>setManageSpaces(false)}><div className="modal-content">{formError&&<div className="form-error">{formError}</div>}{designerSpaces.map(desk=><form className="space-edit-row" key={desk.id} onSubmit={async e=>{e.preventDefault();const name=String(new FormData(e.currentTarget).get('name')||'');try{{await request('/api/spaces/'+desk.id,'PATCH',{name});await load()}notify('Space renamed')}catch(e){setFormError((e as Error).message)}}}><input name="name" aria-label={'Space name '+desk.name} defaultValue={desk.name} required maxLength={100}/><button className="btn small">Save</button><button type="button" className="btn danger small" onClick={()=>setConfirmAction({title:'Remove '+desk.name+'’s space?',text:'Its jobs remain in All jobs as unassigned work. Job records and history will be kept.',run:async()=>{{await request('/api/spaces/'+desk.id+'/delete','POST',{});await load()}if(space===desk.id)setSpace('all');notify('Space removed')}})}>Remove</button></form>)}<form className="space-edit-row add-space-row" onSubmit={async e=>{e.preventDefault();try{{await request('/api/spaces','POST',{name:spaceName});await load()}setSpaceName('');notify('Jobdesk space added')}catch(e){setFormError((e as Error).message)}}}><input aria-label="New space name" placeholder="New designer’s name" value={spaceName} onChange={e=>setSpaceName(e.target.value)} required maxLength={100}/><button className="btn primary small">Add space</button></form></div></Modal>}{confirmAction&&<Modal title={confirmAction.title} close={()=>setConfirmAction(null)}><div className="modal-content"><p className="action-explanation">{confirmAction.text}</p>{formError&&<div className="form-error">{formError}</div>}</div><footer className="modal-footer"><button className="btn" onClick={()=>setConfirmAction(null)}>Keep unchanged</button><button className={'btn '+(confirmAction.title.startsWith('Permanently')?'danger':'primary')} disabled={busy} onClick={async()=>{setBusy(true);try{await confirmAction.run();setConfirmAction(null)}catch(e){setFormError((e as Error).message)}finally{setBusy(false)}}}>{confirmAction.title.startsWith('Permanently')?(confirmAction.title.includes('clear')?'Clear Trash permanently':'Delete permanently'):'Confirm'}</button></footer></Modal>}{utility&&<Modal wide title={utility==='search'?'Search workspace':'Notifications'} subtitle={utility==='search'?'All months · Shared workspace':'Job reminders & team updates'} close={()=>setUtility(null)}><div className="modal-content v30-utility">{utility==='search'&&<><label className="search-field v30-global-search"><Icon name="search"/><input autoFocus aria-label="Search all workspace jobs" placeholder="Search jobs, designers, stages…" value={globalQuery} onChange={e=>setGlobalQuery(e.target.value)}/></label><div className="v30-command-list">{[{label:'Create new job',icon:'plus',run:()=>newJob()},{label:'View overdue jobs',icon:'clock',run:()=>{chooseSpace('all');metric('overdue')}},{label:'Open Trash',icon:'trash',run:()=>{chooseSpace('all');setMonth('all');setFilter('deleted');setTab('jobs')}}].map(cmd=><button type="button" key={cmd.label} onClick={()=>{setUtility(null);cmd.run()}}><Icon name={cmd.icon}/>{cmd.label}<Icon name="chevron"/></button>)}</div></>}{globalLoading?<p className="muted" role="status">Loading workspace records…</p>:globalError?<p className="form-error" role="alert">{globalError}</p>:globalData&&<>{utility==='search'?<div className="v30-utility-list"><h3>{globalQuery.trim()?'Matching jobs':'Upcoming jobs'}</h3>{searchResults.slice(0,searchLimit).map(j=><button key={j.id} onClick={()=>{setUtility(null);void open(j)}}><Icon name="file"/><span><b>{j.name}</b><small>{globalData.spaces.find(s=>s.id===jobSpace(j))?.name||'Unassigned'} · {date(j.due_date)} · {status(j)}</small></span><Icon name="chevron"/></button>)}{!searchResults.length&&<p className="muted">No matching jobs.</p>}{searchResults.length>searchLimit&&<button type="button" onClick={()=>setSearchLimit(n=>n+30)}>Show more ({searchResults.length-searchLimit} remaining)</button>}</div>:<><NotificationContent data={globalData} filter={notificationFilter} setFilter={setNotificationFilter} reads={reads} openJob={j=>{setUtility(null);void open(j)}}/></>}</>}</div></Modal>}{!online&&<div className="v23-connection-banner" role="status"><Icon name="alert"/><span>Offline — Jobs remain visible, but updates cannot be saved. Reconnect and retry.</span><button type="button" className="text-btn" onClick={()=>void load()}>Retry sync</button></div>}<JobSaveFeedback value={saveFeedback} onDismiss={()=>{setSaveFeedback(null);setUndoToken(null)}} onUndo={undoToken&&online&&!busy&&undoToken.actor===data.me.id?()=>void undoRecent():undefined}/>{syncWarning&&<div className="sync-warning" role="status"><Icon name="alert"/><span>{syncWarning}</span><button type="button" onClick={()=>load()} aria-label="Retry refresh"><Icon name="refresh"/></button></div>}{notice&&<div className="toast" role="status"><Icon name="check"/>{notice}</div>}</>
}
