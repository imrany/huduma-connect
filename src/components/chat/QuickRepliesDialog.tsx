import {BookmarkCheck, Pencil, Plus, Send, Trash2, X} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {Button} from '../ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../ui/dialog.tsx';
import {Input, Textarea} from '../ui/input.tsx';

export interface QuickReplySnippet {
  id: string;
  title: string;
  body: string;
}

const DEFAULT_STARTER_SNIPPETS: QuickReplySnippet[] = [
  {
    id: 'starter-docs',
    title: 'Documents reminder',
    body: 'Please bring your original National ID along with any supporting documents or tracking slip when visiting the counter.',
  },
  {
    id: 'starter-processing',
    title: 'Processing update',
    body: 'Thank you for checking in. Your application is currently under review — we will update you here as soon as it is ready.',
  },
  {
    id: 'starter-counter',
    title: 'Visit service desk',
    body: 'You can visit our service desk during working hours (Mon–Fri) for in-person assistance. Let us know if you need counter directions.',
  },
];

function storageKey(userId: number | undefined): string {
  return `huduma-quick-replies-v1-${userId ?? 'anon'}`;
}

export function loadQuickReplies(userId: number | undefined): QuickReplySnippet[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (raw === null) {
      window.localStorage.setItem(storageKey(userId), JSON.stringify(DEFAULT_STARTER_SNIPPETS));
      return [...DEFAULT_STARTER_SNIPPETS];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QuickReplySnippet =>
        Boolean(
          item &&
            typeof item === 'object' &&
            typeof (item as QuickReplySnippet).id === 'string' &&
            typeof (item as QuickReplySnippet).title === 'string' &&
            typeof (item as QuickReplySnippet).body === 'string',
        ),
    );
  } catch {
    return [];
  }
}

export function saveQuickReplies(
  userId: number | undefined,
  snippets: QuickReplySnippet[],
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey(userId), JSON.stringify(snippets));
  } catch {
    // Ignore quota/storage errors
  }
}

interface QuickRepliesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  snippets: QuickReplySnippet[];
  onChangeSnippets: (next: QuickReplySnippet[]) => void;
  onInsertSnippet: (snippet: QuickReplySnippet) => void;
  accentColor?: string;
}

export const QuickRepliesDialog: React.FC<QuickRepliesDialogProps> = ({
  open,
  onOpenChange,
  snippets,
  onChangeSnippets,
  onInsertSnippet,
  accentColor = '#DC2626',
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState('');
  const [bodyDraft, setBodyDraft] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setTitleDraft('');
      setBodyDraft('');
      setError(null);
    }
  }, [open]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const title = titleDraft.trim();
    const body = bodyDraft.trim();
    if (!title) {
      setError('Give this quick reply a short label.');
      return;
    }
    if (!body) {
      setError('Enter the message text to insert.');
      return;
    }
    setError(null);

    if (editingId) {
      onChangeSnippets(
        snippets.map((item) => (item.id === editingId ? {...item, title, body} : item)),
      );
    } else {
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `qr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      onChangeSnippets([{id, title, body}, ...snippets]);
    }
    setEditingId(null);
    setTitleDraft('');
    setBodyDraft('');
  };

  const handleStartEdit = (snippet: QuickReplySnippet) => {
    setEditingId(snippet.id);
    setTitleDraft(snippet.title);
    setBodyDraft(snippet.body);
    setError(null);
  };

  const handleDelete = (id: string) => {
    onChangeSnippets(snippets.filter((item) => item.id !== id));
    if (editingId === id) {
      setEditingId(null);
      setTitleDraft('');
      setBodyDraft('');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} maxWidthClassName="max-w-xl">
      <DialogHeader onClose={() => onOpenChange(false)}>
        <DialogTitle className="flex items-center gap-2">
          <BookmarkCheck className="h-4 w-4" style={{color: accentColor}} />
          <span>Saved Quick Replies</span>
        </DialogTitle>
        <DialogDescription>
          Create reusable desk responses and insert them anytime with{' '}
          <span className="font-mono font-semibold text-black dark:text-white">/reply</span>.
        </DialogDescription>
      </DialogHeader>
      <DialogBody className="max-h-[72vh] space-y-5 overflow-y-auto">
        <form
          onSubmit={handleSave}
          className="space-y-3 rounded-lg border border-neutral-200 bg-neutral-50/80 p-3.5 dark:border-neutral-800 dark:bg-neutral-900/70"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">
              {editingId ? 'Edit quick reply' : 'New quick reply'}
            </h3>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setTitleDraft('');
                  setBodyDraft('');
                  setError(null);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-black dark:text-neutral-400 dark:hover:text-white"
              >
                <X className="h-3 w-3" />
                <span>Cancel edit</span>
              </button>
            )}
          </div>
          <div className="space-y-2">
            <Input
              value={titleDraft}
              onChange={(e) => setTitleDraft(e.target.value)}
              placeholder="Short label (e.g. Tracking slip reminder)"
              maxLength={60}
              aria-label="Quick reply label"
            />
            <Textarea
              value={bodyDraft}
              onChange={(e) => setBodyDraft(e.target.value)}
              placeholder="Message text to insert when selected…"
              rows={3}
              maxLength={1000}
              aria-label="Quick reply message"
            />
          </div>
          {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}
          <div className="flex justify-end">
            <Button type="submit" size="sm">
              <Plus className="h-3.5 w-3.5" />
              <span>{editingId ? 'Save changes' : 'Save quick reply'}</span>
            </Button>
          </div>
        </form>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400">
              Your templates ({snippets.length})
            </h3>
          </div>

          {snippets.length === 0 ? (
            <div className="rounded-lg border border-dashed border-neutral-200 px-4 py-6 text-center text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
              No saved quick replies yet. Add one above and insert it fast with{' '}
              <span className="font-mono font-semibold text-black dark:text-white">/reply</span>.
            </div>
          ) : (
            <div className="divide-y divide-neutral-100 rounded-lg border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800">
              {snippets.map((snippet) => (
                <div
                  key={snippet.id}
                  className="flex items-start justify-between gap-3 px-3.5 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-black dark:text-white">
                      {snippet.title}
                    </div>
                    <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap text-xs text-neutral-600 dark:text-neutral-300">
                      {snippet.body}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        onOpenChange(false);
                        onInsertSnippet(snippet);
                      }}
                      title="Insert into message box"
                    >
                      <Send className="h-3 w-3" />
                      <span>Use</span>
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(snippet)}
                      aria-label={`Edit ${snippet.title}`}
                      title="Edit"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(snippet.id)}
                      aria-label={`Delete ${snippet.title}`}
                      title="Delete"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DialogBody>
    </Dialog>
  );
};
