import { useId, useRef, useState, type ReactNode } from 'react';

export function OrderColumnLookup({ label, options, values, onChange, children }: {
  label: string;
  options: string[];
  values: string[];
  onChange: (values: string[]) => void;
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
        popup.showPopover();
        searchInput.current?.focus();
      }}>
      <span>{values.length === 0 ? 'All' : values.length === 1 ? values[0] : `${values.length} selected`}</span>
      <span aria-hidden="true">▾</span>
    </button>
    <div ref={panel} id={id} popover="auto" role="group" aria-label={`${label} column filter`}
      className="orders-column-lookup" onToggle={event => setOpen(event.currentTarget.matches(':popover-open'))}>
      <div className="orders-column-lookup__head">
        <strong>{label}</strong>
        <button type="button" disabled={!values.length} onClick={() => onChange([])}>Clear selection</button>
      </div>
      <input ref={searchInput} type="search" value={search} onChange={event => setSearch(event.target.value)}
        aria-label={`Search ${label} values`} placeholder="Find a value…" />
      <fieldset>
        <legend>Values on this page</legend>
        {matches.map(option => <label key={option}>
          <input type="checkbox" checked={values.includes(option)}
            onChange={event => onChange(event.target.checked ? [...values, option] : values.filter(item => item !== option))} />
          <span>{option}</span>
        </label>)}
        {!matches.length && <span>No matching values</span>}
      </fieldset>
      {children && <details className="orders-column-lookup__server">
        <summary>Search all orders</summary>
        {children}
      </details>}
      <button type="button" className="orders-column-lookup__done" onClick={() => panel.current?.hidePopover()}>Done</button>
    </div>
  </>;
}
