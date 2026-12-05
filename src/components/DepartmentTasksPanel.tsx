import {useQuery, useQueryClient} from '@tanstack/react-query';
import {
  Check,
  CheckSquare,
  ChevronDown,
  ClipboardList,
  MessageSquare,
  Plus,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import {useToast} from '../context/ToastContext.tsx';
import {
  api,
  type DepartmentTaskAssignee,
  type DepartmentTaskItem,
  type DepartmentTaskPriority,
  type DepartmentTaskStatus,
  type InquirySummary,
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
  accentColor?: string;
  currentUser: UserProfile;
  unresolvedInquiries?: InquirySummary[];
  activeCitizenId?: number | null;
  activeCitizenName?: string | null;
  onSelectCitizen?: (citizenId: number) => void;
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

function normalizeHexAccent(raw?: string | null): string {
  const value = (raw || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#DC2626';
}

function contrastTextForHex(hex: string): '#000000' | '#FFFFFF' {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.62 ? '#000000' : '#FFFFFF';
}

function getTaskAssigneeIds(task: DepartmentTaskItem): number[] {
  if (Array.isArray(task.assigneeIds) && task.assigneeIds.length > 0) {
    return task.assigneeIds;
  }
  if (Array.isArray(task.assignees) && task.assignees.length > 0) {
    return task.assignees.map((a) => a.id);
  }
  return typeof task.assigneeId === 'number' ? [task.assigneeId] : [];
}

function getTaskAssignees(
  task: DepartmentTaskItem,
  officers: Array<{id: number; name: string; avatarColor: string; avatarUrl: string | null}>,
): DepartmentTaskAssignee[] {
  if (Array.isArray(task.assignees) && task.assignees.length > 0) {
    return task.assignees;
  }
  const ids = getTaskAssigneeIds(task);
  if (ids.length === 0) return [];
  const officerMap = new Map(officers.map((o) => [o.id, o]));
  return ids.map((id) => {
    const match = officerMap.get(id);
    if (match) {
      return {
        id: match.id,
        name: match.name,
        avatarColor: match.avatarColor,
        avatarUrl: match.avatarUrl,
      };
    }
    return {
      id,
      name: id === task.assigneeId && task.assigneeName ? task.assigneeName : `Officer #${id}`,
      avatarColor: id === task.assigneeId ? task.assigneeAvatarColor : null,
      avatarUrl: id === task.assigneeId ? task.assigneeAvatarUrl : null,
    };
  });
}

export const DepartmentTasksPanel: React.FC<DepartmentTasksPanelProps> = ({
  open,
  onOpenChange,
  channelSlug,
  channelName,
  accentColor,
  currentUser,
  unresolvedInquiries = [],
  activeCitizenId,
  activeCitizenName,
  onSelectCitizen,
}) => {
  const queryClient = useQueryClient();
  const toast = useToast();

  const accent = normalizeHexAccent(accentColor);
  const accentText = contrastTextForHex(accent);

  const defaultCitizenValue = useMemo(() => {
    if (
      activeCitizenId &&
      unresolvedInquiries.some((inq) => inq.citizenId === activeCitizenId)
    ) {
      return String(activeCitizenId);
    }
    if (unresolvedInquiries.length > 0) {
      return String(unresolvedInquiries[0].citizenId);
    }
    return '';
  }, [activeCitizenId, unresolvedInquiries]);

  const [filter, setFilter] = useState<'all' | 'mine' | 'citizen' | 'done'>('all');
  const [composerOpen, setComposerOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<DepartmentTaskPriority>('normal');
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [selectedCitizenId, setSelectedCitizenId] = useState<string>(defaultCitizenValue);
  const [dueDate, setDueDate] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [openAssigneePickerId, setOpenAssigneePickerId] = useState<number | null>(null);

  useEffect(() => {
    if (!open) {
      setOpenAssigneePickerId(null);
      return;
    }
    setSelectedCitizenId((prev) => {
      if (
        prev &&
        unresolvedInquiries.some((inq) => String(inq.citizenId) === prev)
      ) {
        return prev;
      }
      return defaultCitizenValue;
    });
  }, [open, defaultCitizenValue, unresolvedInquiries]);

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
    const taskAssigneeIds = getTaskAssigneeIds(task);
    if (filter === 'mine') {
      return taskAssigneeIds.includes(currentUser.id) && task.status !== 'done';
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
    (t) => getTaskAssigneeIds(t).includes(currentUser.id) && t.status !== 'done',
  ).length;
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  const invalidateTasks = async () => {
    await queryClient.invalidateQueries({queryKey: ['department-tasks', channelSlug]});
  };

  const toggleComposerOfficer = (officerId: number) => {
    setAssigneeIds((prev) =>
      prev.includes(officerId) ? prev.filter((id) => id !== officerId) : [...prev, officerId],
    );
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const citizenIdNum = Number(selectedCitizenId);
    if (!title.trim() || !Number.isInteger(citizenIdNum) || citizenIdNum <= 0 || creating) {
      if (!selectedCitizenId) {
        toast.warning('Select an unresolved client chat to link with this task.');
      }
      return;
    }
    setCreating(true);
    try {
      await api.createDepartmentTask(channelSlug, {
        title: title.trim(),
        description: description.trim(),
        priority,
        status: 'todo',
        assigneeIds,
        citizenId: citizenIdNum,
        dueDate: dueDate || null,
      });
      setTitle('');
      setDescription('');
      setPriority('normal');
      setAssigneeIds([]);
      setDueDate('');
      setComposerOpen(false);
      await invalidateTasks();
      toast.success('Desk task added and linked to client chat.');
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
      assigneeIds?: number[];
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

  const handleToggleTaskOfficer = async (task: DepartmentTaskItem, officerId: number) => {
    const currentIds = getTaskAssigneeIds(task);
    const nextIds = currentIds.includes(officerId)
      ? currentIds.filter((id) => id !== officerId)
      : [...currentIds, officerId];
    await handlePatchTask(task, {assigneeIds: nextIds});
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

  const hasUnresolvedChats = unresolvedInquiries.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      maxWidthClassName="max-w-2xl"
      style={{borderTopColor: accent, borderTopWidth: '3px'}}
    >
      <DialogHeader
        onClose={() => onOpenChange(false)}
        style={{backgroundColor: `${accent}0D`}}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
          <div>
            <DialogTitle className="flex items-center gap-2">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-md"
                style={{backgroundColor: `${accent}1F`, color: accent}}
              >
                <ClipboardList className="h-3.5 w-3.5" />
              </span>
              <span>{channelName} Desk Tasks</span>
            </DialogTitle>
            <DialogDescription>
              Internal staff queue · Link unresolved client chats and assign one or more officers in real time.
            </DialogDescription>
          </div>
          <Button
            size="sm"
            style={
              composerOpen
                ? undefined
                : {backgroundColor: accent, borderColor: accent, color: accentText}
            }
            variant={composerOpen ? 'outline' : 'primary'}
            onClick={() => {
              if (!composerOpen) {
                setSelectedCitizenId(defaultCitizenValue);
              }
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
              ? [
                  {
                    id: 'citizen',
                    label: activeCitizenName ? activeCitizenName.split(' ')[0] : 'Active client',
                  },
                ]
              : []),
            {id: 'done', label: `Completed (${doneCount})`},
          ] as Array<{id: 'all' | 'mine' | 'citizen' | 'done'; label: string}>
        ).map((tab) => {
          const isActive = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              style={isActive ? {backgroundColor: accent, color: accentText} : undefined}
              className={cn(
                'rounded-md px-2.5 py-1 font-semibold tabular-nums transition',
                !isActive &&
                  'text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white',
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <DialogBody className="space-y-4">
        {composerOpen && (
          <form
            onSubmit={(e) => void handleCreateTask(e)}
            style={{borderLeftColor: accent, borderLeftWidth: '3px'}}
            className="space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/80 p-4 dark:border-neutral-800 dark:bg-neutral-900/60"
          >
            {!hasUnresolvedChats ? (
              <div className="rounded-lg border border-dashed border-neutral-300 bg-white px-4 py-3 text-xs text-neutral-600 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300">
                No unresolved client chats in this department right now. Every desk task must be linked to an open client inquiry.
              </div>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Unresolved client chat *
                    </label>
                    <Select
                      required
                      value={selectedCitizenId}
                      onChange={(e) => setSelectedCitizenId(e.target.value)}
                    >
                      <option value="" disabled>
                        Select an unresolved client chat…
                      </option>
                      {unresolvedInquiries.map((inq) => {
                        const preview = inq.lastMessage
                          ? ` — ${inq.lastMessage.slice(0, 46)}${inq.lastMessage.length > 46 ? '…' : ''}`
                          : '';
                        const pri =
                          inq.priority && inq.priority !== 'normal'
                            ? ` [${inq.priority.toUpperCase()}]`
                            : '';
                        return (
                          <option key={inq.citizenId} value={String(inq.citizenId)}>
                            {inq.citizenName}
                            {pri}
                            {preview}
                          </option>
                        );
                      })}
                    </Select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                      Task title *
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

                  <div className="sm:col-span-2">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-neutral-700 dark:text-neutral-300">
                        Assign officers ({assigneeIds.length === 0 ? 'Unassigned' : `${assigneeIds.length} selected`})
                      </label>
                      {assigneeIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setAssigneeIds([])}
                          className="text-[11px] font-semibold text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                        >
                          Clear all
                        </button>
                      )}
                    </div>
                    {officers.length === 0 ? (
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        No active officers found for this desk.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {officers.map((off) => {
                          const selected = assigneeIds.includes(off.id);
                          return (
                            <button
                              key={off.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleComposerOfficer(off.id)}
                              style={
                                selected
                                  ? {
                                      backgroundColor: `${accent}1A`,
                                      borderColor: accent,
                                      color: accent,
                                    }
                                  : undefined
                              }
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                                !selected &&
                                  'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 hover:text-black dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300 dark:hover:border-neutral-600',
                              )}
                            >
                              <span
                                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                                style={{backgroundColor: off.avatarColor || accent}}
                              >
                                {off.name.trim().charAt(0).toUpperCase()}
                              </span>
                              <span>
                                {off.name}
                                {off.id === currentUser.id ? ' (You)' : ''}
                              </span>
                              {selected && <Check className="h-3 w-3 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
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

                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setComposerOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    style={{backgroundColor: accent, borderColor: accent, color: accentText}}
                    disabled={creating || !title.trim() || !selectedCitizenId}
                  >
                    {creating ? 'Creating…' : 'Create task'}
                  </Button>
                </div>
              </>
            )}
          </form>
        )}

        {tasksQuery.isLoading ? (
          <div className="py-10 text-center text-xs text-neutral-500">Loading desk tasks…</div>
        ) : filteredTasks.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-300 px-6 py-10 text-center dark:border-neutral-800">
            <CheckSquare className="mx-auto mb-2 h-6 w-6" style={{color: accent}} />
            <p className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              No tasks in this view
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Create a task linked to an unresolved client chat to coordinate work among one or multiple officers.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
            {filteredTasks.map((task) => {
              const busy = busyTaskId === task.id;
              const isChatResolved = task.citizenChatStatus === 'resolved';
              const assignedIds = getTaskAssigneeIds(task);
              const assignedOfficers = getTaskAssignees(task, officers);
              const isMine = assignedIds.includes(currentUser.id);
              const pickerOpen = openAssigneePickerId === task.id;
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
                        {task.citizenId && task.citizenName && (
                          <>
                            <span className="text-neutral-300 dark:text-neutral-700">·</span>
                            {onSelectCitizen ? (
                              <button
                                type="button"
                                onClick={() => onSelectCitizen(task.citizenId!)}
                                title="Open linked client chat"
                                className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                                style={{color: isChatResolved ? '#059669' : accent}}
                              >
                                <MessageSquare className="h-3 w-3 shrink-0" />
                                <span>{task.citizenName}</span>
                                <span className="text-[10px] font-medium opacity-80">
                                  ({isChatResolved ? 'Resolved' : 'Unresolved'})
                                </span>
                              </button>
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-xs font-semibold"
                                style={{color: isChatResolved ? '#059669' : accent}}
                              >
                                <MessageSquare className="h-3 w-3 shrink-0" />
                                <span>
                                  {task.citizenName} ({isChatResolved ? 'Resolved' : 'Unresolved'})
                                </span>
                              </span>
                            )}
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

                  {/* Assigned officers chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {assignedOfficers.length === 0 ? (
                      <span className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">
                        No officers assigned yet
                      </span>
                    ) : (
                      assignedOfficers.map((off) => (
                        <span
                          key={off.id}
                          style={{
                            backgroundColor: `${accent}12`,
                            borderColor: `${accent}33`,
                          }}
                          className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold text-neutral-800 dark:text-neutral-200"
                        >
                          <span
                            className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[8px] font-bold text-white"
                            style={{backgroundColor: off.avatarColor || accent}}
                          >
                            {off.name.trim().charAt(0).toUpperCase()}
                          </span>
                          <span>
                            {off.name}
                            {off.id === currentUser.id ? ' (You)' : ''}
                          </span>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleTaskOfficer(task, off.id)}
                            aria-label={`Remove ${off.name} from ${task.title}`}
                            className="ml-0.5 rounded p-0.5 text-neutral-400 transition hover:bg-black/5 hover:text-black dark:hover:bg-white/10 dark:hover:text-white"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </span>
                      ))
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
                      className="h-8 w-auto min-w-[118px] px-2.5 py-1 text-xs"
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
                      className="h-8 w-auto min-w-[100px] px-2.5 py-1 text-xs"
                    >
                      <option value="urgent">Urgent</option>
                      <option value="high">High</option>
                      <option value="normal">Normal</option>
                      <option value="low">Low</option>
                    </Select>

                    <button
                      type="button"
                      disabled={busy}
                      aria-expanded={pickerOpen}
                      onClick={() =>
                        setOpenAssigneePickerId((prev) => (prev === task.id ? null : task.id))
                      }
                      className={cn(
                        'inline-flex h-8 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs font-semibold text-neutral-700 transition hover:border-neutral-400 hover:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-neutral-600',
                        pickerOpen && 'ring-1 ring-neutral-400 dark:ring-neutral-600',
                      )}
                    >
                      <Users className="h-3.5 w-3.5" style={{color: accent}} />
                      <span>
                        {assignedOfficers.length === 0
                          ? 'Assign officers'
                          : `Officers (${assignedOfficers.length})`}
                      </span>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 transition-transform',
                          pickerOpen && 'rotate-180',
                        )}
                      />
                    </button>

                    {!isMine && task.status !== 'done' && (
                      <Button
                        size="xs"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void handlePatchTask(task, {
                            assigneeIds: [...assignedIds, currentUser.id],
                            status: task.status === 'todo' ? 'in_progress' : task.status,
                          })
                        }
                      >
                        <UserCheck className="h-3 w-3" style={{color: accent}} />
                        {assignedIds.length > 0 ? 'Join task' : 'Take task'}
                      </Button>
                    )}
                  </div>

                  {pickerOpen && (
                    <div
                      style={{borderLeftColor: accent, borderLeftWidth: '2px'}}
                      className="rounded-lg border border-neutral-200 bg-neutral-50/90 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/70"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
                          Select one or more officers
                        </span>
                        <div className="flex items-center gap-2">
                          {assignedIds.length > 0 && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handlePatchTask(task, {assigneeIds: []})}
                              className="text-[11px] font-semibold text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                            >
                              Unassign all
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setOpenAssigneePickerId(null)}
                            className="text-[11px] font-semibold text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
                          >
                            Done
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {officers.map((off) => {
                          const isSelected = assignedIds.includes(off.id);
                          return (
                            <button
                              key={off.id}
                              type="button"
                              disabled={busy}
                              aria-pressed={isSelected}
                              onClick={() => void handleToggleTaskOfficer(task, off.id)}
                              style={
                                isSelected
                                  ? {
                                      backgroundColor: `${accent}1A`,
                                      borderColor: accent,
                                      color: accent,
                                    }
                                  : undefined
                              }
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-semibold transition',
                                !isSelected &&
                                  'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-300 dark:border-neutral-700 dark:bg-neutral-950 dark:text-neutral-300',
                              )}
                            >
                              <span
                                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white"
                                style={{backgroundColor: off.avatarColor || accent}}
                              >
                                {off.name.trim().charAt(0).toUpperCase()}
                              </span>
                              <span>
                                {off.name}
                                {off.id === currentUser.id ? ' (You)' : ''}
                              </span>
                              {isSelected && <Check className="h-3 w-3 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <p className="text-[11px] text-neutral-500 dark:text-neutral-500">
                    Added by {task.createdByName || 'Officer'}
                    {assignedOfficers.length > 0
                      ? ` · Assigned to ${assignedOfficers.map((a) => a.name).join(', ')}`
                      : ' · Unassigned'}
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
