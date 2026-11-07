import {PortalSelect} from '../components/PortalSelect';
import { SearchField } from "../components/SearchField";
import { describeActiveFilters } from "../lib/filterSummary";
import { OperationsFilters } from "../components/OperationsWorkspace";
import "../components/OperationsWorkspace.css";
import { useSearchParams } from "react-router-dom";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createTask, deleteTask, fetchTasks, fetchTasksReference, updateTask } from "../api/screens/tasks";
import { queryKeys } from "../api/queryKeys";
import type { TeamTask, TeamTaskInput, TeamTaskPriority, TeamTaskStatus } from "../api/types";
import { ApiError } from "../api/client";
import { Badge } from "../components/Badge";
import { EmptyState } from "../components/EmptyState";
import { ErrorBanner } from "../components/ErrorBanner";
import { LoadingSkeleton } from "../components/LoadingSkeleton";
import { DataTable, type ColumnDef } from "../components/DataTable";
import { useAuth } from "../context/AuthContext";
import "./TasksPage.css";

type TaskView = "all" | "mine" | "due-today" | "overdue" | TeamTaskStatus;

interface TaskDraft {
  title: string;
  description: string;
  assignee: string;
  priority: TeamTaskPriority;
  status: TeamTaskStatus;
  dueDate: string;
  dueTime: string;
  followUpMode: 'none' | 'hourly' | 'daily' | 'after-hours' | 'date';
  followUpAudience: 'team' | 'user'; followUpUserId: string; followUpHours: number; followUpDate: string;

}

const PRIORITY_ORDER: Record<TeamTaskPriority, number> = { urgent: 0, high: 1, normal: 2, low: 3 };
const STATUS_LABEL: Record<TeamTaskStatus, string> = { todo: "To do", "in-progress": "In progress", blocked: "Blocked", done: "Done" };

function viewLabel(view: TaskView): string {
  if (view === "all") return "All tasks";
  if (view === "mine") return "My work";
  if (view === "due-today") return "Due today";
  if (view === "overdue") return "Overdue";
  return STATUS_LABEL[view];
}

function localDateValue(date = new Date()): string {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function emptyDraft(): TaskDraft {
  return { title: "", description: "", assignee: "", priority: "normal", status: "todo", dueDate: "", dueTime: "17:00", followUpMode: "none", followUpAudience: "user", followUpUserId: "", followUpHours: 5, followUpDate: "" };
}

function inputFromDraft(draft: TaskDraft, currentUserId: string): TeamTaskInput {
  const dueAtUtc = draft.dueDate
    ? new Date(`${draft.dueDate}T${draft.dueTime || "17:00"}:00`).toISOString()
    : null;
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    assignee: draft.assignee.trim(),
    priority: draft.priority,
    status: draft.status,
    dueAtUtc,
    followUp: draft.followUpMode === 'none' ? null : { mode:draft.followUpMode, audience:draft.followUpAudience, userId:draft.followUpAudience==='user' ? draft.followUpUserId || currentUserId : null, hours:draft.followUpHours, atUtc:draft.followUpMode==='date' ? new Date(draft.followUpDate).toISOString() : null },
  };
}

function draftFromTask(task: TeamTask): TaskDraft {
  const due = task.dueAtUtc ? new Date(task.dueAtUtc) : null;
  return {
    followUpMode: task.followUp?.mode ?? 'none', followUpAudience: task.followUp?.audience ?? 'user', followUpUserId: task.followUp?.userId ?? '', followUpHours: task.followUp?.hours ?? 5,
    followUpDate: task.followUp?.atUtc ? new Date(Date.parse(task.followUp.atUtc) - new Date(task.followUp.atUtc).getTimezoneOffset()*60000).toISOString().slice(0,16) : '',
    title: task.title,
    description: task.description,
    assignee: task.assignee,
    priority: task.priority,
    status: task.status,
    dueDate: due ? localDateValue(due) : "",
    dueTime: due ? `${String(due.getHours()).padStart(2, "0")}:${String(due.getMinutes()).padStart(2, "0")}` : "17:00",
  };
}

