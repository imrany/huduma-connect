import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BarChart3,
  Clock,
  FileText,
  Film,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {api} from '../../lib/api.ts';
import type {ChatMessage, ChatPoll, MessageAttachment} from '../../lib/offlineDb.ts';
import {Button} from '../ui/button.tsx';
import {Input, Select} from '../ui/input.tsx';

interface PendingPollMedia {
  id: string;
  file: File;
  previewUrl: string;
  kind: 'image' | 'video' | 'audio' | 'document';
}

interface ExistingPollMedia {
  key: string;
  assetId: number | null;
  url: string;
  name: string;
  kind: 'image' | 'video' | 'audio' | 'document';
  size: number | null;
}

interface EditablePollOption {
  key: string;
  id: number | null;
  label: string;
  voteCount: number;
}

type DurationMode = 'keep' | 'none' | '1' | '6' | '24' | '72' | '168' | 'custom';

interface PollComposerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  channelSlug: string;
  channelName: string;
  accentColor?: string | null;
  citizenId?: number | null;
  replyToMessageId?: number | null;
  replyPreviewLabel?: string | null;
  sendAsDepartment?: boolean;
  maxMessageMediaMb?: number;
  editTarget?: {message: ChatMessage; poll: ChatPoll} | null;
  onCreated: (message: ChatMessage) => void;
  onUpdated?: (message: ChatMessage) => void;
}

const MAX_POLL_MEDIA_COUNT = 10;

