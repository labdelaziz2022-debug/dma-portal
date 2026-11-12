import type { MonitoringCardSnapshot } from '../api/types';
import { MonitoringCardTable, isRejectionCard } from './MonitoringCardTable';
import { MonitoringColumnEditor, useMonitoringColumns } from './MonitoringViewControls';

export function compactDefaults(columns: readonly string[], rejection: boolean): string[] {
  if (!rejection) return columns.slice(0, 4);
  const find = (pattern:RegExp) => columns.find(key => pattern.test(key.replace(/[^a-z0-9]/gi,'')));
  const preferred = ['__age',find(/clientcode|requestaccountcode|accountcode|nin/i),find(/bloomberg|securitycode|symbol/i),find(/reject|reason|tag58|^text$/i)].filter((key):key is string => !!key);
  return [...new Set([...preferred,...columns])].slice(0,4);
}
export function CompactCardResults({card,rows,userId,ordersBasePath='/orders'}:{card:MonitoringCardSnapshot;rows:Record<string,unknown>[];userId?:string|number;ordersBasePath?:string}) {
  const rejection = isRejectionCard(card);
  const keys = rejection ? ['__age',...card.columns] : card.columns;
  const view = useMonitoringColumns(keys,userId,`compact:${card.id}`,compactDefaults(keys,rejection));
  const visible = view.visible.map(column=>column.key==='__age'?{...column,label:column.label==='__age'?'Age':column.label}:column);
  return <>
    <div className="compact-column-control" onClick={event=>event.stopPropagation()} onKeyDown={event=>event.stopPropagation()}>
      <MonitoringColumnEditor view={view} compact/>
    </div>
    <MonitoringCardTable card={card} rows={rows} columns={visible} previewLimit={6} compact ordersBasePath={ordersBasePath}/>
  </>;
}
