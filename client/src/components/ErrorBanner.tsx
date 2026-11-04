interface ErrorBannerProps {
  message: string;
  onRetry?: () => void;
}

export function ErrorBanner({ message, onRetry }: ErrorBannerProps) {
  if(message==='Change cancelled. No request was sent.')return <p className="portal-change-cancelled" role="status">Change cancelled. No changes were sent.</p>;
  const diagnostic=`UX-${[...message].reduce((hash,char)=>(hash*31+char.charCodeAt(0))>>>0,2166136261).toString(16).toUpperCase().padStart(8,'0')}`;
  return (
    <div className="error-banner" role="alert">
      <span className="error-banner__icon" aria-hidden="true">
        ⚠
      </span>
      <span className="error-banner__message">{message}</span>
      {onRetry && (
        <button type="button" className="btn btn--ghost" onClick={onRetry}>
          Retry
        </button>
      )}
      <button type="button" className="btn btn--ghost error-banner__diagnostic" title="Copy a support-safe diagnostic reference" onClick={()=>void navigator.clipboard.writeText(diagnostic)}>
        Copy diagnostic ID
      </button>
    </div>
  );
}
