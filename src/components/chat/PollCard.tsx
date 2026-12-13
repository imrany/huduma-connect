import {
  BarChart3,
  Check,
  Lock,
  MoreVertical,
  Pencil,
  RotateCcw,
  Users,
  XCircle,
} from 'lucide-react';
import React, {useEffect, useMemo, useState} from 'react';
import type {ChatPoll} from '../../lib/offlineDb.ts';
import {UserAvatar} from '../ui/avatar.tsx';
import {MessageContextMenu, type MenuEntry} from './MessageContextMenu.tsx';

interface PollCardProps {
  poll: ChatPoll;
  editedAt?: string | null;
  media?: React.ReactNode;
  accentColor?: string | null;
  disabled?: boolean;
  busy?: boolean;
  canManageStatus?: boolean;
  canEditQuestion?: boolean;
  onVote: (optionIds: number[]) => void;
  onToggleClosed: (closed: boolean) => void;
  onEditQuestion?: (question: string) => Promise<boolean> | boolean;
}

function formatDeadlineLabel(poll: ChatPoll): string | null {
  if (poll.isClosed) {
    return 'Closed';
  }
  if (!poll.closesAt) {
    return null;
  }
  const closesMs = Date.parse(poll.closesAt);
  if (!Number.isFinite(closesMs)) return null;
  const diffMs = closesMs - Date.now();
  if (diffMs <= 0) return 'Closing soon';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  if (totalMinutes < 60) {
    return `${totalMinutes}m left`;
  }
  const totalHours = Math.ceil(totalMinutes / 60);
  if (totalHours < 48) {
    return `${totalHours}h left`;
  }
  const days = Math.ceil(totalHours / 24);
  return `${days}d left`;
}

