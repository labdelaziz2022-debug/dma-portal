import type { MonitoringAlertEvent } from "../api/types";

function previewValue(event: MonitoringAlertEvent, matcher: RegExp): string | null {
  const row = event.rowPreview;
  if (!row) return null;
  const entry = Object.entries(row).find(([column, value]) =>
    matcher.test(column.toLocaleLowerCase().replace(/[^a-z0-9]+/g, ""))
    && value !== null
    && value !== undefined
    && String(value).trim() !== ""
  );
  return entry ? String(entry[1]).trim() : null;
}

export function monitoringClientCode(event: MonitoringAlertEvent): string {
  return event.b2bBroker
    || previewValue(event, /(clientcode|b2bbroker|brokercode|clientbroker|broker)/)
    || "Client not returned";
}

export function monitoringRejectionReason(event: MonitoringAlertEvent): string {
  return event.rejectionReason
    || previewValue(event, /(rejectreason|rejectionreason|rejecttext|reason|tag58|text)/)
    || "Rejection reason not returned";
}

export function monitoringRejectionLabel(event: MonitoringAlertEvent): string {
  return `${monitoringClientCode(event)} — ${monitoringRejectionReason(event)}`;
}
