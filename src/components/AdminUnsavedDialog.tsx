import {useBlocker} from '@tanstack/react-router';
import React, {useEffect, useRef, useState} from 'react';
import {useToast} from '../context/ToastContext.tsx';
import {describeRouteLabel} from '../lib/navigationHistory.ts';
import {adminErrorText} from './AdminUiPrimitives.tsx';
import {Button} from './ui/button.tsx';
import {
  Dialog,
  DialogBody,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog.tsx';

export const AdminUnsavedDialog: React.FC<{
  pathname: string;
  hasUnsaved: boolean;
  canManageSettings: boolean;
  isOnline: boolean;
  unsavedSections: string[];
  centreName?: string;
  onDiscard: () => void;
  onSaveAll: () => Promise<boolean>;
}> = ({
  pathname,
  hasUnsaved,
  canManageSettings,
  isOnline,
  unsavedSections,
  centreName,
  onDiscard,
  onSaveAll,
}) => {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowNavRef = useRef(false);
  const hasUnsavedRef = useRef(false);
  const canGuardRef = useRef(false);

  canGuardRef.current = canManageSettings;
  hasUnsavedRef.current = Boolean(canManageSettings && hasUnsaved);

  useEffect(() => {
    if (!hasUnsaved) setError(null);
  }, [hasUnsaved]);

  const navBlocker = useBlocker({
    withResolver: true,
    enableBeforeUnload: () => canGuardRef.current && hasUnsavedRef.current,
    shouldBlockFn: ({current, next}) => {
      if (allowNavRef.current) return false;
      if (!canGuardRef.current || !hasUnsavedRef.current) return false;
      return current.pathname === pathname && next.pathname !== pathname;
    },
  });

  const proceed = () => {
    allowNavRef.current = true;
    hasUnsavedRef.current = false;
    if (navBlocker.status === 'blocked') {
      navBlocker.proceed();
    }
    window.setTimeout(() => {
      allowNavRef.current = false;
    }, 250);
  };

  const handleStay = () => {
    if (saving) return;
    setError(null);
    if (navBlocker.status === 'blocked') navBlocker.reset();
  };

  const handleIgnore = () => {
    onDiscard();
    setError(null);
    proceed();
  };

  const handleSaveAndContinue = async () => {
    if (!isOnline || saving) return;
    setError(null);
    setSaving(true);
    try {
      const ok = await onSaveAll();
      if (ok) {
        proceed();
      }
    } catch (err) {
      const msg = adminErrorText(err, 'Failed to save changes');
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const blocked = navBlocker.status === 'blocked';
  const targetLabel = blocked
    ? describeRouteLabel(navBlocker.next.pathname, {centreName})
    : 'another page';

  return (
    <Dialog
      open={blocked}
      onOpenChange={(open) => {
        if (!open) handleStay();
      }}
      maxWidthClassName="max-w-md"
    >
      {blocked && (
        <>
          <DialogHeader onClose={handleStay}>
            <DialogTitle>Save unsaved changes?</DialogTitle>
            <DialogDescription>
              You have unsaved changes on this settings page. Save your changes or ignore them
              before continuing to {targetLabel}.
            </DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            {unsavedSections.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-950 dark:border-amber-900/70 dark:bg-amber-950/30 dark:text-amber-200">
                <div className="font-semibold">Unsaved sections:</div>
                <ul className="mt-1 list-disc space-y-0.5 pl-4">
                  {unsavedSections.map((sectionName) => (
                    <li key={sectionName}>{sectionName}</li>
                  ))}
                </ul>
              </div>
            )}
            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}
            {!isOnline && (
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                You are currently offline. Reconnect to save, or ignore your edits to continue.
              </p>
            )}
          </DialogBody>
          <DialogFooter className="flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={handleStay}
            >
              Stay here
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={handleIgnore}
            >
              Ignore &amp; continue
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || !isOnline}
              onClick={() => void handleSaveAndContinue()}
            >
              {saving ? 'Saving…' : 'Save & continue'}
            </Button>
          </DialogFooter>
        </>
      )}
    </Dialog>
  );
};