export const PollCard: React.FC<PollCardProps> = ({
  poll,
  editedAt,
  media,
  accentColor,
  disabled = false,
  busy = false,
  canManageStatus = false,
  canEditQuestion = false,
  onVote,
  onToggleClosed,
  onEditQuestion,
}) => {
  const effectiveEditedAt = poll.editedAt ?? editedAt ?? null;
  const [showVoters, setShowVoters] = useState(false);
  const [menuPos, setMenuPos] = useState<{x: number; y: number} | null>(null);
  const [editingQuestion, setEditingQuestion] = useState(false);
  const [questionDraft, setQuestionDraft] = useState(poll.question);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingQuestion, setSavingQuestion] = useState(false);

  useEffect(() => {
    if (!editingQuestion) {
      setQuestionDraft(poll.question);
    }
  }, [poll.question, editingQuestion]);

  const selectedSet = useMemo(() => new Set(poll.myOptionIds || []), [poll.myOptionIds]);
  const hasVoted = selectedSet.size > 0;
  const showResults = poll.totalVotes > 0 || poll.isClosed || hasVoted;
  const deadlineLabel = formatDeadlineLabel(poll);
  const effectiveAccent = accentColor || '#DC2626';
  const votingLocked = disabled || busy || poll.isClosed;

  const denominator = poll.allowMultiple
    ? Math.max(1, poll.uniqueVoters)
    : Math.max(1, poll.totalVotes);

  const handleOptionClick = (optionId: number) => {
    if (votingLocked) return;
    if (poll.allowMultiple) {
      const next = selectedSet.has(optionId)
        ? poll.myOptionIds.filter((id) => id !== optionId)
        : [...poll.myOptionIds, optionId];
      onVote(next);
      return;
    }
    if (selectedSet.has(optionId)) {
      onVote([]);
    } else {
      onVote([optionId]);
    }
  };

  const handleSaveQuestion = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!onEditQuestion || savingQuestion) return;
    const clean = questionDraft.trim();
    if (!clean) {
      setEditError('Poll question cannot be empty.');
      return;
    }
    if (clean.length > 240) {
      setEditError('Poll question must be 240 characters or fewer.');
      return;
    }
    if (clean === poll.question.trim()) {
      setEditingQuestion(false);
      setEditError(null);
      return;
    }
    setSavingQuestion(true);
    setEditError(null);
    try {
      const ok = await onEditQuestion(clean);
      if (ok) {
        setEditingQuestion(false);
      }
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update poll question.');
    } finally {
      setSavingQuestion(false);
    }
  };

  const pollMenuItems: MenuEntry[] = [];
  if (!poll.isAnonymous && poll.totalVotes > 0) {
    pollMenuItems.push({
      id: 'toggle-voters',
      label: showVoters ? 'Hide voters' : 'View voters',
      icon: <Users />,
      active: showVoters,
      onSelect: () => setShowVoters((v) => !v),
    });
  }
  if (canEditQuestion && !disabled && onEditQuestion) {
    pollMenuItems.push({
      id: 'edit-poll',
      label: 'Edit poll',
      icon: <Pencil />,
      disabled: busy || savingQuestion,
      onSelect: () => {
        setQuestionDraft(poll.question);
        setEditError(null);
        setEditingQuestion(true);
      },
    });
  }
  if (hasVoted && !poll.isClosed && !disabled) {
    pollMenuItems.push({
      id: 'clear-vote',
      label: 'Clear vote',
      icon: <XCircle />,
      disabled: busy,
      onSelect: () => onVote([]),
    });
  }
  if (canManageStatus && !disabled) {
    pollMenuItems.push({
      id: 'toggle-status',
      label: poll.isClosed ? 'Reopen poll' : 'Close poll',
      icon: poll.isClosed ? <RotateCcw /> : <Lock />,
      disabled: busy,
      onSelect: () => onToggleClosed(!poll.isClosed),
    });
  }

  return (
    <div
      className="mt-1.5 w-full max-w-md rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-neutral-900"
      aria-busy={busy || savingQuestion}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
          <span className="inline-flex items-center gap-1 font-semibold text-neutral-700 dark:text-neutral-200">
            <BarChart3 className="h-3.5 w-3.5" style={{color: effectiveAccent}} aria-hidden />
            <span>Poll</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{poll.allowMultiple ? 'Multiple choice' : 'Single choice'}</span>
          <span aria-hidden="true">·</span>
          <span>{poll.isAnonymous ? 'Anonymous' : 'Named votes'}</span>
          {deadlineLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span
                className={
                  poll.isClosed
                    ? 'inline-flex items-center gap-1 font-semibold text-neutral-700 dark:text-neutral-200'
                    : 'font-mono tabular-nums'
                }
              >
                {poll.isClosed && <Lock className="h-3 w-3" aria-hidden />}
                <span>{deadlineLabel}</span>
              </span>
            </>
          )}
        </div>

        {pollMenuItems.length > 0 && (
          <button
            type="button"
            data-poll-menu-trigger={poll.id}
            aria-haspopup="menu"
            aria-expanded={Boolean(menuPos)}
            aria-label="Poll options"
            title="Poll options"
            onClick={(e) => {
              e.stopPropagation();
              if (menuPos) {
                setMenuPos(null);
                return;
              }
              const rect = e.currentTarget.getBoundingClientRect();
              setMenuPos({x: rect.right - 256, y: rect.bottom + 6});
            }}
            className={`-mr-1 -mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-neutral-500 transition hover:bg-neutral-100 hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white ${
              menuPos ? 'bg-neutral-100 text-black dark:bg-neutral-800 dark:text-white' : ''
            }`}
          >
            <MoreVertical className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      {editingQuestion ? (
        <form onSubmit={(e) => void handleSaveQuestion(e)} className="mt-2 space-y-2">
          <textarea
            value={questionDraft}
            maxLength={240}
            rows={2}
            autoFocus
            disabled={savingQuestion}
            aria-label="Edit poll question"
            onChange={(e) => {
              setQuestionDraft(e.target.value);
              if (editError) setEditError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                if (!savingQuestion) {
                  setEditingQuestion(false);
                  setEditError(null);
                  setQuestionDraft(poll.question);
                }
              } else if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSaveQuestion();
              }
            }}
            className="w-full resize-none rounded-lg border border-neutral-300 bg-neutral-50 px-2.5 py-1.5 text-sm font-semibold leading-snug text-black placeholder-neutral-400 focus:border-red-600 focus:bg-white focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:placeholder-neutral-500 dark:focus:border-red-500 dark:focus:bg-neutral-950"
          />
          {editError && (
            <p className="text-[11px] font-medium text-red-600 dark:text-red-400">{editError}</p>
          )}
          <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
            <span className="font-mono tabular-nums">{questionDraft.trim().length}/240</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={savingQuestion}
                onClick={() => {
                  setEditingQuestion(false);
                  setEditError(null);
                  setQuestionDraft(poll.question);
                }}
                className="rounded-md px-2.5 py-1 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 hover:text-black disabled:opacity-50 dark:text-neutral-300 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingQuestion || !questionDraft.trim()}
                style={{backgroundColor: effectiveAccent}}
                className="rounded-md px-2.5 py-1 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {savingQuestion ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </form>
      ) : (
        <h3 className="mt-1.5 text-sm font-bold leading-snug text-black [text-wrap:balance] dark:text-white">
          <span>{poll.question}</span>
          {effectiveEditedAt && (
            <span
              title={`Edited ${new Date(effectiveEditedAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`}
              className="ml-1.5 select-none text-[11px] font-normal text-neutral-400 dark:text-neutral-500"
            >
              (edited)
            </span>
          )}
        </h3>
      )}

      {media && <div className="mt-2.5">{media}</div>}

      <div
        className="mt-3 space-y-2"
        role={poll.allowMultiple ? 'group' : 'radiogroup'}
        aria-label={poll.question}
      >
        {poll.options.map((opt) => {
          const isSelected = selectedSet.has(opt.id);
          const pct = showResults
            ? Math.min(100, Math.round((opt.voteCount / denominator) * 100))
            : 0;
          const barScale = showResults ? Math.max(0, Math.min(1, opt.voteCount / denominator)) : 0;
          const optVoters = !poll.isAnonymous ? opt.voters || [] : [];

          return (
            <div key={opt.id}>
              <button
                type="button"
                role={poll.allowMultiple ? 'checkbox' : 'radio'}
                aria-checked={isSelected}
                disabled={votingLocked}
                onClick={() => handleOptionClick(opt.id)}
                style={
                  isSelected
                    ? {borderColor: effectiveAccent}
                    : undefined
                }
                className={`group relative flex min-h-[42px] w-full items-center justify-between gap-3 overflow-hidden rounded-lg border px-3 py-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 disabled:cursor-default ${
                  isSelected
                    ? 'bg-neutral-50/90 dark:bg-neutral-800/70'
                    : 'border-neutral-200 bg-neutral-50/50 hover:border-neutral-300 hover:bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-950/60 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
                }`}
              >
                {showResults && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 origin-left transition-transform duration-300 ease-out"
                    style={{
                      transform: `scaleX(${barScale})`,
                      backgroundColor: effectiveAccent,
                      opacity: isSelected ? 0.14 : 0.08,
                    }}
                  />
                )}

                <span className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    style={
                      isSelected
                        ? {backgroundColor: effectiveAccent, borderColor: effectiveAccent}
                        : undefined
                    }
                    className={`flex h-4 w-4 shrink-0 items-center justify-center border transition ${
                      poll.allowMultiple ? 'rounded' : 'rounded-full'
                    } ${
                      isSelected
                        ? 'text-white'
                        : 'border-neutral-400 bg-white group-hover:border-neutral-600 dark:border-neutral-600 dark:bg-neutral-900 dark:group-hover:border-neutral-400'
                    }`}
                  >
                    {isSelected && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </span>
                  <span
                    className={`min-w-0 break-words text-[13px] leading-snug ${
                      isSelected
                        ? 'font-semibold text-black dark:text-white'
                        : 'font-medium text-neutral-800 dark:text-neutral-200'
                    }`}
                  >
                    {opt.label}
                  </span>
                </span>

                {showResults && (
                  <span className="relative z-10 flex shrink-0 items-center gap-2">
                    {!poll.isAnonymous && optVoters.length > 0 && !showVoters && (
                      <span className="hidden -space-x-1.5 sm:flex" aria-hidden="true">
                        {optVoters.slice(0, 3).map((v) => (
                          <UserAvatar
                            key={v.id}
                            name={v.name}
                            color={v.avatarColor}
                            src={v.avatarUrl}
                            size="2xs"
                            className="rounded-full ring-2 ring-white dark:ring-neutral-900"
                          />
                        ))}
                      </span>
                    )}
                    <span className="font-mono text-xs font-semibold text-black tabular-nums dark:text-white">
                      {pct}%
                    </span>
                    <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                      ({opt.voteCount})
                    </span>
                  </span>
                )}
              </button>

              {!poll.isAnonymous && showVoters && optVoters.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-2 text-[11px] text-neutral-600 dark:text-neutral-400">
                  {optVoters.map((v) => (
                    <span key={v.id} className="inline-flex items-center gap-1.5">
                      <UserAvatar
                        name={v.name}
                        color={v.avatarColor}
                        src={v.avatarUrl}
                        size="2xs"
                      />
                      <span>{v.name}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2.5 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
        <span className="tabular-nums">
          {poll.uniqueVoters} {poll.uniqueVoters === 1 ? 'voter' : 'voters'} · {poll.totalVotes}{' '}
          {poll.totalVotes === 1 ? 'vote' : 'votes'}
        </span>
        {showVoters && !poll.isAnonymous && poll.totalVotes > 0 && (
          <span className="font-medium text-neutral-600 dark:text-neutral-300">
            Showing voters
          </span>
        )}
      </div>

      {menuPos && pollMenuItems.length > 0 && (
        <MessageContextMenu
          x={menuPos.x}
          y={menuPos.y}
          items={pollMenuItems}
          ignoreOutsideSelector={`[data-poll-menu-trigger="${poll.id}"]`}
          onClose={() => setMenuPos(null)}
          ariaLabel="Poll options"
        />
      )}
    </div>
  );
};
