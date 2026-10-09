import { logOperationalError } from './logging';
import { randomUUID } from 'crypto';
import { JsonFileStore } from './jsonFile';
import path from 'path';

export type TeamTaskStatus = 'todo' | 'in-progress' | 'blocked' | 'done';
export type TeamTaskPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface TaskFollowUp {
  mode: 'hourly' | 'daily' | 'after-hours' | 'date';
  audience: 'team' | 'user';
  userId: string | null;
  hours: number;
  atUtc: string | null;
}
export interface TaskReminder {
  id: string; taskId: string; title: string; createdAtUtc: string;
  audience: 'team' | 'user'; userId: string | null; acknowledgedBy: string[];
}

export interface TeamTask {
  followUp?: TaskFollowUp | null;
  nextFollowUpAtUtc?: string | null;
  id: string;
  title: string;
  description: string;
  assignee: string;
  priority: TeamTaskPriority;
  status: TeamTaskStatus;
  dueAtUtc: string | null;
  createdById: string;
  createdByName: string;
  createdByEmail: string;
  createdAtUtc: string;
  updatedAtUtc: string;
  completedAtUtc: string | null;
}

export interface TeamTaskInput {
  followUp?: TaskFollowUp | null;
  title: string;
  description: string;
  assignee: string;
  priority: TeamTaskPriority;
  status: TeamTaskStatus;
  dueAtUtc: string | null;
}

interface PersistedTaskState {
  version: 1;
  tasks: TeamTask[];
  reminders: TaskReminder[];
}

const TASKS_FILE = process.env.TEAM_TASKS_FILE?.trim()
  || path.join(process.cwd(), 'data', 'team-tasks.json');

const store = new JsonFileStore<PersistedTaskState>(TASKS_FILE,
  () => ({ version: 1, tasks: [], reminders: [] }),
  raw => {
    const parsed = raw as Partial<PersistedTaskState>;
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.tasks) || (parsed.reminders !== undefined && !Array.isArray(parsed.reminders))) throw new Error('Invalid task state.');
    return { version: 1, tasks: parsed.tasks, reminders: parsed.reminders ?? [] };
  });
export const flushTaskState = () => store.flush();

function taskOrder(left: TeamTask, right: TeamTask): number {
  if (left.status === 'done' && right.status !== 'done') return 1;
  if (left.status !== 'done' && right.status === 'done') return -1;
  if (left.dueAtUtc && right.dueAtUtc) return left.dueAtUtc.localeCompare(right.dueAtUtc);
  if (left.dueAtUtc) return -1;
  if (right.dueAtUtc) return 1;
  return right.updatedAtUtc.localeCompare(left.updatedAtUtc);
}

export function listTeamTasks(): TeamTask[] {
  return store.read(state => [...state.tasks].sort(taskOrder));
}

export async function createTeamTask(
  input: TeamTaskInput,
  creator: { userId: string; displayName: string; email: string }
): Promise<TeamTask> {
  return store.update(state => {
  const now = new Date().toISOString();
  const task: TeamTask = {
    id: randomUUID(),
    ...input,
    createdById: creator.userId,
    createdByName: creator.displayName,
    createdByEmail: creator.email,
    createdAtUtc: now,
    updatedAtUtc: now,
    completedAtUtc: input.status === 'done' ? now : null,
    nextFollowUpAtUtc: input.status === 'done' ? null : initialFollowUpAt(input.followUp, Date.parse(now))
  };
  state.tasks.push(task);
  return task;
  });
}

