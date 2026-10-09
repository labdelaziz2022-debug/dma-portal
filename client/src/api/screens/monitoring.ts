import { apiRequest } from "../client";
import type {
  ApiResponse,
  MonitoringAlertEvent,
  MonitoringCardSnapshot,
  MonitoringCardUpdate,
  MonitoringCatalogCard,
  MonitoringDynamicResult,
  MonitoringMuteScope,
  MonitoringWhitelistCandidates,
} from "../types";

export function fetchMonitoringCards(signal?: AbortSignal): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest("/api/screens/monitoring/cards", { signal });
}

export function fetchMonitoringCard(cardId: string, signal?: AbortSignal): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest(`/api/screens/monitoring/cards/${encodeURIComponent(cardId)}`, { signal });
}

export function fetchMonitoringEvents(signal?: AbortSignal): Promise<ApiResponse<MonitoringAlertEvent>> {
  return apiRequest("/api/screens/monitoring/events", { signal });
}

export function refreshAllMonitoringCards(): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest("/api/screens/monitoring/refresh", { method: "POST" });
}

export function refreshMonitoringCard(cardId: string): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest(`/api/screens/monitoring/cards/${encodeURIComponent(cardId)}/refresh`, { method: "POST" });
}

export function fetchMonitoringCardDetails(cardId: string, signal?: AbortSignal): Promise<ApiResponse<MonitoringDynamicResult>> {
  return apiRequest(`/api/screens/monitoring/cards/${encodeURIComponent(cardId)}/details`, { signal });
}

export function acknowledgeMonitoringCard(cardId: string, eventId?: string): Promise<ApiResponse<MonitoringAlertEvent>> {
  return apiRequest(`/api/screens/monitoring/cards/${encodeURIComponent(cardId)}/acknowledge`, { method: "POST", body: { eventId } });
}

export function muteMonitoringCard(cardId: string, scope: MonitoringMuteScope): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest(`/api/screens/monitoring/cards/${encodeURIComponent(cardId)}/mute`, { method: "POST", body: { scope } });
}

export function fetchImportedMonitoringCards(signal?: AbortSignal): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest("/api/screens/access-control/monitoring/cards", { signal });
}

export function fetchMonitoringCatalog(signal?: AbortSignal): Promise<ApiResponse<MonitoringCatalogCard>> {
  return apiRequest("/api/screens/access-control/monitoring/catalog", { signal });
}

export function importMonitoringCards(cardIds: string[]): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest("/api/screens/access-control/monitoring/import", { method: "POST", body: { cardIds } });
}

export function updateMonitoringCard(cardId: string, update: MonitoringCardUpdate): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest(`/api/screens/access-control/monitoring/cards/${encodeURIComponent(cardId)}`, { method: "PUT", body: update });
}

export function removeMonitoringCard(cardId: string): Promise<ApiResponse<MonitoringCardSnapshot>> {
  return apiRequest(`/api/screens/access-control/monitoring/cards/${encodeURIComponent(cardId)}`, { method: "DELETE" });
}

export function fetchMonitoringWhitelistCandidates(cardId: string, signal?: AbortSignal): Promise<ApiResponse<MonitoringWhitelistCandidates>> {
  return apiRequest(`/api/screens/access-control/monitoring/cards/${encodeURIComponent(cardId)}/whitelist-values`, { signal });
}
