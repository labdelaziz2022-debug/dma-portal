import { Fragment, useMemo, useState, type ReactNode } from "react";

export interface ColumnDef<T> {
  key: string;
  label: string;
  render: (row: T) => ReactNode;
  sortAccessor?: (row: T) => string | number;
  align?: "left" | "right";
  monospace?: boolean;
  filter?: ReactNode;
}

interface DataTableProps<T> {
  columns: ColumnDef<T>[];
  rows: T[];
  getRowId: (row: T) => string;
  onRowClick?: (row: T) => void;
  expandedRowId?: string | null;
  renderExpandedRow?: (row: T) => ReactNode;
  selectable?: boolean;
  selectedIds?: Set<string>;
  onToggleSelect?: (id: string) => void;
  caption?: string;
  sorting?: { key: string; direction: SortDir };
  onSortChange?: (key: string, direction: SortDir) => void;
}

type SortDir = "asc" | "desc";

/** Generic dense data table with page-local sorting, optional column filters,
 * sticky headers, row selection and expandable detail. */
export function DataTable<T>({
  columns,
  rows,
  getRowId,
  onRowClick,
  expandedRowId,
  renderExpandedRow,
  selectable,
  selectedIds,
  onToggleSelect,
  caption,
  sorting,
  onSortChange,
}: DataTableProps<T>) {
  const [localSortKey, setSortKey] = useState<string | null>(null);
  const [localSortDir, setSortDir] = useState<SortDir>("asc");
  const sortKey = sorting?.key ?? localSortKey;
  const sortDir = sorting?.direction ?? localSortDir;
  const hasColumnFilters = columns.some((column) => column.filter !== undefined);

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

  if (rows.length === 0 && !hasColumnFilters) return null;

  return (
    <div className="workspace-table-panel">
      <div className="workspace-table-toolbar"><strong>{caption??'Results'}</strong><div><span>{rows.length.toLocaleString()} rows shown</span>{sortKey&&<span>Sorted by {columns.find(column=>column.key===sortKey)?.label??sortKey} · {sortDir==='asc'?'ascending':'descending'}</span>}{selectable&&<span>{rows.filter(row=>selectedIds?.has(getRowId(row))).length} selected</span>}</div></div>
    <div className="data-table-scroll" role="region" aria-label={caption??'Results table'} tabIndex={0}>
      <table className="data-table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {selectable && (
              <th className="data-table__select-col" scope="col">
                <span className="sr-only">Select</span>
              </th>
            )}
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                aria-sort={
                  sortKey === col.key ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                }
                className={col.align === "right" ? "data-table__th--right" : undefined}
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
            <tr className="data-table__filter-row">
              {selectable && <th className="data-table__select-col" scope="col" />}
              {columns.map((col) => (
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
          {sortedRows.map((row) => {
            const id = getRowId(row);
            const isExpanded = expandedRowId === id;
            return (
              <Fragment key={id}>
                <tr
                  className={onRowClick ? "data-table__row--clickable" : undefined}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  tabIndex={onRowClick ? 0 : undefined}
                  onKeyDown={
                    onRowClick
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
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
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={[
                        col.align === "right" ? "data-table__td--right" : "",
                        col.monospace ? "mono" : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
                {renderExpandedRow && isExpanded && (
                  <tr className="data-table__expanded-row">
                    <td colSpan={columns.length + (selectable ? 1 : 0)}>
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
