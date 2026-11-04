import { useId, useRef } from 'react';

interface SearchFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
}

/** A persistent search control; clearing never discards unrelated filters. */
export function SearchField({ label, value, onChange, placeholder, hint, disabled = false }: SearchFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  function clear() {
    onChange('');
    input.current?.focus();
  }
  return <span className="portal-search-field">
    <span className="portal-search-field__control">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></svg>
      <span className="portal-search-field__scope">THIS SCREEN</span>
      <input ref={input} type="search" aria-label={label} aria-describedby={hint ? id : undefined}
        value={value} placeholder={placeholder} disabled={disabled}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === 'Escape' && value) { event.stopPropagation(); clear(); }
        }} />
      {value && <button type="button" disabled={disabled} aria-label={`Clear ${label.toLowerCase()}`}
        onClick={event => { event.preventDefault(); clear(); }}>×</button>}
      <kbd>/</kbd>
    </span>
    {hint && <small id={id} className="portal-search-field__hint">{hint}</small>}
  </span>;
}
