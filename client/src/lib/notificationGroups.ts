import type { MonitoringAlertEvent } from '../api/types';
import { rejectionBroker, rejectionSecurity, rejectionSide, rejectionValue } from './rejectionOrders';
import { monitoringRejectionReason } from './monitoringEvent';

export function monitoringIssueKey(event:MonitoringAlertEvent):string {
 const rows=event.newRows?.length?event.newRows:event.rowPreview?[event.rowPreview]:[];
 const combinations=rows.map(row=>[rejectionBroker(row)||event.b2bBroker||'',rejectionSecurity(row),rejectionSide(row),rejectionValue(row,['marketid','market','marketname']),rejectionValue(row,['rejectreason','rejectionreason','rejecttext','reason','tag58','text'])||event.rejectionReason||'']);
 return JSON.stringify([event.cardId,event.priority??'standard',...[...new Set(combinations.map(row=>JSON.stringify(row)))].sort(),combinations.length?'':monitoringRejectionReason(event)]);
}
export function groupMonitoringEvents(events:readonly MonitoringAlertEvent[]) {
 const groups=new Map<string,{key:string;events:MonitoringAlertEvent[];latest:MonitoringAlertEvent;rows:number;critical:boolean}>();
 for(const event of events){
  const key=monitoringIssueKey(event),group=groups.get(key)??{key,events:[],latest:event,rows:0,critical:false};
  group.events.push(event);group.rows+=event.newRowCount;group.critical ||=event.severity==='critical'||event.priority==='star';
  if(event.createdAtUtc>=group.latest.createdAtUtc)group.latest=event;
  groups.set(key,group);
 }
 return [...groups.values()].sort((a,b)=>Number(b.critical)-Number(a.critical)||b.latest.createdAtUtc.localeCompare(a.latest.createdAtUtc));
}
export interface NotificationReceipt {at:number;rows:number;critical:boolean;fingerprint?:string}
export function shouldNotifyIssue(previous:NotificationReceipt|undefined,rows:number,critical:boolean,now:number):boolean {
 return !previous || (critical&&!previous.critical) || rows>=previous.rows+Math.max(5,Math.ceil(previous.rows*.5)) || now-previous.at>=60000;
}
