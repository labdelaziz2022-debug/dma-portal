import {useQuery} from '@tanstack/react-query';
import {useId} from 'react';
import { OrderColumnLookup, columnTextMatches, type ColumnTextFilter } from './OrderColumnLookup';
import {TableColumnManager} from './TableColumnManager';
import {moveTableColumn} from '../lib/tableColumnOrder';
import './DataTable.css';
import {tableSearchText} from '../lib/tableSearchText';
import {BrokerParentCaption} from './BrokerParentCaption';
import { Fragment, useMemo, useState, useEffect, useRef, type ReactNode } from "react";
import { createColumnHelper, getCoreRowModel, getSortedRowModel, useReactTable, type SortingState } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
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
  pin?: "right";
  exportAccessor?: (row:T)=>string|number|null|undefined;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  rows: T[];
  filterRows?: T[];
  remoteRows?: {key:unknown;load:(signal:AbortSignal)=>Promise<T[]>};
  globalSearch?: {text:string;column:string;change:(text:string,column:string)=>void};
  additionalSearch?: string;
  emptyStatus?:string;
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
  embedded?: boolean;
  defaultFiltersVisible?:boolean;
  filtersAboveHeaders?: boolean;
  alwaysShowColumnFilters?: boolean;
  exportMenu?: ReactNode;
  fullscreenActions?: (clearSearch:()=>void)=>ReactNode;
  defaultDensity?:'compact'|'standard'|'comfortable';
  rowClassName?: (row:T)=>string|undefined;
}

type SortDir = "asc" | "desc";
type TableView = {name:string;hidden:string[];order:string[];density:'compact'|'standard'|'comfortable';pinned:boolean;filtersVisible:boolean;widths:Record<string,number>};

/** Generic dense data table with page-local sorting, optional column filters,
 * sticky headers, row selection and expandable detail. */
