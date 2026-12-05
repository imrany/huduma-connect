import {useQuery, useQueryClient} from '@tanstack/react-query';
import {
  CheckSquare,
  ClipboardList,
  Plus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import React, {useState} from 'react';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type DepartmentTaskItem,
  type DepartmentTaskPriority,
  type DepartmentTaskStatus,
  type UserProfile,
} from '../lib/api.ts';
import {cn} from '../lib/utils.ts';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';
import {Input, Select, Textarea} from './ui/input.tsx';

export interface DepartmentTasksPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channelSlug: string;
  channelName: string;
  currentUser: UserProfile;
  activeCitizenId?: number | null;
  activeCitizenName?: string | null;
}

const PRIORITY_STYLES: Record<DepartmentTaskPriority, string> = {
  urgent: 'text-red-700 dark:text-red-400',
  high: 'text-amber-700 dark:text-amber-400',
  normal: 'text-neutral-700 dark:text-neutral-300',
  low: 'text-neutral-500 dark:text-neutral-400',
};

const STATUS_LABELS: Record<DepartmentTaskStatus, string> = {
  todo: 'To Do',
  in_progress: 'In Progress',
  blocked: 'Blocked',
  done: 'Done',
};

const PRIORITY_LABELS: Record<DepartmentTaskPriority, string> = {
  urgent: 'Urgent',
  high: 'High',
  normal: 'Normal',
  low: 'Low',
};

