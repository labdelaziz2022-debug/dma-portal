import { useState } from "react";

interface MultiSelectChecklistProps {
  label: string;
  options: readonly string[];
  /** The exact, explicit list of checked options — NOT "[] means everything". An empty array
   * genuinely means nothing is checked; the parent is expected to initialize this to the full
   * option list once options are known, and to treat a later empty selection as "show nothing"
   * rather than silently re-interpreting it as "show everything" (that silent reinterpretation
   * was the earlier bug where clicking "Select all" to uncheck it appeared to instantly
   * re-check itself). */
  selected: string[];
  onChange: (next: string[]) => void;
  /** Caps the visible height so a long option list scrolls instead of pushing the toolbar down. */
  maxHeight?: number;
  /** Compact pill controls are better suited to a dashboard filter bar; the list variant is
   * retained for narrow side panels and long option sets. */
  variant?: "list" | "chips";
}

/** Checkbox-list multi-select ("Select all" + individual options), matching the reference
 * dashboard's Markets/Hubs filter panels. Lets a user pick several hubs against one market, or
 * one hub against several markets, by combining this with the matching filter on the other
 * axis. */
export function MultiSelectChecklist({
  label,
  options,
  selected,
  onChange,
  maxHeight = 160,
  variant = "list",
}: MultiSelectChecklistProps) {
  const [search,setSearch]=useState("");
  const visibleOptions=options.filter(option=>option.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const optionSearch=options.length>6?<input className="portal-option-search" type="search" value={search} onChange={event=>setSearch(event.target.value)} aria-label={`Search ${label} options`} placeholder={`Find ${label.toLowerCase()}…`}/>:null;
  const allSelected = options.length > 0 && selected.length === options.length;
  const noneSelected = selected.length === 0;

  function toggleAll() {
    onChange(allSelected ? [] : [...options]);
  }
  function toggleOne(option: string) {
    const next = selected.includes(option) ? selected.filter((o) => o !== option) : [...selected, option];
    onChange(next);
  }

  if (variant === "chips") {
    return (
      <details className="smart-multiselect"><summary><strong>{label}</strong><span>{allSelected?"All":`${selected.length} selected`}</span><span aria-hidden="true">⌄</span></summary><fieldset className="filter-chips">
        <legend>
          <span>{label}</span>
          <small>{selected.length} of {options.length}</small>
        </legend>
        {optionSearch}
        {search && <small>{visibleOptions.length} matching · existing selections kept</small>}
        <div className="filter-chips__options">
          {search && visibleOptions.length===0 && <span className="workspace-no-options" role="status">No matching options. Your selections are unchanged.</span>}
          <button
            type="button"
            className={`filter-chip filter-chip--all${allSelected ? " filter-chip--active" : ""}`}
            onClick={toggleAll}
            aria-pressed={allSelected}
          >
            {allSelected ? "Clear all" : "Select all"}
          </button>
          {visibleOptions.map((option) => {
            const active = selected.includes(option);
            return (
              <button
                type="button"
                className={`filter-chip${active ? " filter-chip--active" : ""}`}
                key={option}
                onClick={() => toggleOne(option)}
                aria-pressed={active}
              >
                <span className="filter-chip__check" aria-hidden="true">{active ? "✓" : "+"}</span>
                {option}
              </button>
            );
          })}
        </div>
      </fieldset></details>
    );
  }

  return (
    <div className="multiselect">
      <p className="multiselect__label">
        {label}
        {noneSelected && <span className="multiselect__none-tag"> · none selected</span>}
      </p>
      {optionSearch}
      {search && <small>{visibleOptions.length} matching · existing selections kept</small>}
      <div className="multiselect__list" style={{ maxHeight }}>
        {search && visibleOptions.length===0 && <span className="workspace-no-options" role="status">No matching options. Your selections are unchanged.</span>}
        <label className="multiselect__option multiselect__option--all">
          <input type="checkbox" checked={allSelected} ref={(el) => { if (el) el.indeterminate = !allSelected && !noneSelected; }} onChange={toggleAll} />
          Select all
        </label>
        {visibleOptions.map((o) => (
          <label className="multiselect__option" key={o}>
            <input type="checkbox" checked={selected.includes(o)} onChange={() => toggleOne(o)} />
            {o}
          </label>
        ))}
      </div>
    </div>
  );
}
