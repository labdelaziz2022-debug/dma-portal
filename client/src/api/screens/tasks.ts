import { apiRequest } from "../client";
import type { ApiResponse, TasksReference, TeamTask, TeamTaskInput, TaskReminder } from "../types";

export function fetchTasks(signal?: AbortSignal): Promise<ApiResponse<TeamTask>> {
  return apiRequest<ApiResponse<TeamTask>>("/api/screens/tasks", { signal });
}

export function fetchTasksReference(signal?: AbortSignal): Promise<ApiResponse<TasksReference>> {
  return apiRequest<ApiResponse<TasksReference>>("/api/screens/tasks/reference", { signal });
}

export function createTask(input: TeamTaskInput): Promise<ApiResponse<TeamTask>> {
  return apiRequest<ApiResponse<TeamTask>>("/api/screens/tasks", { method: "POST", body: input });
}

export function updateTask(id: string, input: TeamTaskInput): Promise<ApiResponse<TeamTask>> {
  return apiRequest<ApiResponse<TeamTask>>(`/api/screens/tasks/${encodeURIComponent(id)}`, { method: "PUT", body: input });
}

export function deleteTask(id: string): Promise<ApiResponse<TeamTask>> {
  return apiRequest<ApiResponse<TeamTask>>(`/api/screens/tasks/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export function fetchTaskReminders(signal?: AbortSignal): Promise<ApiResponse<TaskReminder>> {
 return apiRequest<ApiResponse<TaskReminder>>('/api/screens/tasks/reminders', {signal});
}
export function acknowledgeTaskReminder(id: string): Promise<ApiResponse<never>> {
 return apiRequest<ApiResponse<never>>(`/api/screens/tasks/reminders/${encodeURIComponent(id)}/acknowledge`, {method:'POST'});
}
