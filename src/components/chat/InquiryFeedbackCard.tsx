import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {CheckCircle2, ThumbsDown, ThumbsUp} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {api} from '../../lib/api.ts';
import {useToast} from '../../context/ToastContext.tsx';
import {Button} from '../ui/button.tsx';

export const InquiryFeedbackCard: React.FC<{
  channelSlug: string;
  departmentName: string;
  accentColor?: string;
}> = ({channelSlug, departmentName, accentColor = '#059669'}) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [selectedRating, setSelectedRating] = useState<'helpful' | 'needs_help' | null>(null);
  const [comment, setComment] = useState('');
  const [editing, setEditing] = useState(false);

  const feedbackQuery = useQuery({
    queryKey: ['inquiry-feedback', channelSlug],
    queryFn: () => api.getInquiryFeedback(channelSlug),
    enabled: Boolean(channelSlug),
    staleTime: 1000 * 60 * 2,
    retry: 0,
  });

  const existing = feedbackQuery.data?.feedback ?? null;

  useEffect(() => {
    if (existing) {
      setSelectedRating(existing.rating);
      setComment(existing.comment || '');
    }
  }, [existing?.rating, existing?.comment]);

  const submitMutation = useMutation({
    mutationFn: (payload: {rating: 'helpful' | 'needs_help'; comment: string}) =>
      api.submitInquiryFeedback(channelSlug, payload),
    onSuccess: (data) => {
      queryClient.setQueryData(['inquiry-feedback', channelSlug], {feedback: data.feedback});
      setEditing(false);
      toast.success('Thanks for sharing your feedback.');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Could not save your feedback.');
    },
  });

  if (feedbackQuery.isLoading) return null;

  if (existing && !editing) {
    return (
      <div
        role="region"
        aria-label="Inquiry satisfaction feedback"
        className="mx-4 my-3 flex max-w-md flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-neutral-50/90 px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900/90"
      >
        <div className="flex min-w-0 items-center gap-2 text-neutral-700 dark:text-neutral-300">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
          <span className="min-w-0">
            Feedback sent ({existing.rating === 'helpful' ? 'Helpful' : 'Needs more help'}).
            Thank you for helping improve {departmentName}.
          </span>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          <span>Update</span>
        </Button>
      </div>
    );
  }

  return (
    <div
      role="region"
      aria-label="Inquiry satisfaction feedback"
      className="mx-4 my-3 max-w-md rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-black dark:text-white">
            Your inquiry was marked resolved
          </h3>
          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
            Did {departmentName} resolve your issue?
          </p>
        </div>
        {existing && editing && (
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
            <span>Cancel</span>
          </Button>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={selectedRating === 'helpful' ? 'primary' : 'outline'}
          style={
            selectedRating === 'helpful'
              ? {backgroundColor: accentColor, borderColor: accentColor}
              : undefined
          }
          aria-pressed={selectedRating === 'helpful'}
          onClick={() => setSelectedRating('helpful')}
        >
          <ThumbsUp className="h-3.5 w-3.5" aria-hidden />
          <span>Helpful</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant={selectedRating === 'needs_help' ? 'primary' : 'outline'}
          aria-pressed={selectedRating === 'needs_help'}
          onClick={() => setSelectedRating('needs_help')}
        >
          <ThumbsDown className="h-3.5 w-3.5" aria-hidden />
          <span>Needs more help</span>
        </Button>
      </div>

      {selectedRating && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitMutation.mutate({rating: selectedRating, comment: comment.trim()});
          }}
          className="mt-3 space-y-2.5"
        >
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder={
              selectedRating === 'helpful'
                ? 'Optional note about what worked well…'
                : 'Optional note about what is still unresolved…'
            }
            aria-label="Optional feedback note"
            className="w-full resize-none rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-black placeholder:text-neutral-400 focus:border-neutral-400 focus:bg-white focus:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white dark:focus:border-neutral-500"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-neutral-400 tabular-nums">
              {comment.length}/500
            </span>
            <Button
              type="submit"
              size="sm"
              variant="primary"
              disabled={submitMutation.isPending}
              style={{backgroundColor: accentColor, borderColor: accentColor}}
            >
              <span>{submitMutation.isPending ? 'Sending…' : 'Send feedback'}</span>
            </Button>
          </div>
        </form>
      )}
    </div>
  );
};