export const DepartmentTasksPanel: React.FC<DepartmentTasksPanelProps> = ({
  open,
  onOpenChange,
  channelSlug,
  channelName,
  currentUser,
  activeCitizenId,
  activeCitizenName,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const [filter, setFilter] = useState<'all' | 'mine' | 'citizen' | 'done'>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<DepartmentTaskPriority>('normal');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [dueDate, setDueDate] = useState('');
  const [linkActiveCitizen, setLinkActiveCitizen] = useState(Boolean(activeCitizenId));
  const [creating, setCreating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const tasksQuery = useQuery({
    queryKey: ['department-tasks', channelSlug],
    queryFn: () => api.getDepartmentTasks(channelSlug),
    enabled: open && Boolean(channelSlug),
  });

  const officersQuery = useQuery({
    queryKey: ['channel-officers', channelSlug],
    queryFn: () => api.getChannelOfficers(channelSlug),
    enabled: open && Boolean(channelSlug),
  });

  const tasks = tasksQuery.data?.tasks || [];
  const officers = officersQuery.data?.officers || [];

  const filteredTasks = tasks.filter((task) => {
    if (filter === 'mine') {
      return task.assigneeId === currentUser.id && task.status !== 'done';
    }
    if (filter === 'citizen') {
      return Boolean(activeCitizenId) && task.citizenId === activeCitizenId;
    }
    if (filter === 'done') {
      return task.status === 'done';
    }
    return task.status !== 'done';
  });

  const openCount = tasks.filter((t) => t.status !== 'done').length;
  const myOpenCount = tasks.filter(
    (t) => t.assigneeId === currentUser.id && t.status !== 'done',
  ).length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  const invalidateTasks = async () => {
    await queryClient.invalidateQueries({queryKey: ['department-tasks', channelSlug]});
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || creating) return;
    setCreating(true);
    try {
      await api.createDepartmentTask(channelSlug, {
        title: title.trim(),
        description: description.trim(),
        priority,
        status: 'todo',
        assigneeId: assigneeId ? Number(assigneeId) : null,
        citizenId: linkActiveCitizen && activeCitizenId ? activeCitizenId : null,
        dueDate: dueDate || null,
      });
      setTitle('');
      setDescription('');
      setPriority('normal');
      setDueDate('');
      setComposerOpen(false);
      await invalidateTasks();
      toast.success('Desk task added and shared with department staff.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create task.');
    } finally {
      setCreating(false);
    }
  };

  const handlePatchTask = async (
    task: DepartmentTaskItem,
    patch: {
      status?: DepartmentTaskStatus;
      priority?: DepartmentTaskPriority;
      assigneeId?: number | null;
    },
  ) => {
    setBusyTaskId(task.id);
    try {
      await api.updateDepartmentTask(channelSlug, task.id, patch);
      await invalidateTasks();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update task.');
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleDeleteTask = async (taskId: number) => {
    setBusyTaskId(taskId);
    try {
      await api.deleteDepartmentTask(channelSlug, taskId);
      setConfirmDeleteId(null);
      await invalidateTasks();
      toast.success('Task deleted.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete task.');
    } finally {
      setBusyTaskId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} maxWidthClassName="max-w-2xl">
      <DialogHeader onClose={() => onOpenChange(false)}>
        <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
          <div>
            <DialogTitle className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-red-600" />
              <span>{channelName} Desk Tasks</span>
            </DialogTitle>
            <DialogDescription>
              Internal staff queue · Assign follow-ups among desk officers without exposing notes to citizens.
            </DialogDescription>
          </div>
          <Button
            size="sm"
            onClick={() => {
              setLinkActiveCitizen(Boolean(activeCitizenId));
              setComposerOpen((prev) => !prev);
            }}
          >
            {composerOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {composerOpen ? 'Close form' : 'New task'}
          </Button>
        </div>
      </DialogHeader>

      <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-200 px-6 py-2.5 text-xs dark:border-neutral-800">
        {(
          [
            {id: 'all', label: `Open (${openCount})`},
            {id: 'mine', label: `Assigned to me (${myOpenCount})`},
            ...(activeCitizenId
              ? [{id: 'citizen', label: `Active client`}]
              : []),
            {id: 'done', label: `Completed (${doneCount})`},
          ] as Array<{id: 'all' | 'mine' | 'citizen' | 'done'; label: string}>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={cn(
              'rounded-md px-2.5 py-1 font-semibold tabular-nums transition',
              filter === tab.id
                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <DialogBody className="space-y-4">
        {composerOpen && (
          <form
            onSubmit={(e) => void handleCreateTask(e)}
            className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Task title
                </label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Verify ID printout at Registry Archive"
                  maxLength={140}
                  required
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Assign officer
                </label>
                <Select
                  value={assigneeId}
                  onChange={(e) => setAssigneeId(e.target.value)}
                >
                  <option value="">Unassigned (any officer)</option>
                  {officers.map((off) => (
                    <option key={off.id} value={String(off.id)}>
                      {off.name}
                      {off.id === currentUser.id ? ' (You)' : ''}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Priority
                  </label>
                  <Select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as DepartmentTaskPriority)}
                  >
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="normal">Normal</option>
                    <option value="low">Low</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                    Due date
                  </label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                  Handoff instructions (optional)
                </label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder="Steps, counter number, or reference batch for colleague officers…"
                />
              </div>
            </div>

            {activeCitizenId && (
              <label className="flex items-center gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                <input
                  type="checkbox"
                  checked={linkActiveCitizen}
                  onChange={(e) => setLinkActiveCitizen(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 accent-red-600"
                />
                <span>
                  Link task to active client thread ({activeCitizenName || `Client #${activeCitizenId}`})
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setComposerOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={creating || !title.trim()}>
                {creating ? 'Creating…' : 'Create task'}
              </Button>
            </div>
          </form>
        )}

        {tasksQuery.isLoading ? (
          <div className="py-10 text-center text-xs text-neutral-500">Loading desk tasks…</div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-10 text-center dark:border-neutral-800">
            <CheckSquare className="mx-auto mb-2 h-6 w-6 text-neutral-400" />
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              No tasks in this view
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Create a task to delegate follow-ups, escalations, or archive checks to desk colleagues.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {filteredTasks.map((task) => {
              const busy = busyTaskId === task.id;
              return (
                <div key={task.id} className="space-y-2.5 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'text-[11px] font-bold uppercase tracking-wider',
                            PRIORITY_STYLES[task.priority],
                          )}
                        >
                          {PRIORITY_LABELS[task.priority]}
                        </span>
                        <span className="text-neutral-300 dark:text-neutral-700">·</span>
                        <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                          {STATUS_LABELS[task.status]}
                        </span>
                        {task.citizenName && (
                          <>
                            <span className="text-neutral-300 dark:text-neutral-700">·</span>
                            <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                              Client: {task.citizenName}
                            </span>
                          </>
                        )}
                        {task.dueDate && (
                          <>
                            <span className="text-neutral-300 dark:text-neutral-700">·</span>
                            <span className="font-mono text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
                              Due {task.dueDate}
                            </span>
                          </>
                        )}
                      </div>
                      <h4
                        className={cn(
                          'mt-1 text-sm font-semibold text-black dark:text-white',
                          task.status === 'done' && 'line-through opacity-65',
                        )}
                      >
                        {task.title}
                      </h4>
                      {task.description && (
                        <p className="mt-1 whitespace-pre-wrap text-xs text-neutral-600 dark:text-neutral-400">
                          {task.description}
                        </p>
                      )}
                    </div>

                    {confirmDeleteId === task.id ? (
                      <div className="flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="destructive"
                          disabled={busy}
                          onClick={() => void handleDeleteTask(task.id)}
                        >
                          Delete
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Keep
                        </Button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(task.id)}
                        aria-label={`Delete task ${task.title}`}
                        className="rounded-md p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-red-600 dark:hover:bg-neutral-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <Select
                      aria-label={`Status for ${task.title}`}
                      value={task.status}
                      disabled={busy}
                      onChange={(e) =>
                        void handlePatchTask(task, {
                          status: e.target.value as DepartmentTaskStatus,
                        })
                      }
                      className="h-8 w-auto min-w-[120px] px-2.5 py-1 text-xs"
                    >
                      <option value="todo">To Do</option>
                      <option value="in_progress">In Progress</option>
                      <option value="blocked">Blocked</option>
                      <option value="done">Done</option>
                    </Select>

                    <Select
                      aria-label={`Priority for ${task.title}`}
                      value={task.priority}
                      disabled={busy}
                      onChange={(e) =>
                        void handlePatchTask(task, {
                          priority: e.target.value as DepartmentTaskPriority,
                        })
                      }
                      className="h-8 w-auto min-w-[105px] px-2.5 py-1 text-xs"
                    >
                      <option value="urgent">Urgent</option>
                      <option value="high">High</option>
                      <option value="normal">Normal</option>
                      <option value="low">Low</option>
                    </Select>

                    <Select
                      aria-label={`Assignee for ${task.title}`}
                      value={task.assigneeId ? String(task.assigneeId) : ''}
                      disabled={busy}
                      onChange={(e) =>
                        void handlePatchTask(task, {
                          assigneeId: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="h-8 w-auto min-w-[155px] flex-1 px-2.5 py-1 text-xs"
                    >
                      <option value="">Unassigned</option>
                      {officers.map((off) => (
                        <option key={off.id} value={String(off.id)}>
                          {off.name}
                          {off.id === currentUser.id ? ' (You)' : ''}
                        </option>
                      ))}
                    </Select>

                    {task.assigneeId !== currentUser.id && task.status !== 'done' && (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void handlePatchTask(task, {
                            assigneeId: currentUser.id,
                            status: task.status === 'todo' ? 'in_progress' : task.status,
                          })
                        }
                      >
                        <UserCheck className="h-3 w-3" />
                        Take task
                      </Button>
                    )}
                  </div>

                  <p className="text-[11px] text-neutral-500 dark:text-neutral-500">
                    Added by {task.createdByName || 'Officer'}
                    {task.assigneeName ? ` · Assigned to ${task.assigneeName}` : ' · Unassigned'}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </DialogBody>
    </Dialog>
  );
};
