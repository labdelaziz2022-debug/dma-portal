interface LoadingSkeletonProps {
  rows?: number;
  variant?: "table" | "cards" | "block";
}

export function LoadingSkeleton({ rows = 6, variant = "table" }: LoadingSkeletonProps) {
  if (variant === "cards") {
    return (
      <div className="skeleton-cards" aria-hidden="true">
        {Array.from({ length: rows }).map((_, i) => (
          <div className="skeleton skeleton--card" key={i} />
        ))}
      </div>
    );
  }
  if (variant === "block") {
    return <div className="skeleton skeleton--block" aria-hidden="true" />;
  }
  return (
    <div className="skeleton-table" aria-hidden="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="skeleton skeleton--row" key={i} />
      ))}
    </div>
  );
}
