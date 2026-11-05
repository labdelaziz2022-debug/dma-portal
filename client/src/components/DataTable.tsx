import {BrokerParentCaption} from './BrokerParentCaption';
import { Fragment, useMemo, useState, useEffect, type ReactNode } from "react";
import {downloadCsv} from '../lib/format';
import {escapeCsvCell} from '../lib/csv';
import {TableText} from './TableText';

export interface ColumnDef<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  sortAccessor?: (row: T) => string | number;
  align?: "left" | "right";
  monospace?: boolean;
  filter?: ReactNode;
  exportAccessor?: (row:T)=>string|number|null|undefined;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  showBrokerParents?:boolean;
  onRowClick?: (row: T) => void;
  expandedRowId?: string | null;
  renderExpandedRow?: (row: T) => ReactNode;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  caption?: string;
  sorting?: { key: string; direction: SortDir };
  onSortChange?: (key: string, direction: SortDir) => void;
  onExportAll?: (columnKeys:string[])=>void|Promise<void>;
}

type SortDir = "asc" | "desc";

/** Generic dense data table with page-local sorting, optional column filters,
 * sticky headers, row selection and expandable detail. */
export function DataTable<T>({
  columns,
  rows,
  getRowId,
  showBrokerParents=true,
  onRowClick,
  expandedRowId,
  renderExpandedRow,
  selectable,
  selectedIds,
  onToggleSelect,
  caption,
  sorting,
  onSortChange,
  onExportAll,
}: DataTableProps<T>) {
  const [localSortKey, setSortKey] = useState<string | null>(null);
  const [localSortDir, setSortDir] = useState<SortDir>("asc");
  const sortKey = sorting?.key ?? localSortKey;
  const sortDir = sorting?.direction ?? localSortDir;
  const hasColumnFilters = columns.some((column) => column.filter !== undefined);

  const layoutKey = `dma.ui.table:${caption ?? columns.map(c=>c.key).join(',')}`;
  const [layouts,setLayouts]=useState<Record<string,Record<string,number>>>({});
  const [pinned,setPinned]=useState(false);
  const [filtersVisible,setFiltersVisible]=useState(true);
  const [hiddenColumns,setHiddenColumns]=useState<string[]>([]);
  const [columnOrder,setColumnOrder]=useState<string[]>([]);
  const [density,setDensity]=useState<'compact'|'standard'|'comfortable'>('standard');
  useEffect(()=>{try{const saved:unknown=JSON.parse(localStorage.getItem(layoutKey)??'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved)){const widths=Object.fromEntries(Object.entries(saved).filter(([,width])=>typeof width==='number'&&width>=100&&width<=600));setLayouts(current=>({...current,[layoutKey]:widths}));}}catch{/* Use natural column widths. */}},[layoutKey]);
  const widths=layouts[layoutKey]??{};
  function resize(key:string,width:number){const next={...widths,[key]:width};setLayouts(current=>({...current,[layoutKey]:next}));try{localStorage.setItem(layoutKey,JSON.stringify(next));}catch{/* Keep this session's layout. */}}
  const preferencesKey=`${layoutKey}:preferences`;
  useEffect(()=>{try{const value=JSON.parse(localStorage.getItem(preferencesKey)??'{}') as {hidden?:unknown;order?:unknown;density?:unknown};setHiddenColumns(Array.isArray(value.hidden)?value.hidden.filter(item=>typeof item==='string'):[]);setColumnOrder(Array.isArray(value.order)?value.order.filter(item=>typeof item==='string'):[]);if(['compact','standard','comfortable'].includes(String(value.density)))setDensity(value.density as typeof density);}catch{/* Use the shared defaults. */}},[preferencesKey]);
  function savePreferences(hidden:string[],order:string[],nextDensity= density){setHiddenColumns(hidden);setColumnOrder(order);setDensity(nextDensity);try{localStorage.setItem(preferencesKey,JSON.stringify({hidden,order,density:nextDensity}));}catch{/* Keep preferences for this session. */}}
  const orderedColumns=useMemo(()=>{const rank=new Map(columnOrder.map((key,index)=>[key,index]));return [...columns].sort((a,b)=>(rank.get(a.key)??9999)-(rank.get(b.key)??9999));},[columns,columnOrder]);
  const visibleColumns=orderedColumns.filter(column=>!hiddenColumns.includes(column.key));
  function moveColumn(key:string,direction:-1|1){const order=orderedColumns.map(column=>column.key),index=order.indexOf(key),target=index+direction;if(target<0||target>=order.length)return;[order[index],order[target]]=[order[target],order[index]];savePreferences(hiddenColumns,order);}
  function exportRows(scope:'loaded'|'selected'){const source=scope==='selected'?rows.filter(row=>selectedIds?.has(getRowId(row))):rows;const body=[visibleColumns.map(column=>escapeCsvCell(column.label)).join(','),...source.map(row=>visibleColumns.map(column=>{const value=column.exportAccessor?.(row)??column.sortAccessor?.(row);if(value!==undefined&&value!==null)return escapeCsvCell(value);const rendered=column.render(row);return escapeCsvCell(typeof rendered==='string'||typeof rendered==='number'?rendered:'');}).join(','))].join('\r\n');downloadCsv(`${(caption??'results').toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${scope}-${Date.now()}.csv`,body);}
  const sortedRows = useMemo(() => {
    if (onSortChange || !sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortAccessor) return rows;
    const accessor = col.sortAccessor;
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = accessor(a);
      const bv = accessor(b);
      if (av === bv) return 0;
      const result = av > bv ? 1 : -1;
      return sortDir === "asc" ? result : -result;
    });
    return copy;
  }, [rows, sortKey, sortDir, columns, onSortChange]);

  function handleSort(col: ColumnDef<T>) {
    if (!col.sortAccessor) return;
    if (onSortChange) {
      onSortChange(col.key, sortKey === col.key && sortDir === "asc" ? "desc" : "asc");
      return;
    }
    if (sortKey === col.key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(col.key);
      setSortDir("asc");
    }
  }

  return (
    <div className={`workspace-table-panel workspace-table-panel--${density}${pinned ? " workspace-table-panel--pinned" : ""}`}>
      <div className="workspace-table-toolbar"><strong>{caption??'Results'}</strong><div><span aria-live="polite">{rows.length.toLocaleString()} rows shown</span>{sortKey&&<span>Sorted by {columns.find(column=>column.key===sortKey)?.label??sortKey} · {sortDir==='asc'?'ascending':'descending'} · {onSortChange?'All matching results':'Loaded rows'}</span>}{selectable&&<span>{rows.filter(row=>selectedIds?.has(getRowId(row))).length} selected</span>}</div></div>
      <div className="portal-table-tools">
        {hasColumnFilters&&<button type="button" className="btn btn--ghost" aria-pressed={filtersVisible} onClick={()=>setFiltersVisible(value=>!value)}>{filtersVisible?'Hide column filters':'Column filters'}</button>}
        <button type="button" className="btn btn--ghost" aria-pressed={pinned} onClick={()=>setPinned(value=>!value)}>Pin first column</button>
        <details className="portal-column-widths portal-table-customize"><summary className="btn btn--ghost">Customize table</summary><div><label>Row density<select value={density} onChange={event=>savePreferences(hiddenColumns,columnOrder,event.target.value as typeof density)}><option value="compact">Compact</option><option value="standard">Standard</option><option value="comfortable">Comfortable</option></select></label>{orderedColumns.map((column,index)=><section key={column.key}><label><input type="checkbox" checked={!hiddenColumns.includes(column.key)} disabled={!hiddenColumns.includes(column.key)&&visibleColumns.length===1} onChange={event=>savePreferences(event.target.checked?hiddenColumns.filter(key=>key!==column.key):[...hiddenColumns,column.key],columnOrder)}/><span>{column.label}</span></label><button type="button" aria-label={`Move ${column.label} left`} disabled={!index} onClick={()=>moveColumn(column.key,-1)}>←</button><button type="button" aria-label={`Move ${column.label} right`} disabled={index===orderedColumns.length-1} onClick={()=>moveColumn(column.key,1)}>→</button><input type="range" aria-label={`${column.label} width`} min={100} max={600} step={10} value={widths[column.key]??180} onChange={event=>resize(column.key,Number(event.target.value))}/></section>)}<button type="button" className="btn btn--secondary" onClick={()=>{setLayouts(current=>({...current,[layoutKey]:{}}));savePreferences([],[],'standard');try{localStorage.removeItem(layoutKey);}catch{/* Reset session state. */}}}>Reset table</button></div></details>
        <details className="portal-table-export"><summary className="btn btn--ghost">Export</summary><div><button type="button" onClick={()=>exportRows('loaded')}>Loaded rows · visible columns</button>{selectable&&<button type="button" disabled={!selectedIds?.size} onClick={()=>exportRows('selected')}>Selected rows · visible columns</button>}{onExportAll&&<button type="button" onClick={()=>void onExportAll(visibleColumns.map(column=>column.key))}>All filtered data · visible columns</button>}</div></details>
      </div>
    <div className="data-table-scroll" role="region" aria-label={caption??'Results table'} tabIndex={0}>
      <table className="data-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <colgroup>{selectable&&<col style={{width:44}}/>}{visibleColumns.map(column=><col key={column.key} style={widths[column.key]?{width:widths[column.key],minWidth:widths[column.key]}:undefined}/>)}</colgroup>
        <thead>
          <tr>
            {selectable && (
              <th className="data-table__select-col" scope="col">
                <span className="sr-only">Select</span>
              </th>
            )}
            {visibleColumns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={
                  sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                }
                className={col.align === "right" ? "data-table__th--right" : undefined}
                style={widths[col.key]?{minWidth:widths[col.key]}:undefined}
              >
                {col.sortAccessor ? (
                  <button
                    type="button"
                    className="data-table__sort-btn"
                    onClick={() => handleSort(col)}
                  >
                    {col.label}
                    <span className="data-table__sort-icon" aria-hidden="true">
                      {sortKey === col.key ? (sortDir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                ) : (
                  col.label
                )}
              </th>
            ))}
          </tr>
          {hasColumnFilters && (
            <tr className="data-table__filter-row" hidden={!filtersVisible}>
              {selectable && <th className="data-table__select-col" scope="col" />}
              {visibleColumns.map((col) => (
                <th
                  key={col.key}
                  className={col.align === "right" ? "data-table__th--right" : undefined}
                >
                  {col.filter}
                </th>
              ))}
            </tr>
          )}
        </thead>
        <tbody>
          {rows.length===0&&<tr><td colSpan={visibleColumns.length+(selectable?1:0)}><div className="portal-table-empty" role="status"><strong>No matching rows</strong><span>Adjust the search or clear a filter. Your controls remain available above.</span></div></td></tr>}
          {sortedRows.map((row) => {
            const id = getRowId(row);
            const isExpanded = expandedRowId === id;
            return (
              <Fragment key={id}>
                <tr
                  className={onRowClick ? "data-table__row--clickable" : undefined}
                  onClick={onRowClick ? event => {if(!(event.target as HTMLElement).closest('button,a,input,select,textarea,label,summary,details,[role="button"],[role="link"]'))onRowClick(row);} : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.target===e.currentTarget&&(e.key === "Enter" || e.key === " ")) {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        }
                      : undefined
                  }
                  aria-expanded={renderExpandedRow ? isExpanded : undefined}
                >
                  {selectable && (
                    <td className="data-table__select-col">
                      <input
                        type="checkbox"
                        aria-label={`Select row ${id}`}
                        checked={selectedIds?.has(id) ?? false}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => onToggleSelect?.(id)}
                      />
                    </td>
                  )}
                  {visibleColumns.map((col) => (
                    <td
                      key={col.key}
                      className={[
                        col.align === "right" ? "data-table__td--right" : "",
                        col.monospace ? "mono" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {(()=>{const content=col.render(row);const brokerColumn=/^(broker|b2bbroker|b2bbrokercode|rawb2brokercode|brokercode)$/i.test(col.key.replace(/[^a-z0-9]/gi,''));return <>{typeof content==='string'?<TableText value={content}/>:content}{showBrokerParents&&brokerColumn&&typeof content==='string'&&<BrokerParentCaption code={content}/>}</>;})()}
                    </td>
                  ))}
                </tr>
                {renderExpandedRow && isExpanded && (
                  <tr className="data-table__expanded-row">
                    <td colSpan={visibleColumns.length + (selectable ? 1 : 0)}>
                      {renderExpandedRow(row)}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
    </div>
  );
}