export function DataTable<T>({
  columns,
  rows,filterRows,remoteRows,globalSearch,additionalSearch,emptyStatus,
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
  embedded=false,
  defaultFiltersVisible=true,
  filtersAboveHeaders=false,
  alwaysShowColumnFilters=true,
  exportMenu, fullscreenActions,
  defaultDensity='comfortable',
  rowClassName,
}: DataTableProps<T>) {
  const panelRef=useRef<HTMLDivElement>(null);
  const fullscreenButton=useRef<HTMLButtonElement>(null);
  const restoreFullscreenFocus=useRef(true);
  const [fullscreen,setFullscreen]=useState(false);
  const [fullscreenError,setFullscreenError]=useState('');
  const [localSearch,setLocalSearch]=useState('');
  const [localColumn,setLocalColumn]=useState('');
  const tableSearch=globalSearch?.text??localSearch;
  const searchColumn=globalSearch?.column??localColumn;
  const setTableSearch=(value:string)=>globalSearch?globalSearch.change(value,searchColumn):setLocalSearch(value);
  const setSearchColumn=(value:string)=>globalSearch?globalSearch.change(tableSearch,value):setLocalColumn(value);
  const [lookupStarted,setLookupStarted]=useState(false);
  const tableId=useId();
  useEffect(()=>{
    let wasActive=false;
    const changed=()=>{const active=document.fullscreenElement===panelRef.current;setFullscreen(active);if(wasActive&&!active&&restoreFullscreenFocus.current)fullscreenButton.current?.focus();wasActive=active;};
    document.addEventListener('fullscreenchange',changed);
    return()=>document.removeEventListener('fullscreenchange',changed);
  },[]);
  async function toggleFullscreen(){
    setFullscreenError('');restoreFullscreenFocus.current=true;
    try{if(document.fullscreenElement===panelRef.current)await document.exitFullscreen();else await panelRef.current?.requestFullscreen();}
    catch{setFullscreenError('Fullscreen is unavailable in this browser.');}
  }
  const [localSortKey, setSortKey] = useState<string | null>(null);
  const [localSortDir, setSortDir] = useState<SortDir>("asc");
  const sortKey = sorting?.key ?? localSortKey;
  const sortDir = sorting?.direction ?? localSortDir;
  const hasColumnFilters = columns.some(column => column.filter !== undefined || !/^(actions?|manage|edit|mute)$/i.test(column.key));
  const [columnValues, setColumnValues] = useState<Record<string, string[]>>({});
  const [columnTexts, setColumnTexts] = useState<Record<string, ColumnTextFilter>>({});

  const layoutKey = `dma.ui.table:${caption ?? columns.map(c=>c.key).join(',')}`;
  const [layouts,setLayouts]=useState<Record<string,Record<string,number>>>({});
  const [pinned,setPinned]=useState(false);
  const [filtersVisible,setFiltersVisible]=useState(defaultFiltersVisible);
  const [hiddenColumns,setHiddenColumns]=useState<string[]>([]);
  const [columnOrder,setColumnOrder]=useState<string[]>([]);
  const density='compact' as const;
  const draggedHeader=useRef<string|null>(null);
  const [columnAnnouncement,setColumnAnnouncement]=useState('');
  const [viewName,setViewName]=useState('');
  const [savedTableViews,setSavedTableViews]=useState<TableView[]>([]);
  const scrollRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{try{const saved:unknown=JSON.parse(localStorage.getItem(layoutKey)??'{}');if(saved&&typeof saved==='object'&&!Array.isArray(saved)){const widths=Object.fromEntries(Object.entries(saved).filter(([,width])=>typeof width==='number'&&width>=100&&width<=600));setLayouts(current=>({...current,[layoutKey]:widths}));}}catch{/* Use natural column widths. */}},[layoutKey]);
  const widths=layouts[layoutKey]??{};
  function resize(key:string,width:number){const next={...widths,[key]:Math.max(100,Math.min(600,width))};setLayouts(current=>({...current,[layoutKey]:next}));try{localStorage.setItem(layoutKey,JSON.stringify(next));}catch{/* Keep this session's layout. */}}
  function measuredWidths() {
    const headers=scrollRef.current?.querySelectorAll<HTMLTableCellElement>('th[data-column-key]');
    return Object.fromEntries(Array.from(headers??[]).map(header=>[header.dataset.columnKey!,Math.max(100,Math.min(600,Math.round(header.getBoundingClientRect().width)))]));
  }
  function commitWidths(next:Record<string,number>) {
    setLayouts(current=>({...current,[layoutKey]:next}));
    try{localStorage.setItem(layoutKey,JSON.stringify(next));}catch{/* Keep widths in this session. */}
  }
  function fittedWidth(key:string) {
    const table=scrollRef.current?.querySelector('table');if(!table)return 180;
    const index=visibleColumns.findIndex(column=>column.key===key)+(selectable?1:0);
    let width=100;const context=document.createElement('canvas').getContext('2d');if(!context)return 180;
    for(const row of Array.from(table.rows).slice(0,101)){
      const cell=row.cells[index];if(!cell||cell.colSpan!==1)continue;
      context.font=getComputedStyle(cell).font;
      const text=(cell.querySelector('.data-table__header-label')?.textContent??cell.textContent??'').trim();
      width=Math.max(width,...text.split('\n').map(line=>context.measureText(line).width+44));
    }
    return Math.min(600,Math.ceil(width));
  }
  function fitColumn(key:string){commitWidths({...measuredWidths(),[key]:fittedWidth(key)});}
  function fitAllColumns(){commitWidths(Object.fromEntries(visibleColumns.map(column=>[column.key,fittedWidth(column.key)])));}
  function startResize(event:React.PointerEvent<HTMLButtonElement>,key:string) {
    if(event.button!==0)return;
    event.preventDefault();event.stopPropagation();
    const handle=event.currentTarget,table=handle.closest('table')!;
    const next=measuredWidths(),start=event.clientX,initial=next[key]??180;
    const cols=Array.from(table.querySelectorAll('colgroup col'));
    const offset=selectable?1:0;
    const oldLayout=table.style.tableLayout,oldWidth=table.style.width,oldMinWidth=table.style.minWidth;
    const oldCols=cols.map(col=>col.getAttribute('style'));
    const apply=()=>{
      visibleColumns.forEach((column,i)=>{(cols[i+offset] as HTMLElement).style.width=`${next[column.key]}px`;});
      table.style.tableLayout='fixed';table.style.width=`${Object.values(next).reduce((sum,width)=>sum+width,selectable?44:0)}px`;table.style.minWidth=table.style.width;
    };
    apply();handle.setPointerCapture(event.pointerId);handle.dataset.resizing='true';
    const move=(moveEvent:PointerEvent)=>{next[key]=Math.max(100,Math.min(600,Math.round(initial+moveEvent.clientX-start)));apply();};
    const finish=(finishEvent:PointerEvent)=>{
      handle.removeEventListener('pointermove',move);handle.removeEventListener('pointerup',finish);handle.removeEventListener('pointercancel',finish);handle.removeEventListener('lostpointercapture',finish);
      delete handle.dataset.resizing;
      table.style.tableLayout=oldLayout;table.style.width=oldWidth;table.style.minWidth=oldMinWidth;
      cols.forEach((col,i)=>{if(oldCols[i]===null)col.removeAttribute('style');else col.setAttribute('style',oldCols[i]!);});
      if(finishEvent.type!=='pointercancel')commitWidths(next);
    };
    handle.addEventListener('pointermove',move);handle.addEventListener('pointerup',finish);handle.addEventListener('pointercancel',finish);handle.addEventListener('lostpointercapture',finish);
  }
  const preferencesKey=`${layoutKey}:preferences`;
  const viewsKey=`${layoutKey}:views`;
  useEffect(()=>{try{const value=JSON.parse(localStorage.getItem(preferencesKey)??'{}') as {hidden?:unknown;order?:unknown;density?:unknown;pinned?:unknown;filtersVisible?:unknown};setHiddenColumns(Array.isArray(value.hidden)?value.hidden.filter(item=>typeof item==='string'):[]);setColumnOrder(Array.isArray(value.order)?value.order.filter(item=>typeof item==='string'):[]);if(typeof value.pinned==='boolean')setPinned(value.pinned);if(typeof value.filtersVisible==='boolean')setFiltersVisible(value.filtersVisible);}catch{/* Use the shared defaults. */}},[preferencesKey]);
  function savePreferences(hidden:string[],order:string[],nextDensity:TableView['density']=density,nextPinned=pinned,nextFiltersVisible=filtersVisible){setHiddenColumns(hidden);setColumnOrder(order);setPinned(nextPinned);setFiltersVisible(nextFiltersVisible);try{localStorage.setItem(preferencesKey,JSON.stringify({hidden,order,density:nextDensity,pinned:nextPinned,filtersVisible:nextFiltersVisible}));}catch{/* Keep preferences for this session. */}}
  useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem(viewsKey)??'[]') as unknown;if(Array.isArray(saved))setSavedTableViews(saved.filter((item):item is TableView=>Boolean(item&&typeof item==='object'&&typeof (item as TableView).name==='string')).slice(0,8));}catch{/* Saved views are optional. */}},[viewsKey]);
  function persistViews(next:TableView[]){setSavedTableViews(next);try{localStorage.setItem(viewsKey,JSON.stringify(next));}catch{/* Keep saved views for this session. */}}
  function saveCurrentView(){const name=viewName.trim();if(!name)return;const view:TableView={name,hidden:hiddenColumns,order:columnOrder,density,pinned,filtersVisible,widths};persistViews([view,...savedTableViews.filter(item=>item.name.toLowerCase()!==name.toLowerCase())].slice(0,8));setViewName('');}
  function applyView(view:TableView){savePreferences(view.hidden,view.order,view.density,view.pinned,view.filtersVisible);setLayouts(current=>({...current,[layoutKey]:view.widths}));try{localStorage.setItem(layoutKey,JSON.stringify(view.widths));}catch{/* Keep the selected view for this session. */}}
  const orderedColumns=useMemo(()=>{const rank=new Map(columnOrder.map((key,index)=>[key,index]));return [...columns].sort((a,b)=>(rank.get(a.key)??9999)-(rank.get(b.key)??9999));},[columns,columnOrder]);
  const visibleColumns=orderedColumns.filter(column=>!hiddenColumns.includes(column.key));
  function moveColumn(key:string,index:number){
    const order=moveTableColumn(orderedColumns.map(column=>column.key),key,index);
    savePreferences(hiddenColumns,order);setColumnAnnouncement(`${columns.find(column=>column.key===key)?.label} moved to position ${index+1}.`);
  }
  function searchableValue(column:ColumnDef<T>,row:T){
    const value=column.exportAccessor?.(row)??column.sortAccessor?.(row)??column.render(row);
    return tableSearchText(value);
  }
  const filtering=Boolean(tableSearch.trim()||additionalSearch?.trim()||columns.some(c=>columnValues[c.key]?.length||columnTexts[c.key]?.query.trim()));
  const full=useQuery({queryKey:['table-results',tableId,remoteRows?.key],enabled:!!remoteRows&&(lookupStarted||filtering),
    queryFn:({signal})=>remoteRows!.load(signal),retry:false,staleTime:15000,gcTime:0});
  const source=filterRows??(remoteRows?full.data:rows);
  const searchedRows=useMemo(()=>{
    if(globalSearch||!filtering)return rows;
    if(!source)return [];
    const extra=additionalSearch?.trim().toLowerCase();
    const needle=tableSearch.trim().toLocaleLowerCase();
    const targets=searchColumn?columns.filter(column=>column.key===searchColumn):columns;
    const active=columns.filter(column=>columnValues[column.key]?.length || columnTexts[column.key]?.query.trim());

    return source.filter(row=>(!extra||Object.values(row as object).some(v=>typeof v==="string"&&v.toLowerCase().includes(extra)))&&active.every(column=>{
      const value=searchableValue(column,row).trim()||'—';
      const checked=columnValues[column.key], text=columnTexts[column.key];
      return (!checked?.length||checked.includes(value))&&(!text||columnTextMatches(value,text));
    })&&(!needle||targets.some(column=>searchableValue(column,row).toLocaleLowerCase().includes(needle))));
  // Search rendered children as well as explicit accessors, without invoking components.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[rows,columns,tableSearch,searchColumn,columnValues,columnTexts,filtering,globalSearch,source,additionalSearch]);
  function pinClass(column:ColumnDef<T>,index:number){
    if(column.pin==='right'||/^(actions?|manage|edit)$/i.test(column.key))return 'portal-cell-pinned-right';
    if((pinned||fullscreen)&&index===0)return 'portal-cell-pinned-left';
    return '';
  }
  function exportRows(scope:'loaded'|'selected'){const source=scope==='selected'?searchedRows.filter(row=>selectedIds?.has(getRowId(row))):searchedRows;const body=[visibleColumns.map(column=>escapeCsvCell(column.label)).join(','),...source.map(row=>visibleColumns.map(column=>{const value=column.exportAccessor?.(row)??column.sortAccessor?.(row);if(value!==undefined&&value!==null)return escapeCsvCell(value);const rendered=column.render(row);return escapeCsvCell(typeof rendered==='string'||typeof rendered==='number'?rendered:'');}).join(','))].join('\r\n');downloadCsv(`${(caption??'results').toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${scope}-${Date.now()}.csv`,body);}
  const tableColumns=useMemo(()=>{
    const helper=createColumnHelper<T>();
    return columns.map(column=>helper.accessor((row:T)=>column.sortAccessor?.(row)??'',{id:column.key,header:column.label,enableSorting:Boolean(column.sortAccessor)}));
  },[columns]);
  const tableSorting=useMemo<SortingState>(()=>sortKey?[{id:sortKey,desc:sortDir==='desc'}]:[],[sortKey,sortDir]);
  // TanStack returns mutable table helpers by design; state and rendering stay inside this component.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table=useReactTable({
    data:searchedRows,
    columns:tableColumns,
    state:{sorting:onSortChange?[]:tableSorting},
    getCoreRowModel:getCoreRowModel(),
    getSortedRowModel:onSortChange?undefined:getSortedRowModel(),
    manualSorting:Boolean(onSortChange),
  });
  const tableRows=table.getRowModel().rows;
  const virtualEnabled=tableRows.length>100&&!renderExpandedRow;
  const rowVirtualizer=useVirtualizer({
    count:virtualEnabled?tableRows.length:0,
    getScrollElement:()=>scrollRef.current,
    estimateSize:()=>density==='compact'?40:72,
    getItemKey:index=>getRowId(tableRows[index].original),
    overscan:12,
    initialRect:{width:0,height:600},
  });
  useEffect(()=>{rowVirtualizer.measure();},[density,visibleColumns.length,rowVirtualizer]);
  const virtualRows=rowVirtualizer.getVirtualItems();
  const renderedRows=virtualEnabled?virtualRows.map(item=>({row:tableRows[item.index],virtual:item})):tableRows.map(row=>({row,virtual:null}));
  const paddingTop=virtualEnabled&&virtualRows.length?virtualRows[0].start:0;
  const paddingBottom=virtualEnabled&&virtualRows.length?rowVirtualizer.getTotalSize()-virtualRows[virtualRows.length-1].end:0;

  function positionToolbarMenu(details:HTMLDetailsElement){
    if(!details.open||window.innerWidth>650)return;
    const summary=details.querySelector('summary'),menu=details.querySelector<HTMLElement>(':scope > div');if(!summary||!menu)return;
    const rect=summary.getBoundingClientRect(),height=Math.min(menu.scrollHeight,window.innerHeight*.65);
    const top=window.innerHeight-rect.bottom>=height+12?rect.bottom+6:Math.max(12,rect.top-height-6);
    details.style.setProperty('--table-menu-top',`${top}px`);
  }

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

  const filterRow = hasColumnFilters && (
    <tr className="data-table__filter-row" hidden={!alwaysShowColumnFilters&&!filtersVisible}>
      {selectable && <th className="data-table__select-col" scope="col" />}
      {visibleColumns.map((col,columnIndex) => (
        <th
          key={col.key}
          className={[col.align === "right" ? "data-table__th--right" : "",pinClass(col,columnIndex)].filter(Boolean).join(" ")}
        >
          {col.filter ?? (!/^(actions?|manage|edit|mute)$/i.test(col.key) && <OrderColumnLookup label={col.label} onOpen={()=>setLookupStarted(true)}
            options={[...new Set([...(columnValues[col.key] ?? []), ...(source??[]).map(row=>searchableValue(col,row).trim()||'—')])].sort()}
            values={columnValues[col.key] ?? []}
            onChange={values=>setColumnValues(current=>({...current,[col.key]:values}))}
            inputType={rows[0] && typeof col.sortAccessor?.(rows[0])==='number' ? 'number' :
              rows[0] && /^\d{4}-\d{2}-\d{2}T/.test(searchableValue(col,rows[0])) ? 'date' : 'text'}
            textFilter={columnTexts[col.key] ?? {mode:'contains',query:''}}
            onTextFilter={filter=>setColumnTexts(current=>({...current,[col.key]:filter}))} />)}
        </th>
      ))}
    </tr>
  );

  return (
    <div ref={panelRef} onClickCapture={event=>{
      // Editors and confirmations belong to the surrounding screen. Leave the
      // browser's fullscreen layer so existing action workflows remain visible.
      if(fullscreen&&(event.target as HTMLElement).closest('td.portal-cell-pinned-right button,td.portal-cell-pinned-right a')){
        restoreFullscreenFocus.current=false;void document.exitFullscreen().catch(()=>setFullscreenError('Exit fullscreen to continue this action.'));
      }
    }} data-table-fullscreen={fullscreen||undefined} style={{'--table-selection-offset':selectable?'44px':'0px'} as React.CSSProperties} className={`workspace-table-panel workspace-table-panel--${density}${pinned ? " workspace-table-panel--pinned" : ""}${embedded ? " workspace-table-panel--embedded" : ""}`}>
      <div className="portal-table-toolbar" role="group" aria-label={`${caption??'Results'} table controls`}>
        <strong className="portal-table-toolbar__title">{caption??'Results'}</strong>
        <span className="portal-table-toolbar__count" aria-live="polite">{searchedRows.length.toLocaleString()} / {(filtering?source??rows:rows).length.toLocaleString()} rows</span>
        <input className="portal-table-search" type="search" aria-label={`Find in ${caption??'results'} results`} placeholder="Search all results…" value={tableSearch} onChange={event=>setTableSearch(event.target.value)}/>
        <details className="portal-table-filter-menu" onToggle={event=>positionToolbarMenu(event.currentTarget)}><summary className="btn btn--ghost">Filters{searchColumn?' · 1':''}</summary><div><label>Search column<select aria-label="Search results by column" value={searchColumn} onChange={event=>setSearchColumn(event.target.value)}><option value="">All columns</option>{columns.map(column=><option key={column.key} value={column.key}>{column.label}</option>)}</select></label>{hasColumnFilters&&!alwaysShowColumnFilters&&<button type="button" className="btn btn--ghost" aria-pressed={filtersVisible} onClick={()=>savePreferences(hiddenColumns,columnOrder,density,pinned,!filtersVisible)}>{filtersVisible?'Hide column filters':'Show column filters'}</button>}<button type="button" className="btn btn--ghost" onClick={()=>{globalSearch?globalSearch.change('',''):(setLocalColumn(''),setLocalSearch(''));setColumnValues({});setColumnTexts({});}}>Clear table search</button><small>Searches across result pages.</small></div></details>
        <TableColumnManager columns={orderedColumns} hidden={hiddenColumns} widths={widths} host={fullscreen?panelRef.current:null}
          onVisibility={(key,visible)=>savePreferences(visible?hiddenColumns.filter(item=>item!==key):[...hiddenColumns,key],columnOrder)} onMove={moveColumn} onResize={resize} onFit={fitColumn} onFitAll={fitAllColumns}
          onReset={()=>{setLayouts(current=>({...current,[layoutKey]:{}}));savePreferences([],[],defaultDensity,false,defaultFiltersVisible);try{localStorage.removeItem(layoutKey);}catch{/* Reset session state. */}}}>
          <button type="button" className="btn btn--ghost" aria-pressed={pinned} onClick={()=>savePreferences(hiddenColumns,columnOrder,density,!pinned,filtersVisible)}>Pin first column</button>
          <div className="portal-table-view-save"><input aria-label="Table view name" value={viewName} onChange={event=>setViewName(event.target.value)} placeholder="View name" maxLength={40}/><button type="button" disabled={!viewName.trim()} onClick={saveCurrentView}>Save view</button></div>
          {savedTableViews.length>0&&<div className="portal-table-views" aria-label="Saved table views">{savedTableViews.map(view=><span key={view.name}><button type="button" onClick={()=>applyView(view)}>{view.name}</button><button type="button" aria-label={`Delete ${view.name} view`} onClick={()=>persistViews(savedTableViews.filter(item=>item.name!==view.name))}>×</button></span>)}</div>}
        </TableColumnManager>
        {fullscreen&&fullscreenActions?.(()=>{
          globalSearch?globalSearch.change('',''):(setLocalColumn(''),setLocalSearch(''));setColumnValues({});setColumnTexts({});
        })}
        {exportMenu ?? (<details className="portal-table-export" onToggle={event=>positionToolbarMenu(event.currentTarget)}><summary className="btn btn--ghost">Export</summary><div><button type="button" onClick={()=>exportRows('loaded')}>Loaded rows · visible columns</button>{selectable&&<button type="button" disabled={!selectedIds?.size} onClick={()=>exportRows('selected')}>Selected rows · visible columns</button>}{onExportAll&&<button type="button" onClick={()=>void onExportAll(visibleColumns.map(column=>column.key))}>All screen-filtered data · visible columns</button>}</div></details>)}
        {selectable&&<button type="button" className="btn btn--ghost" onClick={()=>{const allSelected=searchedRows.length>0&&searchedRows.every(row=>selectedIds?.has(getRowId(row)));searchedRows.forEach(row=>{const id=getRowId(row);if(allSelected?selectedIds?.has(id):!selectedIds?.has(id))onToggleSelect?.(id);});}}>{searchedRows.length>0&&searchedRows.every(row=>selectedIds?.has(getRowId(row)))?'Clear page selection':'Select page'}</button>}
        <button ref={fullscreenButton} type="button" className="btn btn--secondary" aria-pressed={fullscreen} onClick={()=>void toggleFullscreen()}>{fullscreen?'Exit fullscreen':'Fullscreen'}</button>
      </div>
      {remoteRows&&full.isFetching&&<span role="status">Searching all pages…</span>}
      {remoteRows&&full.isError&&<button type="button" onClick={()=>void full.refetch()}>All pages could not be loaded. Retry</button>}
      <span className="sr-only" role="status">{columnAnnouncement}</span>
      {(sortKey||selectedIds?.size||fullscreenError)&&<div className="portal-table-context">{sortKey&&<span>Sorted by {columns.find(column=>column.key===sortKey)?.label} · {sortDir==='asc'?'ascending':'descending'} · {onSortChange?'All matching results':'Loaded rows'}</span>}{Boolean(selectedIds?.size)&&<span>{selectedIds?.size} selected</span>}{fullscreenError&&<span role="status">{fullscreenError}</span>}</div>}
    <div ref={scrollRef} className="data-table-scroll" role="region" aria-label={caption??'Results table'} tabIndex={0} data-virtualized={virtualEnabled||undefined}>
      <table className="data-table" style={{tableLayout:'fixed',width:Object.keys(widths).length?visibleColumns.reduce((sum,column)=>sum+(widths[column.key]??180),selectable?44:0):'100%',minWidth:visibleColumns.reduce((sum,column)=>sum+(widths[column.key]??Math.max(120,Math.min(280,column.label.length*8+44))),selectable?44:0)}}>
        {caption && <caption className="sr-only">{caption}</caption>}
        <colgroup>{selectable&&<col style={{width:44}}/>}{visibleColumns.map(column=><col key={column.key} style={{width:widths[column.key]??Math.max(120,Math.min(280,column.label.length*8+44))}}/>)}</colgroup>
        <thead>
          {filtersAboveHeaders && filterRow}
          <tr>
            {selectable && (
              <th className="data-table__select-col" scope="col">
                <span className="sr-only">Select</span>
              </th>
            )}
            {visibleColumns.map((col,columnIndex) => (
              <th
                key={col.key}
                data-column-key={col.key}
                scope="col"
                draggable
                onDragStart={event=>{if((event.target as HTMLElement).closest('.portal-column-resize,input,select')){event.preventDefault();return;}draggedHeader.current=col.key;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',col.key);}}
                onDragEnd={()=>{draggedHeader.current=null;}}
                onDragOver={event=>{if(draggedHeader.current){event.preventDefault();event.dataTransfer.dropEffect='move';}}}
                onDrop={event=>{event.preventDefault();if(draggedHeader.current&&draggedHeader.current!==col.key)moveColumn(draggedHeader.current,orderedColumns.findIndex(column=>column.key===col.key));draggedHeader.current=null;}}
                aria-sort={
                  sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                }
                className={[col.align === "right" ? "data-table__th--right" : "",pinClass(col,columnIndex)].filter(Boolean).join(" ")}
                style={{position:pinClass(col,columnIndex)?'sticky':'relative',paddingRight:20}}
              >
                {col.sortAccessor ? (
                  <button
                    type="button"
                    className="data-table__sort-btn"
                    onClick={() => handleSort(col)}
                  >
                    <span className="data-table__header-label">{col.label}</span>
                    <span className="data-table__sort-icon" aria-hidden="true">
                      {sortKey === col.key ? (sortDir === "asc" ? "▲" : "▼") : "↕"}
                    </span>
                  </button>
                ) : (
                  <span className="data-table__header-label">{col.label}</span>
                )}
                <button type="button" className="portal-column-resize" aria-label={`Resize ${col.label} column`} title="Drag to resize · Double-click to fit · Arrow keys to adjust" onClick={event=>event.stopPropagation()} onPointerDown={event=>startResize(event,col.key)} onDoubleClick={event=>{event.stopPropagation();fitColumn(col.key);}} onKeyDown={event=>{
                  if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
                    event.preventDefault();event.stopPropagation();
                    const current=measuredWidths();const step=event.shiftKey?50:10;
                    commitWidths({...current,[col.key]:event.key==='Home'?100:event.key==='End'?600:Math.max(100,Math.min(600,(current[col.key]??180)+(event.key==='ArrowRight'?step:-step)))});
                  }
                  if(event.key==='Enter'){event.preventDefault();fitColumn(col.key);}
                }}><span aria-hidden="true">⋮</span></button>
              </th>
            ))}
          </tr>
          {!filtersAboveHeaders && filterRow}
        </thead>
        <tbody>
          {searchedRows.length===0&&!(remoteRows&&filtering&&!source)&&<tr><td colSpan={visibleColumns.length+(selectable?1:0)}><div className="portal-table-empty" role="status"><strong>{emptyStatus??'No matching rows'}</strong>{!emptyStatus&&<span>Adjust the search or clear a filter. Your controls remain available above.</span>}</div></td></tr>}
          {paddingTop>0&&<tr aria-hidden="true" className="data-table__virtual-space"><td colSpan={visibleColumns.length+(selectable?1:0)} style={{height:paddingTop}}/></tr>}
          {renderedRows.map(({row:tableRow,virtual}) => {
            const row=tableRow.original;
            const id = getRowId(row);
            const isExpanded = expandedRowId === id;
            return (
              <Fragment key={id}>
                <tr
                  ref={virtualEnabled?rowVirtualizer.measureElement:undefined}
                  data-index={virtual?.index}
                  className={[onRowClick ? "data-table__row--clickable" : "",rowClassName?.(row)??""].filter(Boolean).join(" ")||undefined}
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
                    <td className="data-table__select-col" onClick={event=>{event.stopPropagation();if(event.target===event.currentTarget)onToggleSelect?.(id);}}>
                      <input
                        type="checkbox"
                        aria-label={`Select row ${id}`}
                        checked={selectedIds?.has(id) ?? false}
                        onClick={(e) => e.stopPropagation()}
                        onChange={() => onToggleSelect?.(id)}
                      />
                    </td>
                  )}
                  {visibleColumns.map((col,columnIndex) => (
                    <td
                      key={col.key}
                      className={[
                        col.align === "right" ? "data-table__td--right" : "",
                        col.monospace ? "mono" : "",
                        pinClass(col,columnIndex),
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {(()=>{const content=col.render(row);const brokerColumn=/^(broker|b2bbroker|b2bbrokercode|rawb2brokercode|brokercode)$/i.test(col.key.replace(/[^a-z0-9]/gi,''));return <div className="data-table__cell-content">{typeof content==='string'?<TableText value={content} mode={density==='compact'?'compact':'expanded'}/>:content}{showBrokerParents&&brokerColumn&&typeof content==='string'&&<BrokerParentCaption code={content}/>}</div>;})()}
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
          {paddingBottom>0&&<tr aria-hidden="true" className="data-table__virtual-space"><td colSpan={visibleColumns.length+(selectable?1:0)} style={{height:paddingBottom}}/></tr>}
        </tbody>
      </table>
    </div>
    </div>
  );
}
