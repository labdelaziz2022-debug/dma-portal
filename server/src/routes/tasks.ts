import { Router } from 'express';
import { buildEnvelope } from '../lib/envelope';
import { badRequest, forbidden, notFound } from '../lib/errors';
import { describeScope, requireAuthenticatedUser } from '../lib/entitlements';
import { requireScreen } from '../middleware/requireScreen';
import { users, type User } from '../mockData/users';
import {
  acknowledgeTaskReminder, listTaskReminders,
  createTeamTask,
  deleteTeamTask,
  listTeamTasks,
  updateTeamTask,
  type TaskFollowUp,
  type TeamTaskInput,
  type TeamTaskPriority,
  type TeamTaskStatus
} from '../lib/taskService';

export const tasksRouter = Router();

const STATUSES = new Set<TeamTaskStatus>(['todo', 'in-progress', 'blocked', 'done']);
const PRIORITIES = new Set<TeamTaskPriority>(['low', 'normal', 'high', 'urgent']);

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function parseTaskInput(raw: unknown, actor: User): TeamTaskInput {
  const body = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const title = cleanText(body.title, 180);
  const description = cleanText(body.description, 3000);
  const assignee = cleanText(body.assignee, 120);
  const status = cleanText(body.status, 30) as TeamTaskStatus;
  const priority = cleanText(body.priority, 30) as TeamTaskPriority;
  if (!title) throw badRequest('Task title is required.');
  if (!assignee) throw badRequest('Choose or enter an assignee.');
  if (!STATUSES.has(status)) throw badRequest('Choose a valid task status.');
  if (!PRIORITIES.has(priority)) throw badRequest('Choose a valid task priority.');
  let dueAtUtc: string | null = null;
  if (body.dueAtUtc !== null && body.dueAtUtc !== undefined && body.dueAtUtc !== '') {
    const parsed = new Date(String(body.dueAtUtc));
    if (Number.isNaN(parsed.getTime())) throw badRequest('Choose a valid task due date and time.');
    dueAtUtc = parsed.toISOString();
  }
  let followUp: TaskFollowUp | null = null;
  if (body.followUp && typeof body.followUp === 'object') {
    const input = body.followUp as Record<string, unknown>;
    if (!['hourly', 'daily', 'after-hours', 'date'].includes(String(input.mode))) throw badRequest('Choose a valid follow-up schedule.');
    if (!['team', 'user'].includes(String(input.audience))) throw badRequest('Choose follow-up recipients.');
    const userId = input.audience === 'user' ? cleanText(input.userId, 120) : null;
    if (input.audience === 'user' && !(actor.managedIdentity ? actor.approvedReminderTarget === userId : users.some(user => user.userId === userId))) throw badRequest('Choose an existing portal user for this reminder.');
    const hours = Number(input.hours ?? 5);
    if (!Number.isFinite(hours) || hours < 1 || hours > 8760) throw badRequest('Follow-up hours must be between 1 and 8760.');
    const at = input.atUtc ? new Date(String(input.atUtc)) : null;
    if (input.mode === 'date' && (!at || Number.isNaN(at.getTime()))) throw badRequest('Choose a valid follow-up date and time.');
    followUp = { mode: input.mode as TaskFollowUp['mode'], audience: input.audience as TaskFollowUp['audience'], userId, hours, atUtc: input.mode === 'date' ? at!.toISOString() : null };
  }
  return { title, description, assignee, status, priority, dueAtUtc, followUp };
}

tasksRouter.get('/tasks/reminders', requireScreen('tasks'), (req, res, next) => {
 try { const user = requireAuthenticatedUser(req); res.json(buildEnvelope({ data: listTaskReminders(user.userId), appliedScope: describeScope(user) })); } catch(error) { next(error); }
});
tasksRouter.post('/tasks/reminders/:id/acknowledge', requireScreen('tasks'), async (req, res, next) => {
 try { const user = requireAuthenticatedUser(req); if (!await acknowledgeTaskReminder(String(req.params.id), user.userId)) throw notFound('Follow-up notification not found.'); res.json(buildEnvelope({data:[],appliedScope:describeScope(user)})); } catch(error) { next(error); }
});

tasksRouter.get('/tasks/reference', requireScreen('tasks'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    res.json(buildEnvelope({
      data: [{ teamMembers: users.map((member) => ({ id: member.userId, name: member.displayName, email: member.email, role: member.role })) }],
      appliedScope: { ...describeScope(user), storage: 'portal task workspace' }
    }));
  } catch (error) {
    next(error);
  }
});

tasksRouter.get('/tasks', requireScreen('tasks'), (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const tasks = listTeamTasks();
    res.json(buildEnvelope({ data: tasks, totalCount: tasks.length, appliedScope: { ...describeScope(user), storage: 'portal task workspace' } }));
  } catch (error) {
    next(error);
  }
});

tasksRouter.post('/tasks', requireScreen('tasks'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const task = await createTeamTask(parseTaskInput(req.body, user), user);
    res.status(201).json(buildEnvelope({ data: [task], appliedScope: { ...describeScope(user), storage: 'portal task workspace' } }));
  } catch (error) {
    next(error);
  }
});

tasksRouter.put('/tasks/:id', requireScreen('tasks'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const task = await updateTeamTask(String(req.params.id), parseTaskInput(req.body, user));
    if (!task) throw notFound(`No task with id ${String(req.params.id)}.`);
    res.json(buildEnvelope({ data: [task], appliedScope: { ...describeScope(user), storage: 'portal task workspace' } }));
  } catch (error) {
    next(error);
  }
});

tasksRouter.delete('/tasks/:id', requireScreen('tasks'), async (req, res, next) => {
  try {
    const user = requireAuthenticatedUser(req);
    const existing = listTeamTasks().find((task) => task.id === String(req.params.id));
    if (!existing) throw notFound(`No task with id ${String(req.params.id)}.`);
    if (user.role !== 'admin' && existing.createdById !== user.userId) {
      throw forbidden('Only the task creator or an administrator can delete this task.');
    }
    const task = await deleteTeamTask(String(req.params.id));
    res.json(buildEnvelope({ data: task ? [task] : [], appliedScope: { ...describeScope(user), storage: 'portal task workspace' } }));
  } catch (error) {
    next(error);
  }
});
