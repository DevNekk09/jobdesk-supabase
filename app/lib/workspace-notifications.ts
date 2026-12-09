import type {Job} from './workspace-types';
import {due} from './dates';
export const liveDeadline=(j:Job)=>!['Deleted','Cancelled','Completed'].includes(j.status);
export function notificationJobs(jobs:Job[]){return jobs.filter(j=>liveDeadline(j)&&due(j)<=3).sort((a,b)=>a.due_date.localeCompare(b.due_date))}