export async function updateTeamTask(id: string, input: TeamTaskInput): Promise<TeamTask | null> {
  return store.update(state => {
  const index = state.tasks.findIndex((task) => task.id === id);
  if (index < 0) return null;
  const current = state.tasks[index];
  const now = new Date().toISOString();
  const next: TeamTask = {
    ...current,
    ...input,
    updatedAtUtc: now,
    completedAtUtc: input.status === 'done' ? current.completedAtUtc ?? now : null,
    nextFollowUpAtUtc: input.status === 'done' ? null : JSON.stringify(input.followUp ?? null) === JSON.stringify(current.followUp ?? null) && current.status !== 'done' ? current.nextFollowUpAtUtc : initialFollowUpAt(input.followUp, Date.parse(now))
  };
  state.tasks[index] = next;
  return next;
  });
}

export async function deleteTeamTask(id: string): Promise<TeamTask | null> {
  return store.update(state => {
  const index = state.tasks.findIndex((task) => task.id === id);
  if (index < 0) return null;
  const [removed] = state.tasks.splice(index, 1);
  return removed;
  });
}

export function initialFollowUpAt(followUp: TaskFollowUp | null | undefined, now = Date.now()): string | null {
 if (!followUp) return null;
 if (followUp.mode === 'date') return followUp.atUtc;
 const hours = followUp.mode === 'daily' ? 24 : followUp.mode === 'hourly' ? 1 : followUp.hours;
 return new Date(now + hours * 3600000).toISOString();
}
export function nextRecurringFollowUp(followUp: TaskFollowUp, previous: number, now: number): string | null {
 if (followUp.mode !== 'hourly' && followUp.mode !== 'daily') return null;
 const interval = followUp.mode === 'daily' ? 86400000 : 3600000;
 return new Date(previous + (Math.floor((now - previous) / interval) + 1) * interval).toISOString();
}
let reminderTickRunning = false;
export async function processTaskFollowUps(now = Date.now()): Promise<void> {
 if (reminderTickRunning) return;
 reminderTickRunning = true;
 try {
  await store.update(state => {
  let changed = false;
  for (const task of state.tasks) {
   if (task.status === 'done' || !task.followUp || !task.nextFollowUpAtUtc || Date.parse(task.nextFollowUpAtUtc) > now) continue;
   state.reminders.push({ id: randomUUID(), taskId: task.id, title: task.title, createdAtUtc: new Date(now).toISOString(), audience: task.followUp.audience, userId: task.followUp.userId, acknowledgedBy: [] });
   task.nextFollowUpAtUtc = nextRecurringFollowUp(task.followUp, Date.parse(task.nextFollowUpAtUtc), now);
   changed = true;
  }
  if (changed) state.reminders = state.reminders.slice(-2000);
  });
 } finally { reminderTickRunning = false; }
}
export function listTaskReminders(userId: string): TaskReminder[] {
  return store.read(state => {
    const openTaskIds = new Set(state.tasks.filter(task => task.status !== 'done').map(task => task.id));
    return state.reminders.filter(item => (item.audience === 'team' || item.userId === userId) && !item.acknowledgedBy.includes(userId) && openTaskIds.has(item.taskId)).sort((a,b) => b.createdAtUtc.localeCompare(a.createdAtUtc));
  });
}
export async function acknowledgeTaskReminder(id: string, userId: string): Promise<boolean> {
  return store.update(state => {
    const reminder = state.reminders.find(item => item.id === id && (item.audience === 'team' || item.userId === userId));
    if (!reminder) return false;
    if (!reminder.acknowledgedBy.includes(userId)) reminder.acknowledgedBy.push(userId);
    return true;
  });
}
let taskTimer: NodeJS.Timeout | undefined;
export function stopTaskFollowUpScheduler(): void { if (taskTimer) clearInterval(taskTimer); taskTimer = undefined; taskSchedulerStarted = false; }
let taskSchedulerStarted = false;
export function startTaskFollowUpScheduler(): void {
 if (taskSchedulerStarted) return;
 taskSchedulerStarted = true;
 const tick = () => void processTaskFollowUps().catch(error => logOperationalError('task_follow_up_save_failed', error));
 tick(); taskTimer = setInterval(tick, 15000); taskTimer.unref();
}
