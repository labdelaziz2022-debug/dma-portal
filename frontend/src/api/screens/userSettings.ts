import { apiRequest } from "../client";
import type { ApiResponse, UserSettings } from "../types";

export function fetchUserSettings(signal?: AbortSignal): Promise<ApiResponse<UserSettings>> {
  return apiRequest<ApiResponse<UserSettings>>("/api/screens/user-settings", { signal });
}

export function updateUserSettings(update: Partial<Omit<UserSettings, "updatedAtUtc">>): Promise<ApiResponse<UserSettings>> {
  return apiRequest<ApiResponse<UserSettings>>("/api/screens/user-settings", {
    method: "PUT",
    body: update,
  });
}