function isOverdue(task: TeamTask, now = Date.now()): boolean {
  return task.status !== "done" && Boolean(task.dueAtUtc && new Date(task.dueAtUtc).getTime() < now);
}

function isDueToday(task: TeamTask): boolean {
  return Boolean(task.dueAtUtc && localDateValue(new Date(task.dueAtUtc)) === localDateValue());
}

function dueLabel(task: TeamTask): string {
  if (!task.dueAtUtc) return "No ETA";
  const due = new Date(task.dueAtUtc);
  const time = due.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (isDueToday(task)) return `Today · ${time}`;
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  if (localDateValue(due) === localDateValue(tomorrow)) return `Tomorrow · ${time}`;
  return due.toLocaleString([], { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function taskInput(task: TeamTask, status = task.status): TeamTaskInput {
  return { title: task.title, description: task.description, assignee: task.assignee, priority: task.priority, status, dueAtUtc: task.dueAtUtc, followUp: task.followUp ?? null };
}

export function TasksPage() {
  const [searchParams] = useSearchParams();
  const openedFollowUp = useRef<string | null>(null);
  const [customAssignee, setCustomAssignee] = useState(false);
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const editorRef = useRef<HTMLElement | null>(null);
  const [view, setView] = useState<TaskView>("all");
  const [search, setSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState<"all" | TeamTaskPriority>("all");
  const [draft, setDraft] = useState<TaskDraft>(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const tasksQuery = useQuery({ queryKey: queryKeys.tasks(), queryFn: ({ signal }) => fetchTasks(signal), staleTime: 15_000, refetchInterval: 15_000 });
  const referenceQuery = useQuery({ queryKey: queryKeys.tasksReference(), queryFn: ({ signal }) => fetchTasksReference(signal), staleTime: 5 * 60_000 });
  const tasks = useMemo(() => tasksQuery.data?.data ?? [], [tasksQuery.data?.data]);
  // Real portal users only — this is the dropdown offered when assigning a task, so it never
  // suggests a name that can't actually be picked out of a Windows/AD-backed team list.
  const teamMembers = useMemo(() => referenceQuery.data?.data[0]?.teamMembers ?? [], [referenceQuery.data]);
  const suggestedAssignees = useMemo(() => [...new Set([
    ...teamMembers.map((member) => member.name),
    ...tasks.map((task) => task.assignee),
    "Ibrahim",
  ].filter(Boolean))].sort(), [teamMembers, tasks]);
  const currentIdentities = useMemo(() => new Set([user?.displayName, user?.email].filter(Boolean).map((value) => String(value).toLocaleLowerCase())), [user?.displayName, user?.email]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase();
    return tasks.filter((task) => {
      if (view === "mine" && ![task.assignee, task.createdByName, task.createdByEmail].some((value) => currentIdentities.has(value.toLocaleLowerCase()))) return false;
      if (view === "due-today" && (task.status === "done" || !isDueToday(task))) return false;
      if (view === "overdue" && !isOverdue(task)) return false;
      if (!(["all", "mine", "due-today", "overdue"] as TaskView[]).includes(view) && task.status !== view) return false;
      if (assigneeFilter !== "all" && task.assignee !== assigneeFilter) return false;
      if (priorityFilter !== "all" && task.priority !== priorityFilter) return false;
      if (needle && ![task.title, task.description, task.assignee, task.createdByName].some((value) => value.toLocaleLowerCase().includes(needle))) return false;
      return true;
    }).sort((left, right) => {
      const overdueDifference = Number(isOverdue(right)) - Number(isOverdue(left));
      if (overdueDifference) return overdueDifference;
      const priorityDifference = PRIORITY_ORDER[left.priority] - PRIORITY_ORDER[right.priority];
      if (priorityDifference) return priorityDifference;
      if (left.dueAtUtc && right.dueAtUtc) return left.dueAtUtc.localeCompare(right.dueAtUtc);
      if (left.dueAtUtc) return -1;
      if (right.dueAtUtc) return 1;
      return right.updatedAtUtc.localeCompare(left.updatedAtUtc);
    });
  }, [assigneeFilter, currentIdentities, priorityFilter, search, tasks, view]);

  const saveMutation = useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: TeamTaskInput }) => id ? updateTask(id, input) : createTask(input),
    onSuccess: async () => {
      setDraft(emptyDraft()); setEditingId(null); setActionError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.tasks() });
    },
    onError: (error) => setActionError(error instanceof Error ? error.message : "The task could not be saved."),
  });
  const statusMutation = useMutation({
    mutationFn: ({ task, status }: { task: TeamTask; status: TeamTaskStatus }) => updateTask(task.id, taskInput(task, status)),
    onSuccess: async () => { setActionError(null); await queryClient.invalidateQueries({ queryKey: queryKeys.tasks() }); },
    onError: (error) => setActionError(error instanceof Error ? error.message : "The task status could not be updated."),
  });
  const deleteMutation = useMutation({
    mutationFn: deleteTask,
    onSuccess: async () => { setActionError(null); await queryClient.invalidateQueries({ queryKey: queryKeys.tasks() }); },
    onError: (error) => setActionError(error instanceof Error ? error.message : "The task could not be deleted."),
  });

  function save(event: FormEvent) {
    event.preventDefault(); setActionError(null);
    if (!draft.title.trim()) { setActionError("Enter a clear task title."); return; }
    if (!draft.assignee.trim()) { setActionError("Choose or enter an assignee."); return; }
    if (draft.followUpMode === 'date' && (!draft.followUpDate || !Number.isFinite(Date.parse(draft.followUpDate)))) {setActionError('Choose a follow-up date and time.');return;}
    saveMutation.mutate({ id: editingId, input: inputFromDraft(draft, user?.id ?? '') });
  }

  function beginCreate() {
    setCustomAssignee(false); setEditingId(null); setDraft(emptyDraft()); setActionError(null);
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function useSample() {
    setEditingId(null);
    setDraft({ ...emptyDraft(), title: "Call Saied", description: "Follow up and record the agreed next action.", assignee: "Ibrahim", priority: "normal", status: "todo", dueDate: localDateValue(), dueTime: "17:00" });
  }

  function beginEdit(task: TeamTask) {
    setEditingId(task.id); setDraft(draftFromTask(task)); setActionError(null);
    editorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const selectedTaskId = searchParams.get('taskId');
  const createRequested=searchParams.get('create')==='1';
  const requestedTitle=searchParams.get('title')??'';
  const requestedDetails=searchParams.get('details')??'';
  const openedCreate=useRef(false);
  useEffect(()=>{if(!createRequested||openedCreate.current)return;openedCreate.current=true;beginCreate();if(requestedTitle||requestedDetails)setDraft(current=>({...current,title:requestedTitle,description:requestedDetails}));},[createRequested,requestedDetails,requestedTitle]);
  useEffect(() => {
    if (!selectedTaskId || openedFollowUp.current === selectedTaskId) return;
    const task = tasks.find(item => item.id === selectedTaskId);
    if (!task) return;
    openedFollowUp.current = selectedTaskId;setEditingId(task.id);setDraft(draftFromTask(task));
    editorRef.current?.scrollIntoView({ behavior:'smooth',block:'start' });
  }, [selectedTaskId,tasks]);

  const openCount = tasks.filter((task) => task.status !== "done").length;
  const dueTodayCount = tasks.filter((task) => task.status !== "done" && isDueToday(task)).length;
  const overdueCount = tasks.filter((task) => isOverdue(task)).length;
  const doneCount = tasks.filter((task) => task.status === "done").length;

  const taskColumns:ColumnDef<TeamTask>[]=[
    {key:'task',label:'Task',render:task=><><strong>{task.title}</strong>{task.description&&<p>{task.description}</p>}<small>Assigned by {task.createdByName}<br/>Updated {new Date(task.updatedAtUtc).toLocaleString()}</small></>,sortAccessor:task=>task.title},
    {key:'owner',label:'Owner',render:task=>task.assignee,sortAccessor:task=>task.assignee},
    {key:'priority',label:'Priority',render:task=><Badge tone={task.priority==='urgent'?'bad':task.priority==='high'?'warn':'neutral'}>{task.priority}</Badge>,sortAccessor:task=>PRIORITY_ORDER[task.priority]},
    {key:'status',label:'Status',render:task=><><Badge tone={task.status==='done'?'good':task.status==='blocked'?'bad':task.status==='in-progress'?'info':'neutral'}>{STATUS_LABEL[task.status]}</Badge><PortalSelect aria-label={`Status for ${task.title}`} value={task.status} disabled={statusMutation.isPending} onChange={event=>statusMutation.mutate({task,status:event.target.value as TeamTaskStatus})}><option value="todo">To do</option><option value="in-progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option></PortalSelect></>,sortAccessor:task=>task.status},
    {key:'eta',label:'ETA',render:task=><span className={isOverdue(task)?'task-due is-overdue':isDueToday(task)?'task-due is-today':'task-due'}>{isOverdue(task)?'Overdue · ':''}{dueLabel(task)}</span>,sortAccessor:task=>task.dueAtUtc??''},
    {key:'followup',label:'Next follow-up',render:task=>task.followUp?<><strong>{task.followUp.mode==='after-hours'?`After ${task.followUp.hours} hours`:task.followUp.mode}</strong><small>{task.followUp.audience==='team'?'All team':'Selected user'}</small><small>{task.nextFollowUpAtUtc?new Date(task.nextFollowUpAtUtc).toLocaleString():'Delivered / stopped'}</small></>:'None',sortAccessor:task=>task.nextFollowUpAtUtc??''},
    {key:'actions',label:'Actions',render:task=><div className="operations-task-actions"><button type="button" className="btn btn--ghost" onClick={()=>beginEdit(task)}>Edit</button>{(user?.role==='admin'||task.createdById===user?.id)&&<button type="button" className="btn btn--ghost" disabled={deleteMutation.isPending} onClick={()=>deleteMutation.mutate(task.id)}>Delete</button>}</div>}
  ];
  return <div className="tasks-page operations-workspace">
    <section className="tasks-hero">
      <div><span><i /> Team execution workspace</span><h1>Team Tasks</h1><p>Assign operational actions, agree the ETA, and keep every handoff visible until it is completed.</p></div>
      <div className="tasks-hero__actions"><button type="button" className="btn btn--secondary" onClick={() => void tasksQuery.refetch()}>Refresh</button><button type="button" className="btn btn--primary" onClick={beginCreate}>+ Add task</button></div>
    </section>

    <section className="tasks-kpis" aria-label="Task summary">
      <button type="button" className={view === "all" ? "is-active" : ""} onClick={() => setView("all")}><span>Open work</span><strong>{openCount}</strong><small>Across the team</small></button>
      <button type="button" className={view === "due-today" ? "is-active" : ""} onClick={() => setView("due-today")}><span>Due today</span><strong>{dueTodayCount}</strong><small>Needs attention today</small></button>
      <button type="button" className={`${overdueCount ? "is-danger" : ""}${view === "overdue" ? " is-active" : ""}`} onClick={() => setView("overdue")}><span>Overdue</span><strong>{overdueCount}</strong><small>{overdueCount ? "Follow up now" : "Nothing late"}</small></button>
      <button type="button" className={view === "done" ? "is-active" : ""} onClick={() => setView("done")}><span>Completed</span><strong>{doneCount}</strong><small>Closed tasks</small></button>
    </section>

<OperationsFilters label="Task filters" count={filtered.length} active={describeActiveFilters({search,assignee:assigneeFilter,priority:priorityFilter,view},{search:"Search",assignee:"Owner",priority:"Priority",view:"View"})} onReset={()=>{setSearch("");setAssigneeFilter("all");setPriorityFilter("all");setView("all");}}>
    <section className="tasks-toolbar">
      <div className="tasks-view-tabs" role="tablist">{(["all", "mine", "todo", "in-progress", "blocked", "done"] as TaskView[]).map((item) => <button key={item} type="button" className={view === item ? "is-active" : ""} onClick={() => setView(item)}>{viewLabel(item)}</button>)}</div>
      <label className="tasks-search"><SearchField label="Search tasks" value={search} onChange={setSearch} placeholder="Search title, details or owner"/></label>
      <PortalSelect aria-label="Filter by assignee" value={assigneeFilter} onChange={(event) => setAssigneeFilter(event.target.value)}><option value="all">All assignees</option>{suggestedAssignees.map((name) => <option key={name} value={name}>{name}</option>)}</PortalSelect>
      <PortalSelect aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as "all" | TeamTaskPriority)}><option value="all">All priorities</option><option value="urgent">Urgent</option><option value="high">High</option><option value="normal">Normal</option><option value="low">Low</option></PortalSelect>
    </section>
</OperationsFilters>

    {actionError && <ErrorBanner message={actionError} onRetry={() => { setActionError(null); void tasksQuery.refetch(); }} />}
    {tasksQuery.isError && <ErrorBanner message={tasksQuery.error instanceof ApiError ? tasksQuery.error.message : "Tasks could not be loaded."} onRetry={() => void tasksQuery.refetch()} />}

    <div className="tasks-layout">
      <section className="tasks-list-panel">
        <header><div><span>Team queue</span><h2>{filtered.length} task{filtered.length === 1 ? "" : "s"}</h2></div><small>Sorted by risk, priority and ETA</small></header>
        {tasksQuery.isPending && <LoadingSkeleton rows={7} />}
        {!tasksQuery.isPending && filtered.length === 0 && <EmptyState message={tasks.length ? "No tasks match these filters." : "No tasks yet. Add the first team assignment from the panel."} />}
        <div className="tasks-list"><DataTable caption="Team task queue" columns={taskColumns} rows={filtered} getRowId={task=>task.id} rowClassName={task=>isOverdue(task)?'operations-task-overdue':undefined}/></div>
      </section>

      <section className="task-editor" ref={editorRef}>
        <header><div><span>{editingId ? "Edit assignment" : "New assignment"}</span><h2>{editingId ? "Update task" : "Assign work"}</h2></div>{!editingId && <button type="button" onClick={useSample}>Use sample</button>}</header>
        <form onSubmit={save}>
          <label className="task-editor__wide"><span>Task</span><input autoFocus={Boolean(editingId)} value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder="Example: Call Saied" maxLength={180} /></label>
          <label className="task-editor__wide"><span>Details</span><textarea value={draft.description} onChange={(event) => setDraft((current) => ({ ...current, description: event.target.value }))} placeholder="Add context, the expected outcome, or a link to supporting evidence." maxLength={3000} /></label>
          {(() => {
            const isKnownMember = teamMembers.some((member) => member.name === draft.assignee);
            const selectValue = customAssignee ? "__custom__" : isKnownMember ? draft.assignee : draft.assignee ? "__custom__" : "";
            return (
              <label className="task-editor__wide">
                <span>Assign to</span>
                <PortalSelect
                  value={selectValue}
                  onChange={(event) => { setCustomAssignee(event.target.value === "__custom__"); setDraft((current) => ({ ...current, assignee: event.target.value === "__custom__" ? "" : event.target.value })); }}
                >
                  <option value="" disabled>Choose a team member…</option>
                  {teamMembers.map((member) => <option key={member.id} value={member.name}>{member.name} · {member.role.replace("_", " ")}</option>)}
                  <option value="__custom__">Other (type a name)…</option>
                </PortalSelect>
                {selectValue === "__custom__" && <input className="task-editor__custom-assignee" autoFocus value={draft.assignee} onChange={(event) => setDraft((current) => ({ ...current, assignee: event.target.value }))} placeholder="Type the assignee's name" maxLength={120} />}
              </label>
            );
          })()}
          <label><span>ETA date</span><input type="date" value={draft.dueDate} onChange={(event) => setDraft((current) => ({ ...current, dueDate: event.target.value }))} /></label>
          <label><span>ETA time</span><input type="time" value={draft.dueTime} disabled={!draft.dueDate} onChange={(event) => setDraft((current) => ({ ...current, dueTime: event.target.value }))} /></label>
          <div className="task-editor__quick task-editor__wide"><button type="button" onClick={() => setDraft((current) => ({ ...current, dueDate: localDateValue(), dueTime: "17:00" }))}>Due today</button><button type="button" onClick={() => { const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1); setDraft((current) => ({ ...current, dueDate: localDateValue(tomorrow), dueTime: "17:00" })); }}>Due tomorrow</button><button type="button" onClick={() => setDraft((current) => ({ ...current, dueDate: "" }))}>No ETA</button></div>
          <label><span>Priority</span><PortalSelect value={draft.priority} onChange={(event) => setDraft((current) => ({ ...current, priority: event.target.value as TeamTaskPriority }))}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></PortalSelect></label>
          <label><span>Status</span><PortalSelect value={draft.status} onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as TeamTaskStatus }))}><option value="todo">To do</option><option value="in-progress">In progress</option><option value="blocked">Blocked</option><option value="done">Done</option></PortalSelect></label>
          <fieldset className="task-follow-up task-editor__wide"><legend>Follow-up notifications</legend>
            <label><span>Schedule</span><PortalSelect aria-label="Schedule" value={draft.followUpMode} onChange={e=>setDraft(current=>({...current,followUpMode:e.target.value as TaskDraft['followUpMode']}))}><option value="none">No follow-up</option><option value="hourly">Every hour</option><option value="daily">Every day (24 hours)</option><option value="after-hours">Once after a number of hours</option><option value="date">Specific date and time</option></PortalSelect></label>
            {draft.followUpMode !== 'none' && <>
              {draft.followUpMode==='after-hours' && <label><span>After hours</span><input aria-label="After hours" type="number" min={1} max={8760} value={draft.followUpHours} onChange={e=>setDraft(current=>({...current,followUpHours:Number(e.target.value)}))} /></label>}
              {draft.followUpMode==='date' && <label><span>Follow-up date and time (your PC time)</span><input type="datetime-local" value={draft.followUpDate} onChange={e=>setDraft(current=>({...current,followUpDate:e.target.value}))} /></label>}
              <label><span>Notify</span><PortalSelect aria-label="Notify" value={draft.followUpAudience} onChange={e=>setDraft(current=>({...current,followUpAudience:e.target.value as 'team'|'user'}))}><option value="user">Only one user</option><option value="team">All team members</option></PortalSelect></label>
              {draft.followUpAudience==='user' && <label><span>User</span><PortalSelect value={draft.followUpUserId||user?.id||''} onChange={e=>setDraft(current=>({...current,followUpUserId:e.target.value}))}>{teamMembers.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}</PortalSelect></label>}
              <p>Alerts appear in the bell and can use desktop notifications. Each user acknowledges their own follow-up. Completing the task stops reminders.</p>
            </>}
          </fieldset>
          <div className="task-editor__footer task-editor__wide">{editingId && <button type="button" className="btn btn--ghost" onClick={() => { setEditingId(null); setDraft(emptyDraft()); }}>Cancel</button>}<button type="submit" className="btn btn--primary" disabled={saveMutation.isPending}>{saveMutation.isPending ? "Saving…" : editingId ? "Save changes" : "Create task"}</button></div>
        </form>
        <footer><span>Shared workspace</span><p>Tasks are stored by the portal server and never written to the production DMA database.</p></footer>
      </section>
    </div>
  </div>;
}
