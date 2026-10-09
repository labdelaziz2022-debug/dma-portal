interface EmptyStateProps {
  title?: string;
  message: string;
}

export function EmptyState({ title = "Nothing here yet", message }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <p className="empty-state__title">{title}</p>
      <p className="empty-state__message">{message}</p>
    </div>
  );
}
