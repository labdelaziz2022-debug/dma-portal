interface EmptyStateProps {
  title?: string;
  message: string;
  actionLabel?:string;
  onAction?:()=>void;
}

export function EmptyState({ title = "Nothing here yet", message,actionLabel,onAction }: EmptyStateProps) {
  return (
    <div className="empty-state" role="status">
      <svg className="empty-state__visual" viewBox="0 0 48 48" aria-hidden="true"><rect x="9" y="11" width="30" height="27" rx="5"/><path d="M17 20h14M17 27h8M20 7h8"/></svg>
      <p className="empty-state__title">{title}</p>
      <p className="empty-state__message">{message}</p>
      {actionLabel&&onAction&&<button type="button" className="btn btn--secondary" onClick={onAction}>{actionLabel}</button>}
    </div>
  );
}
