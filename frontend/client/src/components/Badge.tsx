import type { ReactNode } from "react";

export type BadgeTone = "neutral" | "good" | "warn" | "bad" | "info";

interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
}

export function Badge({ children, tone = "neutral" }: BadgeProps) {
  return <span className={`badge badge--${tone}`}>{children}</span>;
}

const HEALTH_TONE: Record<string, BadgeTone> = {
  healthy: "good",
  degraded: "warn",
  down: "bad",
};

const STATUS_TONE: Record<string, BadgeTone> = {
  filled: "good",
  completed: "good",
  executed: "good",
  routed: "good",
  accepted: "good",
  valid: "good",
  active: "good",
  matched: "good",
  pending: "info",
  new: "info",
  partial: "warn",
  partiallyfilled: "warn",
  pendingcancel: "warn",
  suspended: "warn",
  mismatch: "warn",
  unvalidated: "warn",
  rejected: "bad",
  cancelled: "bad",
  expired: "bad",
  failed: "bad",
  down: "bad",
};

export function toneForHealth(status: string): BadgeTone {
  return HEALTH_TONE[status.toLowerCase()] ?? "neutral";
}

export function toneForStatus(status: string): BadgeTone {
  return STATUS_TONE[status.toLowerCase()] ?? "neutral";
}
