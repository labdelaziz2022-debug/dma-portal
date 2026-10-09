import { Link } from "react-router-dom";

export function NotFoundPage() {
  return (
    <div className="empty-state">
      <p className="empty-state__title">Page not found</p>
      <p className="empty-state__message">
        <Link to="/">Return to Overview</Link>
      </p>
    </div>
  );
}
