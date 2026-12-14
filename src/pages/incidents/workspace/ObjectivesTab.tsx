import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useIncident } from './IncidentContext';
import { useRecords } from '../../../hooks/useRecords';
import { saveRecord, deleteRecord } from '../../../lib/repo';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, Select, Textarea, statusTone } from '../../../components/ui';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { fmtDateTime, localDateTimeToISO, titleCase } from '../../../lib/utils';
import type { HimtAssignment, IncidentTask, Objective } from '../../../types/domain';

const SECTIONS = ['Command', 'Operations', 'Planning', 'Logistics', 'Finance/Admin'];

export function ObjectivesTab() {
  const { incident, currentPeriod } = useIncident();
  const { rows: assignments } = useRecords<HimtAssignment>('himt_assignments', {
    match: { incident_id: incident.id }
  });
  const { rows: objectives, reload } = useRecords<Objective>('objectives', {
    match: { incident_id: incident.id },
    orderBy: 'priority',
    ascending: true
  });
  const { rows: tasks, reload: reloadTasks } = useRecords<IncidentTask>('incident_tasks', {
    match: { incident_id: incident.id },
    orderBy: 'created_at',
    ascending: true
  });

  const [showObjective, setShowObjective] = useState(false);
  const [objDescription, setObjDescription] = useState('');
  const [objError, setObjError] = useState('');
  const [objSection, setObjSection] = useState('Operations');
  const [showTask, setShowTask] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskError, setTaskError] = useState('');
  const [taskSection, setTaskSection] = useState('Operations');
  const [taskPosition, setTaskPosition] = useState('');
  const [taskDue, setTaskDue] = useState('');
  const [taskDueError, setTaskDueError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Objective | null>(null);

  const activeAssignees = assignments.filter((a) => !a.released_at);

  const addObjective = async (e: FormEvent) => {
    e.preventDefault();
    const description = objDescription.trim();
    if (!description) {
      setObjError('Please enter the objective text — it can’t be blank.');
      return;
    }
    await saveRecord('objectives', {
      incident_id: incident.id,
      operational_period_id: currentPeriod?.id ?? null,
      description,
      priority: objectives.length + 1,
      status: 'open',
      owner_section: objSection
    });
    setObjDescription('');
    setObjError('');
    setShowObjective(false);
    await reload();
  };

  const cycleStatus = async (objective: Objective) => {
    const order: Objective['status'][] = ['open', 'in_progress', 'completed', 'carried_over'];
    const next = order[(order.indexOf(objective.status) + 1) % order.length];
    await saveRecord('objectives', { ...objective, status: next } as unknown as Record<string, unknown>);
    await reload();
  };

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!showTask) return;
    const title = taskTitle.trim();
    if (!title) {
      setTaskError('Please enter the task text — it can’t be blank.');
      return;
    }
    const dueISO = localDateTimeToISO(taskDue);
    if (taskDue && !dueISO) {
      setTaskDueError('Please enter a valid due date and time.');
      return;
    }
    const assignee = activeAssignees.find((a) => a.position_code === taskPosition);
    await saveRecord('incident_tasks', {
      incident_id: incident.id,
      objective_id: showTask,
      title,
      assigned_section: taskSection,
      assigned_position: assignee?.position_title ?? taskPosition,
      detail: assignee ? `Assigned to ${assignee.assignee_name}` : '',
      due_at: dueISO,
      status: 'open'
    });
    setTaskTitle('');
    setTaskError('');
    setTaskDue('');
    setTaskDueError('');
    setShowTask(null);
    await reloadTasks();
  };

  const cycleTask = async (task: IncidentTask) => {
    const order: IncidentTask['status'][] = ['open', 'in_progress', 'blocked', 'done'];
    const next = order[(order.indexOf(task.status) + 1) % order.length];
    await saveRecord('incident_tasks', { ...task, status: next } as unknown as Record<string, unknown>);
    await reloadTasks();
  };

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setShowObjective(true)}><Plus size={16} /> Add Objective</Button>
      </div>

      {objectives.length === 0 ? (
        <EmptyState
          title="No incident objectives yet"
          hint="Objectives set per operational period drive the IAP (HICS 202) and section task assignments."
          action={<Button onClick={() => setShowObjective(true)}>Add First Objective</Button>}
        />
      ) : (
        <div className="space-y-3">
          {objectives.map((objective) => {
            const objectiveTasks = tasks.filter((t) => t.objective_id === objective.id);
            return (
              <Card key={objective.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600/30 text-sm font-bold text-brand-300">
                      {objective.priority}
                    </span>
                    <div>
                      <p className="font-medium text-slate-100">{objective.description}</p>
                      <p className="text-xs text-slate-400">Owner: {objective.owner_section || '—'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={() => void cycleStatus(objective)} title="Click to advance status">
                      <Badge tone={statusTone(objective.status)}>{titleCase(objective.status)}</Badge>
                    </button>
                    <Button size="sm" variant="ghost" onClick={() => { setShowTask(objective.id); setTaskSection(objective.owner_section || 'Operations'); setTaskPosition(''); setTaskDue(''); setTaskDueError(''); }}>
                      <Plus size={14} /> Task
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setDeleteTarget(objective)}>
                      Remove
                    </Button>
                  </div>
                </div>
                {objectiveTasks.length > 0 && (
                  <ul className="mt-3 space-y-1.5 border-t border-slate-700/60 pt-3">
                    {objectiveTasks.map((task) => {
                      const overdue = task.due_at && task.status !== 'done' && new Date(task.due_at).getTime() < Date.now();
                      return (
                      <li key={task.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-slate-800 px-3 py-2 text-sm">
                        <span className="text-slate-200">
                          {task.title}
                          {task.assigned_position && <span className="ml-2 text-xs text-slate-400">{task.assigned_position}</span>}
                          {task.detail && <span className="ml-1 text-xs text-slate-500">· {task.detail}</span>}
                        </span>
                        <div className="flex items-center gap-2">
                          {task.due_at && (
                            <span className={overdue ? 'text-xs font-medium text-amber-400' : 'text-xs text-slate-500'} title={overdue ? 'Past due' : 'Due'}>
                              {overdue ? 'Overdue · ' : 'Due '}{fmtDateTime(task.due_at)}
                            </span>
                          )}
                          <span className="text-xs text-slate-500">{task.assigned_section}</span>
                          <button onClick={() => void cycleTask(task)} title="Click to advance status">
                            <Badge tone={statusTone(task.status)}>{titleCase(task.status)}</Badge>
                          </button>
                        </div>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal open={showObjective} onClose={() => setShowObjective(false)} title="Add Incident Objective">
        <form onSubmit={addObjective} className="space-y-4">
          <Field label="Objective" required>
            <Textarea value={objDescription} onChange={(e) => { setObjDescription(e.target.value); setObjError(''); }} required placeholder="e.g., Establish surge capacity of 20 additional med-surg beds within 4 hours" />
          </Field>
          {objError && <p className="text-sm text-rose-400">{objError}</p>}
          <Field label="Owning Section">
            <Select value={objSection} onChange={(e) => setObjSection(e.target.value)}>
              {SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setShowObjective(false)}>Cancel</Button>
            <Button type="submit">Add Objective</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(showTask)} onClose={() => setShowTask(null)} title="Add Task">
        <form onSubmit={addTask} className="space-y-4">
          <Field label="Task" required>
            <Input value={taskTitle} onChange={(e) => { setTaskTitle(e.target.value); setTaskError(''); }} required placeholder="e.g., Open overflow unit on 4 West" />
          </Field>
          {taskError && <p className="text-sm text-rose-400">{taskError}</p>}
          <Field label="Assigned Section">
            <Select value={taskSection} onChange={(e) => setTaskSection(e.target.value)}>
              {SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </Select>
          </Field>
          <Field label="Assignee (position)">
            <Select value={taskPosition} onChange={(e) => setTaskPosition(e.target.value)}>
              <option value="">— No specific position —</option>
              {activeAssignees.map((a) => (
                <option key={a.id} value={a.position_code}>{a.position_title || titleCase(a.position_code)} — {a.assignee_name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Due (date & time)">
            <Input type="datetime-local" value={taskDue} onChange={(e) => { setTaskDue(e.target.value); setTaskDueError(''); }} />
          </Field>
          {taskDueError && <p className="text-sm text-rose-400">{taskDueError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" type="button" onClick={() => setShowTask(null)}>Cancel</Button>
            <Button type="submit">Add Task</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove objective"
        message={`Remove this objective${deleteTarget ? ` ("${deleteTarget.description.slice(0, 60)}${deleteTarget.description.length > 60 ? '…' : ''}")` : ''}? Its tasks and their status are removed with it. This can't be undone.`}
        confirmLabel="Remove"
        onConfirm={() => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) void deleteRecord('objectives', target.id).then(reload);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
