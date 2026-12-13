import { useId, useRef, useState, type ReactNode } from 'react';

export type ColumnTextFilter = { mode: 'exact' | 'in' | 'contains' | 'exclude'; query: string };
export function columnTextMatches(value: string, filter: ColumnTextFilter) {
  const actual = value.toLowerCase(), query = filter.query.trim().toLowerCase();
  if (!query) return true;
  if (filter.mode === 'contains') return actual.includes(query);
  if (filter.mode === 'exact') return actual === query || (/^\d{4}-\d{2}-\d{2}$/.test(query) && actual.startsWith(query+'t'));
  const values = query.split(/[,;\n]/).map(item => item.trim()).filter(Boolean);
  return filter.mode === 'exclude' ? !values.includes(actual) : values.includes(actual);
}
export function OrderColumnLookup({ label, options, values, onChange, onOpen, textFilter, onTextFilter, inputType = 'text', children }: {
  label: string;
  options: string[];
  values: string[];
  onChange: (values: string[]) => void;
  onOpen?: () => void;
  textFilter?: ColumnTextFilter;
  onTextFilter?: (filter: ColumnTextFilter) => void;
  inputType?: 'text' | 'number' | 'date';
  children?: ReactNode;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const matches = options.filter(option => option.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  return <>
    <button type="button" className="orders-column-lookup-button" aria-label={`Choose ${label} values`}
      aria-controls={id} aria-expanded={open}
      onClick={event => {
        const popup = panel.current;
        if (!popup) return;
        if (popup.matches(':popover-open')) { popup.hidePopover(); return; }
        const anchor = event.currentTarget.getBoundingClientRect();
        popup.style.left = `${Math.max(8, Math.min(anchor.left, window.innerWidth - 288))}px`;
        if (window.innerHeight - anchor.bottom >= 320) {
          popup.style.top = `${anchor.bottom + 4}px`;
          popup.style.bottom = 'auto';
        } else {
          popup.style.top = 'auto';
          popup.style.bottom = `${Math.max(8, window.innerHeight - anchor.top + 4)}px`;
        }
        setSearch('');
        onOpen?.();
        popup.showPopover();
        searchInput.current?.focus();
      }}>
      <span>{values.length === 0 ? textFilter?.query.trim() || 'All' : values.length === 1 ? values[0] : `${values.length} selected`}</span>
      <span aria-hidden="true">▾</span>
    </button>
    <div ref={panel} id={id} popover="auto" role="group" aria-label={`${label} column filter`}
      className="orders-column-lookup" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
      <div className="orders-column-lookup__head">
        <strong>{label}</strong>
        <button type="button" disabled={!values.length&&!textFilter?.query} onClick={() => {onChange([]);onTextFilter?.({mode:'contains',query:''});}}>Clear selection</button>
      </div>
      <input ref={searchInput} type="search" value={search} onChange={event => setSearch(event.target.value)}
        aria-label={`Search ${label} values`} placeholder="Find a value…" />
      <fieldset>
        <legend>Available values</legend>
        {matches.map(option => <label key={option}>
          <input type="checkbox" checked={values.includes(option)}
            onChange={event => onChange(event.target.checked ? [...values, option] : values.filter(item => item !== option))} />
          <span>{option}</span>
        </label>)}
        {!matches.length && <span>No matching values</span>}
      </fieldset>
      {textFilter&&onTextFilter&&<div>
        <select aria-label={`${label} match mode`} value={textFilter.mode}
          onChange={event=>onTextFilter({...textFilter,mode:event.target.value as ColumnTextFilter['mode']})}>
          <option value="exact">Exact Match</option><option value="in">In List</option>
          <option value="contains">Contains</option><option value="exclude">Exclude</option>
        </select>
        <input type={textFilter.mode==='exact' ? inputType : 'text'} aria-label={`Match ${label}`} value={textFilter.query}
          onChange={event=>onTextFilter({...textFilter,query:event.target.value})} />
      </div>}
      {children && <details className="orders-column-lookup__server">
        <summary>Search all orders</summary>
        {children}
      </details>}
      <button type="button" className="orders-column-lookup__done" onClick={() => panel.current?.hidePopover()}>Done</button>
    </div>
  </>;
}