function inferMediaKindFromMimeOrName(mimeOrType?: string | null, name?: string | null): PendingPollMedia['kind'] {
  const mime = (mimeOrType || '').toLowerCase();
  const fileName = (name || '').toLowerCase();
  if (mime === 'image' || mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(fileName)) {
    return 'image';
  }
  if (mime === 'video' || mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(fileName)) {
    return 'video';
  }
  if (mime === 'audio' || mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(fileName)) {
    return 'audio';
  }
  return 'document';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toDatetimeLocalValue(isoOrDate: string | Date): string {
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDeadlineSummary(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  const formatted = d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  if (ms <= Date.now()) {
    return `${formatted} (expired)`;
  }
  return formatted;
}

function extractExistingMedia(msg: ChatMessage): ExistingPollMedia[] {
  const rawList: MessageAttachment[] =
    msg.attachments && msg.attachments.length > 0
      ? msg.attachments
      : msg.attachmentUrl
        ? [
            {
              url: msg.attachmentUrl,
              name: msg.attachmentName || 'Attachment',
              type: msg.attachmentType || 'document',
              size: msg.attachmentSize ?? null,
            },
          ]
        : [];

  return rawList
    .filter((att) => Boolean(att.url))
    .map((att, idx) => ({
      key: `existing-${att.id ?? idx}-${att.url}`,
      assetId: typeof att.id === 'number' ? att.id : null,
      url: att.url,
      name: att.name || `Attachment ${idx + 1}`,
      kind: inferMediaKindFromMimeOrName(att.mimeType || att.type, att.name),
      size: att.size ?? null,
    }));
}

export const PollComposerDialog: React.FC<PollComposerDialogProps> = ({
  open,
  onOpenChange,
  channelSlug,
  channelName,
  accentColor,
  citizenId,
  replyToMessageId,
  replyPreviewLabel,
  sendAsDepartment,
  maxMessageMediaMb = 25,
  editTarget = null,
  onCreated,
  onUpdated,
}) => {
  const isEditMode = Boolean(editTarget);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<EditablePollOption[]>([
    {key: 'new-0', id: null, label: '', voteCount: 0},
    {key: 'new-1', id: null, label: '', voteCount: 0},
  ]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [isClosed, setIsClosed] = useState(false);
  const [durationMode, setDurationMode] = useState<DurationMode>('none');
  const [customDeadlineLocal, setCustomDeadlineLocal] = useState('');
  const [existingMedia, setExistingMedia] = useState<ExistingPollMedia[]>([]);
  const [mediaFiles, setMediaFiles] = useState<PendingPollMedia[]>([]);
  const mediaFilesRef = useRef<PendingPollMedia[]>([]);
  mediaFilesRef.current = mediaFiles;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nextOptionKeyRef = useRef(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const revokeAllMediaUrls = (items: PendingPollMedia[]) => {
    items.forEach((item) => URL.revokeObjectURL(item.previewUrl));
  };

  useEffect(() => {
    if (!open) {
      if (mediaFilesRef.current.length > 0) {
        revokeAllMediaUrls(mediaFilesRef.current);
        setMediaFiles([]);
      }
      return;
    }

    revokeAllMediaUrls(mediaFilesRef.current);
    setMediaFiles([]);
    setError(null);

    if (editTarget) {
      const {poll, message} = editTarget;
      setQuestion(poll.question);
      setOptions(
        poll.options.map((opt) => ({
          key: `opt-${opt.id}`,
          id: opt.id,
          label: opt.label,
          voteCount: opt.voteCount,
        })),
      );
      setAllowMultiple(Boolean(poll.allowMultiple));
      setIsAnonymous(Boolean(poll.isAnonymous));
      setIsClosed(Boolean(poll.isClosed));
      setExistingMedia(extractExistingMedia(message));
      if (poll.closesAt) {
        setDurationMode('keep');
        const closesMs = Date.parse(poll.closesAt);
        const defaultCustom =
          Number.isFinite(closesMs) && closesMs > Date.now()
            ? new Date(closesMs)
            : new Date(Date.now() + 24 * 3600_000);
        setCustomDeadlineLocal(toDatetimeLocalValue(defaultCustom));
      } else {
        setDurationMode('none');
        setCustomDeadlineLocal(toDatetimeLocalValue(new Date(Date.now() + 24 * 3600_000)));
      }
      return;
    }

    setQuestion('');
    setOptions([
      {key: 'new-0', id: null, label: '', voteCount: 0},
      {key: 'new-1', id: null, label: '', voteCount: 0},
    ]);
    setAllowMultiple(false);
    setIsAnonymous(false);
    setIsClosed(false);
    setExistingMedia([]);
    setDurationMode('none');
    setCustomDeadlineLocal(toDatetimeLocalValue(new Date(Date.now() + 24 * 3600_000)));
  }, [open, channelSlug, editTarget]);

  useEffect(() => {
    return () => {
      revokeAllMediaUrls(mediaFilesRef.current);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange, submitting]);

  const removedVotesCount = useMemo(() => {
    if (!editTarget) return 0;
    const keptIds = new Set(options.map((o) => o.id).filter((id): id is number => id !== null));
    return editTarget.poll.options
      .filter((o) => !keptIds.has(o.id))
      .reduce((sum, o) => sum + o.voteCount, 0);
  }, [editTarget, options]);

  const totalMediaCount = existingMedia.length + mediaFiles.length;

  const handleOptionChange = (index: number, value: string) => {
    setOptions((prev) => prev.map((opt, idx) => (idx === index ? {...opt, label: value} : opt)));
    if (error) setError(null);
  };

  const handleAddOption = () => {
    if (options.length >= 10) return;
    nextOptionKeyRef.current += 1;
    setOptions((prev) => [
      ...prev,
      {key: `added-${Date.now()}-${nextOptionKeyRef.current}`, id: null, label: '', voteCount: 0},
    ]);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
    if (error) setError(null);
  };

  const handleMoveOption = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= options.length) return;
    setOptions((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const handleAddMedia = (incoming: File[]) => {
    if (incoming.length === 0) return;
    const limitBytes = Math.max(1, maxMessageMediaMb) * 1024 * 1024;
    const currentNew = mediaFilesRef.current;

    if (existingMedia.length + currentNew.length + incoming.length > MAX_POLL_MEDIA_COUNT) {
      setError(`You can attach up to ${MAX_POLL_MEDIA_COUNT} media files per poll.`);
      return;
    }

    const existingBytes = existingMedia.reduce((sum, item) => sum + (item.size || 0), 0);
    const currentNewBytes = currentNew.reduce((sum, item) => sum + item.file.size, 0);
    const incomingBytes = incoming.reduce((sum, f) => sum + f.size, 0);
    if (existingBytes + currentNewBytes + incomingBytes >= limitBytes) {
      setError(`Total poll media size must be less than ${maxMessageMediaMb} MB.`);
      return;
    }

    const nextItems: PendingPollMedia[] = incoming.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      kind: inferMediaKindFromMimeOrName(file.type, file.name),
    }));
    setMediaFiles((prev) => [...prev, ...nextItems]);
    setError(null);
  };

  const handleRemoveExistingMedia = (key: string) => {
    setExistingMedia((prev) => prev.filter((item) => item.key !== key));
    if (error) setError(null);
  };

  const handleRemoveNewMedia = (id: string) => {
    setMediaFiles((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const cleanQuestion = question.trim();
    if (!cleanQuestion) {
      setError('Enter a question for this poll.');
      return;
    }

    const cleanOptions = options
      .map((opt) => ({id: opt.id, label: opt.label.trim()}))
      .filter((opt) => Boolean(opt.label));
    if (cleanOptions.length < 2) {
      setError('Add at least two poll options.');
      return;
    }

    const seen = new Set<string>();
    for (const opt of cleanOptions) {
      const normalized = opt.label.toLowerCase();
      if (seen.has(normalized)) {
        setError(`Duplicate option "${opt.label}". Each option must be unique.`);
        return;
      }
      seen.add(normalized);
    }

    let durationHoursPayload: number | null | undefined;
    let closesAtPayload: string | null | undefined;

    if (durationMode === 'keep') {
      // Leave closesAt unchanged on the server
    } else if (durationMode === 'none') {
      durationHoursPayload = null;
    } else if (durationMode === 'custom') {
      if (!customDeadlineLocal) {
        setError('Choose a valid closing date and time.');
        return;
      }
      const parsedMs = new Date(customDeadlineLocal).getTime();
      if (!Number.isFinite(parsedMs) || parsedMs <= Date.now()) {
        setError('Closing date and time must be in the future.');
        return;
      }
      closesAtPayload = new Date(parsedMs).toISOString();
    } else {
      durationHoursPayload = Number(durationMode);
    }

    setSubmitting(true);
    setError(null);
    try {
      if (editTarget) {
        const keepAssetIds = existingMedia
          .map((item) => item.assetId)
          .filter((id): id is number => typeof id === 'number' && id > 0);
        const keepLegacyAttachment = existingMedia.some((item) => item.assetId === null);

        const res = await api.editPoll(editTarget.poll.id, {
          question: cleanQuestion,
          options: cleanOptions,
          allowMultiple,
          isAnonymous,
          isClosed,
          ...(durationHoursPayload !== undefined ? {durationHours: durationHoursPayload} : {}),
          ...(closesAtPayload !== undefined ? {closesAt: closesAtPayload} : {}),
          keepAssetIds,
          keepLegacyAttachment,
          files: mediaFiles.map((item) => ({blob: item.file, name: item.file.name})),
        });
        onUpdated?.(res.message);
        onOpenChange(false);
        return;
      }

      const res = await api.createChannelPoll(channelSlug, {
        question: cleanQuestion,
        options: cleanOptions.map((o) => o.label),
        allowMultiple,
        isAnonymous,
        durationHours: durationHoursPayload ?? null,
        closesAt: closesAtPayload ?? null,
        citizenId: citizenId ?? null,
        replyToMessageId: replyToMessageId ?? null,
        sendAsDepartment,
        files: mediaFiles.map((item) => ({blob: item.file, name: item.file.name})),
      });
      onCreated(res.message);
      onOpenChange(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : editTarget
            ? 'Unable to update poll.'
            : 'Unable to create poll.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const minDatetimeLocal = toDatetimeLocalValue(new Date(Date.now() + 60_000));

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEditMode ? 'Edit Poll' : 'Create Poll'}
      className="fixed inset-0 z-[60] overflow-y-auto bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100"
    >
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to {channelName}</span>
          </Button>
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
            <BarChart3
              className="h-3.5 w-3.5 shrink-0"
              style={{color: accentColor || '#DC2626'}}
              aria-hidden
            />
            <span>{isEditMode ? 'Edit interactive poll' : 'Interactive poll'}</span>
          </span>
        </div>

        <header className="border-b border-neutral-200 pb-5 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <BarChart3
              className="h-5 w-5 shrink-0"
              style={{color: accentColor || '#DC2626'}}
              aria-hidden
            />
            <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              {isEditMode ? 'Edit Poll' : 'Create Poll'}
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            {isEditMode
              ? `Update the question, media, choices, deadline, and settings in ${channelName}.`
              : `Post an interactive vote in ${channelName}${
                  replyPreviewLabel ? ` · Replying to ${replyPreviewLabel}` : ''
                }.`}
          </p>
        </header>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="poll-question-input"
                className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
              >
                Question
              </label>
              <span className="font-mono text-[11px] text-neutral-400 tabular-nums dark:text-neutral-500">
                {question.trim().length}/240
              </span>
            </div>
            <Input
              id="poll-question-input"
              value={question}
              maxLength={240}
              autoFocus
              disabled={submitting}
              onChange={(e) => {
                setQuestion(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Ask citizens or officers a clear question…"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                Photo or multimedia (optional)
              </span>
              <span className="text-[11px] text-neutral-500 tabular-nums dark:text-neutral-400">
                {totalMediaCount}/{MAX_POLL_MEDIA_COUNT} · under {maxMessageMediaMb} MB
              </span>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.csv"
              className="hidden"
              aria-label="Attach photo, video, audio, or document to poll"
              onChange={(e) => {
                const selected = Array.from(e.target.files || []);
                handleAddMedia(selected);
                e.target.value = '';
              }}
            />

            {totalMediaCount > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
                {existingMedia.map((item) => (
                  <div
                    key={item.key}
                    className="group relative flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-1.5 pr-7 dark:border-neutral-800 dark:bg-neutral-950"
                  >
                    {item.kind === 'image' ? (
                      <img
                        src={item.url}
                        alt={item.name}
                        className="h-10 w-10 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-neutral-200/70 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {item.kind === 'video' ? (
                          <Film className="h-4 w-4" aria-hidden />
                        ) : item.kind === 'audio' ? (
                          <Mic className="h-4 w-4" aria-hidden />
                        ) : (
                          <FileText className="h-4 w-4" aria-hidden />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 max-w-[140px]">
                      <p className="truncate text-xs font-medium text-black dark:text-white">
                        {item.name}
                      </p>
                      <p className="font-mono text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                        {item.size ? formatFileSize(item.size) : 'Attached'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRemoveExistingMedia(item.key)}
                      aria-label={`Remove ${item.name}`}
                      className="absolute right-1.5 top-1.5 rounded-md p-0.5 text-neutral-400 transition hover:bg-neutral-200 hover:text-black disabled:opacity-50 dark:hover:bg-neutral-800 dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}

                {mediaFiles.map((item) => (
                  <div
                    key={item.id}
                    className="group relative flex items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-1.5 pr-7 dark:border-neutral-800 dark:bg-neutral-950"
                  >
                    {item.kind === 'image' ? (
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="h-10 w-10 shrink-0 rounded-md object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-neutral-200/70 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                        {item.kind === 'video' ? (
                          <Film className="h-4 w-4" aria-hidden />
                        ) : item.kind === 'audio' ? (
                          <Mic className="h-4 w-4" aria-hidden />
                        ) : (
                          <FileText className="h-4 w-4" aria-hidden />
                        )}
                      </div>
                    )}
                    <div className="min-w-0 max-w-[140px]">
                      <p className="truncate text-xs font-medium text-black dark:text-white">
                        {item.file.name}
                      </p>
                      <p className="font-mono text-[10px] text-neutral-500 tabular-nums dark:text-neutral-400">
                        {formatFileSize(item.file.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRemoveNewMedia(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                      className="absolute right-1.5 top-1.5 rounded-md p-0.5 text-neutral-400 transition hover:bg-neutral-200 hover:text-black disabled:opacity-50 dark:hover:bg-neutral-800 dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={submitting || totalMediaCount >= MAX_POLL_MEDIA_COUNT}
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-neutral-50/70 px-3 py-2.5 text-xs font-semibold text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950/60 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:bg-neutral-900"
            >
              <ImagePlus className="h-4 w-4" aria-hidden />
              <span>
                {totalMediaCount > 0
                  ? 'Add or replace photo, video, audio, or file'
                  : 'Add photo, video, audio, or file'}
              </span>
            </button>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                Choices ({options.length}/10)
              </span>
              {options.length < 10 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleAddOption}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 transition hover:text-red-700 disabled:opacity-50 dark:text-red-400 dark:hover:text-red-300"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  <span>Add choice</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={opt.key} className="flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Input
                      value={opt.label}
                      maxLength={120}
                      disabled={submitting}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      placeholder={`Choice ${idx + 1}`}
                      aria-label={`Poll choice ${idx + 1}`}
                      className={opt.voteCount > 0 ? 'pr-20' : undefined}
                    />
                    {opt.voteCount > 0 && (
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-neutral-600 tabular-nums dark:bg-neutral-800 dark:text-neutral-300">
                        {opt.voteCount} {opt.voteCount === 1 ? 'vote' : 'votes'}
                      </span>
                    )}
                  </div>
                  {options.length > 1 && (
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        disabled={submitting || idx === 0}
                        onClick={() => handleMoveOption(idx, -1)}
                        aria-label={`Move choice ${idx + 1} up`}
                        title="Move up"
                        className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-black disabled:opacity-30 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={submitting || idx === options.length - 1}
                        onClick={() => handleMoveOption(idx, 1)}
                        aria-label={`Move choice ${idx + 1} down`}
                        title="Move down"
                        className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-black disabled:opacity-30 dark:hover:bg-neutral-800 dark:hover:text-white"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                  {options.length > 2 && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRemoveOption(idx)}
                      aria-label={`Remove choice ${idx + 1}`}
                      title="Remove choice"
                      className="rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-red-600 disabled:opacity-50 dark:hover:bg-neutral-800 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {removedVotesCount > 0 && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Removing {removedVotesCount === 1 ? 'a choice with 1 vote' : `choices with ${removedVotesCount} votes`} will clear those votes when saved.
              </p>
            )}
          </div>

          <div className="space-y-2.5">
            <div>
              <label
                htmlFor="poll-duration-select"
                className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-200"
              >
                <Clock className="h-3.5 w-3.5 text-neutral-500" aria-hidden />
                <span>{isEditMode ? 'Closing time & duration' : 'Poll duration'}</span>
              </label>
              <Select
                id="poll-duration-select"
                value={durationMode}
                disabled={submitting}
                onChange={(e) => {
                  setDurationMode(e.target.value as DurationMode);
                  if (error) setError(null);
                }}
              >
                {isEditMode && editTarget?.poll.closesAt && (
                  <option value="keep">
                    Keep current deadline ({formatDeadlineSummary(editTarget.poll.closesAt)})
                  </option>
                )}
                <option value="none">No time limit (manual close)</option>
                <option value="1">{isEditMode ? '1 hour from now' : '1 hour'}</option>
                <option value="6">{isEditMode ? '6 hours from now' : '6 hours'}</option>
                <option value="24">{isEditMode ? '24 hours from now' : '24 hours'}</option>
                <option value="72">{isEditMode ? '3 days from now' : '3 days'}</option>
                <option value="168">{isEditMode ? '7 days from now' : '7 days'}</option>
                <option value="custom">Custom date &amp; time</option>
              </Select>
            </div>

            {durationMode === 'custom' && (
              <div>
                <label
                  htmlFor="poll-custom-deadline"
                  className="mb-1 block text-[11px] font-medium text-neutral-600 dark:text-neutral-300"
                >
                  Close poll at
                </label>
                <Input
                  id="poll-custom-deadline"
                  type="datetime-local"
                  value={customDeadlineLocal}
                  min={minDatetimeLocal}
                  disabled={submitting}
                  onChange={(e) => {
                    setCustomDeadlineLocal(e.target.value);
                    if (error) setError(null);
                  }}
                />
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-1">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 text-xs transition hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950/60 dark:hover:border-neutral-700">
                <input
                  type="checkbox"
                  checked={allowMultiple}
                  disabled={submitting}
                  onChange={(e) => setAllowMultiple(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600/30"
                />
                <span>
                  <span className="block font-semibold text-black dark:text-white">
                    Multiple selections
                  </span>
                  <span className="mt-0.5 block text-[11px] text-neutral-500 dark:text-neutral-400">
                    Allow voters to pick more than one option.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 text-xs transition hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950/60 dark:hover:border-neutral-700">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  disabled={submitting}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600/30"
                />
                <span>
                  <span className="block font-semibold text-black dark:text-white">
                    Anonymous voting
                  </span>
                  <span className="mt-0.5 block text-[11px] text-neutral-500 dark:text-neutral-400">
                    Hide who voted for each choice.
                  </span>
                </span>
              </label>
            </div>

            {isEditMode &&
              editTarget &&
              editTarget.poll.allowMultiple &&
              !allowMultiple &&
              editTarget.poll.totalVotes > editTarget.poll.uniqueVoters && (
                <p className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                  Switching to single choice will keep each voter&apos;s first selected option.
                </p>
              )}

            {isEditMode && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 text-xs transition hover:border-neutral-300 dark:border-neutral-800 dark:bg-neutral-950/60 dark:hover:border-neutral-700">
                <input
                  type="checkbox"
                  checked={isClosed}
                  disabled={submitting}
                  onChange={(e) => setIsClosed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-red-600 focus:ring-red-600/30"
                />
                <span className="flex-1">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-black dark:text-white">
                    <Lock className="h-3.5 w-3.5 text-neutral-500" aria-hidden />
                    <span>Close poll</span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-neutral-500 dark:text-neutral-400">
                    Lock voting immediately while keeping results visible. Uncheck to reopen.
                  </span>
                </span>
              </label>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 pt-5 dark:border-neutral-800">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              style={
                accentColor
                  ? {backgroundColor: accentColor, borderColor: accentColor}
                  : undefined
              }
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{isEditMode ? 'Saving changes…' : 'Posting poll…'}</span>
                </>
              ) : (
                <span>{isEditMode ? 'Save Changes' : 'Post Poll'}</span>
              )}
            </Button>
          </div>
        </form>
      </main>
    </div>,
    document.body,
  );
};
