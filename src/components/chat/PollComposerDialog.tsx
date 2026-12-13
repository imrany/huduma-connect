import {BarChart3, FileText, Film, ImagePlus, Loader2, Mic, Plus, Trash2, X} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {api} from '../../lib/api.ts';
import type {ChatMessage} from '../../lib/offlineDb.ts';
import {Button} from '../ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import {Input, Select} from '../ui/input.tsx';

interface PendingPollMedia {
  id: string;
  file: File;
  previewUrl: string;
  kind: 'image' | 'video' | 'audio' | 'document';
}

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
  onCreated: (message: ChatMessage) => void;
}

const MAX_POLL_MEDIA_COUNT = 10;

function inferMediaKind(file: File): PendingPollMedia['kind'] {
  const mime = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  if (mime.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif|bmp)$/i.test(name)) {
    return 'image';
  }
  if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(name)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(name)) {
    return 'audio';
  }
  return 'document';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
  onCreated,
}) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(['', '']);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [durationHours, setDurationHours] = useState('');
  const [mediaFiles, setMediaFiles] = useState<PendingPollMedia[]>([]);
  const mediaFilesRef = useRef<PendingPollMedia[]>([]);
  mediaFilesRef.current = mediaFiles;
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
    setQuestion('');
    setOptions(['', '']);
    setAllowMultiple(false);
    setIsAnonymous(false);
    setDurationHours('');
    setMediaFiles([]);
    setError(null);
  }, [open, channelSlug]);

  useEffect(() => {
    return () => {
      revokeAllMediaUrls(mediaFilesRef.current);
    };
  }, []);

  const handleOptionChange = (index: number, value: string) => {
    setOptions((prev) => prev.map((opt, idx) => (idx === index ? value : opt)));
    if (error) setError(null);
  };

  const handleAddOption = () => {
    if (options.length >= 10) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleAddMedia = (incoming: File[]) => {
    if (incoming.length === 0) return;
    const limitBytes = Math.max(1, maxMessageMediaMb) * 1024 * 1024;
    const current = mediaFilesRef.current;

    if (current.length + incoming.length > MAX_POLL_MEDIA_COUNT) {
      setError(`You can attach up to ${MAX_POLL_MEDIA_COUNT} media files per poll.`);
      return;
    }

    const totalBytes =
      current.reduce((sum, item) => sum + item.file.size, 0) +
      incoming.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes >= limitBytes) {
      setError(`Total poll media size must be less than ${maxMessageMediaMb} MB.`);
      return;
    }

    const nextItems: PendingPollMedia[] = incoming.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      kind: inferMediaKind(file),
    }));
    setMediaFiles((prev) => [...prev, ...nextItems]);
    setError(null);
  };

  const handleRemoveMedia = (id: string) => {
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
    const cleanOptions = options.map((opt) => opt.trim()).filter(Boolean);
    if (cleanOptions.length < 2) {
      setError('Add at least two poll options.');
      return;
    }
    const seen = new Set<string>();
    for (const opt of cleanOptions) {
      const normalized = opt.toLowerCase();
      if (seen.has(normalized)) {
        setError(`Duplicate option "${opt}". Each option must be unique.`);
        return;
      }
      seen.add(normalized);
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await api.createChannelPoll(channelSlug, {
        question: cleanQuestion,
        options: cleanOptions,
        allowMultiple,
        isAnonymous,
        durationHours: durationHours ? Number(durationHours) : null,
        citizenId: citizenId ?? null,
        replyToMessageId: replyToMessageId ?? null,
        sendAsDepartment,
        files: mediaFiles.map((item) => ({blob: item.file, name: item.file.name})),
      });
      onCreated(res.message);
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create poll.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!submitting) onOpenChange(next);
      }}
      maxWidthClassName="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="flex max-h-[90vh] flex-col">
        <DialogHeader onClose={() => !submitting && onOpenChange(false)}>
          <div className="flex items-center gap-2">
            <BarChart3
              className="h-5 w-5 shrink-0"
              style={{color: accentColor || '#DC2626'}}
              aria-hidden
            />
            <DialogTitle>Create Poll</DialogTitle>
          </div>
          <DialogDescription>
            Post an interactive vote in {channelName}
            {replyPreviewLabel ? ` · Replying to ${replyPreviewLabel}` : ''}.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300">
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="poll-question-input"
              className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
            >
              Question
            </label>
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
                {mediaFiles.length}/{MAX_POLL_MEDIA_COUNT} · under {maxMessageMediaMb} MB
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

            {mediaFiles.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2">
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
                      onClick={() => handleRemoveMedia(item.id)}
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
              disabled={submitting || mediaFiles.length >= MAX_POLL_MEDIA_COUNT}
              onClick={() => fileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-neutral-50/70 px-3 py-2.5 text-xs font-semibold text-neutral-700 transition hover:border-neutral-400 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-950/60 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:bg-neutral-900"
            >
              <ImagePlus className="h-4 w-4" aria-hidden />
              <span>
                {mediaFiles.length > 0
                  ? 'Add another photo, video, audio, or file'
                  : 'Add photo, video, audio, or file'}
              </span>
            </button>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-700 dark:text-neutral-200">
                Options ({options.length}/10)
              </span>
              {options.length < 10 && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleAddOption}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 transition hover:text-red-700 disabled:opacity-50 dark:text-red-400 dark:hover:text-red-300"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden />
                  <span>Add option</span>
                </button>
              )}
            </div>

            <div className="space-y-2">
              {options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={opt}
                    maxLength={120}
                    disabled={submitting}
                    onChange={(e) => handleOptionChange(idx, e.target.value)}
                    placeholder={`Option ${idx + 1}`}
                    aria-label={`Poll option ${idx + 1}`}
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleRemoveOption(idx)}
                      aria-label={`Remove option ${idx + 1}`}
                      className="rounded-lg p-2 text-neutral-400 transition hover:bg-neutral-100 hover:text-red-600 disabled:opacity-50 dark:hover:bg-neutral-800 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-3 pt-1 sm:grid-cols-2">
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

          <div>
            <label
              htmlFor="poll-duration-select"
              className="mb-1.5 block text-xs font-semibold text-neutral-700 dark:text-neutral-200"
            >
              Poll duration
            </label>
            <Select
              id="poll-duration-select"
              value={durationHours}
              disabled={submitting}
              onChange={(e) => setDurationHours(e.target.value)}
            >
              <option value="">No time limit (manual close)</option>
              <option value="1">1 hour</option>
              <option value="6">6 hours</option>
              <option value="24">24 hours</option>
              <option value="72">3 days</option>
              <option value="168">7 days</option>
            </Select>
          </div>
        </DialogBody>

        <DialogFooter>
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
                <span>Posting poll…</span>
              </>
            ) : (
              <span>Post Poll</span>
            )}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
};
