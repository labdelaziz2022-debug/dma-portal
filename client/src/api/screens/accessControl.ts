import { apiRequest } from "../client";
import type { ApiResponse, ClientListGroup, RoleMatrix } from "../types";

// Mirrors GET/PUT /api/screens/access-control/role-matrix
export function fetchRoleMatrix(signal?: AbortSignal): Promise<ApiResponse<RoleMatrix>> {
  return apiRequest<ApiResponse<RoleMatrix>>("/api/screens/access-control/role-matrix", {
    signal,
  });
}

export function updateRoleMatrix(matrix: RoleMatrix): Promise<ApiResponse<RoleMatrix>> {
  return apiRequest<ApiResponse<RoleMatrix>>("/api/screens/access-control/role-matrix", {
    method: "PUT",
    body: matrix,
  });
}

// Mirrors GET/POST/PUT/DELETE /api/screens/access-control/client-list-groups
export function fetchClientListGroups(
  signal?: AbortSignal,
): Promise<ApiResponse<ClientListGroup>> {
  return apiRequest<ApiResponse<ClientListGroup>>(
    "/api/screens/access-control/client-list-groups",
    { signal },
  );
}

export function createClientListGroup(
  group: Omit<ClientListGroup, "id">,
): Promise<ApiResponse<ClientListGroup>> {
  return apiRequest<ApiResponse<ClientListGroup>>(
    "/api/screens/access-control/client-list-groups",
    { method: "POST", body: group },
  );
}

export function updateClientListGroup(
  group: ClientListGroup,
): Promise<ApiResponse<ClientListGroup>> {
  return apiRequest<ApiResponse<ClientListGroup>>(
    `/api/screens/access-control/client-list-groups/${encodeURIComponent(group.id)}`,
    { method: "PUT", body: group },
  );
}

export function deleteClientListGroup(id: string): Promise<ApiResponse<ClientListGroup>> {
  return apiRequest<ApiResponse<ClientListGroup>>(
    `/api/screens/access-control/client-list-groups/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}
