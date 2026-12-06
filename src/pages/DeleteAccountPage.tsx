import {useNavigate} from '@tanstack/react-router';
import {ArrowLeft, Eye, EyeOff, ShieldAlert, Trash2} from 'lucide-react';
import React, {useEffect, useId, useState} from 'react';
import {OfflineBanner} from '../components/OfflineBanner.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select} from '../components/ui/input.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api, maskValue, type LookupUserCandidate} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {clearAllOfflineCache, clearUserOutbox} from '../lib/offlineDb.ts';

function failMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

const Field: React.FC<{
  label: string;
  children: (props: {id: string; 'aria-describedby'?: string}) => React.ReactNode;
}> = ({label, children}) => {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
        {label}
      </label>
      {children({id})}
    </div>
  );
};

const PasswordInput: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & {id?: string}
> = (props) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? 'text' : 'password'} className="pr-10" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-red-600 dark:text-neutral-400 dark:hover:text-white"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
};

export const DeleteAccountPage: React.FC = () => {
  const navigate = useNavigate();
  const {user, isAuthLoading, isOnline, logout} = useHuduma();

  const backNav = useGoBack('/settings', 'Settings', {
    isAuthenticated: Boolean(user),
  });

  const [transferCandidates, setTransferCandidates] = useState<LookupUserCandidate[]>([]);
  const [otherManagersCount, setOtherManagersCount] = useState(0);
  const [loadingTransfer, setLoadingTransfer] = useState(false);
  const [selectedTransferUserId, setSelectedTransferUserId] = useState('');
  const [transferIdentifier, setTransferIdentifier] = useState('');
  const [verifiedTransferUser, setVerifiedTransferUser] =
    useState<LookupUserCandidate | null>(null);
  const [lookingUpTransfer, setLookingUpTransfer] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!isAuthLoading && !user) {
      void navigate({to: '/login'});
    }
  }, [isAuthLoading, user, navigate]);

  useEffect(() => {
    if (!user || !isOnline) return;
    if (user.role !== 'admin' && user.role !== 'department') return;
    let cancelled = false;
    setLoadingTransfer(true);
    void api
      .getTransferCandidates()
      .then((res) => {
        if (cancelled) return;
        setTransferCandidates(res.candidates || []);
        setOtherManagersCount(res.otherManagersCount ?? 0);
      })
      .catch(() => {
        if (cancelled) return;
        setTransferCandidates([]);
        setOtherManagersCount(0);
      })
      .finally(() => {
        if (!cancelled) setLoadingTransfer(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, isOnline]);

  if (isAuthLoading || !user) return null;

  const canDeleteAccount = user.role !== 'manager';
  const requiresRoleTransfer =
    (user.role === 'admin' || user.role === 'department') && otherManagersCount === 0;
  const hasTransferTarget = Boolean(
    verifiedTransferUser || selectedTransferUserId || transferIdentifier.trim(),
  );

  const handleLookupTransferUser = async () => {
    const q = transferIdentifier.trim();
    if (!q) return;
    setLookingUpTransfer(true);
    setDeleteError(null);
    try {
      const res = await api.getTransferCandidates(q);
      if (res.candidate) {
        setVerifiedTransferUser(res.candidate);
        setSelectedTransferUserId(String(res.candidate.id));
      }
    } catch (err) {
      setVerifiedTransferUser(null);
      setDeleteError(failMessage(err, 'No matching user found for role transfer.'));
    } finally {
      setLookingUpTransfer(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canDeleteAccount || deleting || !isOnline) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      const transferId =
        verifiedTransferUser?.id ||
        (selectedTransferUserId ? Number(selectedTransferUserId) : undefined);
      await api.deleteMyAccount({
        currentPassword: deletePassword,
        ...(transferId ? {transferToUserId: transferId} : {}),
        ...(!transferId && transferIdentifier.trim()
          ? {transferToIdentifier: transferIdentifier.trim()}
          : {}),
      });
      await Promise.all([clearUserOutbox(user.id), clearAllOfflineCache()]).catch(() => {});
      logout();
      void navigate({to: '/login'});
    } catch (err) {
      setDeleteError(
        failMessage(
          err,
          'Could not delete your account. Check your password or transfer the role first.',
        ),
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <OfflineBanner />

      <main className="mx-auto max-w-2xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        <div>
          <Button variant="ghost" size="sm" onClick={backNav.goBack} disabled={deleting}>
            <ArrowLeft className="h-4 w-4" />
            <span>{backNav.label}</span>
          </Button>
        </div>

        <header className="border-b border-neutral-200 pb-6 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Trash2 className="h-5 w-5 text-red-600 dark:text-red-400" />
            <h1 className="font-display text-2xl font-bold tracking-tight text-black dark:text-white">
              Delete your account
            </h1>
          </div>
          <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-400">
            This permanently deletes your profile, messages, and uploaded files. You can’t undo it.
          </p>
        </header>

        {!canDeleteAccount ? (
          <div className="space-y-4 rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
            <p className="text-sm text-neutral-700 dark:text-neutral-300">
              Centre manager accounts can only be removed by the Centre Administrator.
            </p>
            <Button type="button" variant="outline" size="sm" onClick={backNav.goBack}>
              Back to Settings
            </Button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleDeleteAccount(e)} className="space-y-6">
            {(user.role === 'admin' || user.role === 'department') && (
              <section className="space-y-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-5 dark:border-neutral-800 dark:bg-neutral-900/60">
                <div className="flex items-start gap-2.5 text-xs">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  <div className="text-neutral-700 dark:text-neutral-300">
                    {requiresRoleTransfer ? (
                      <>
                        <span className="font-semibold text-red-700 dark:text-red-400">
                          Role transfer required.
                        </span>{' '}
                        {user.role === 'admin'
                          ? 'No other administrator exists. Choose an active user to take over as administrator.'
                          : 'No other officer manages this department desk. Choose an active user to take over this desk.'}
                      </>
                    ) : (
                      <>
                        <span className="font-semibold">Optional role handover.</span>{' '}
                        {otherManagersCount} other active{' '}
                        {user.role === 'admin' ? 'administrator(s)' : 'desk officer(s)'} exist, or you can transfer your role to another user.
                      </>
                    )}
                  </div>
                </div>

                {loadingTransfer ? (
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Loading eligible users…
                  </p>
                ) : (
                  <div className="space-y-4">
                    {transferCandidates.length > 0 && (
                      <Field
                        label={
                          requiresRoleTransfer
                            ? 'Transfer role to user'
                            : 'Transfer role (optional)'
                        }
                      >
                        {(p) => (
                          <Select
                            {...p}
                            value={selectedTransferUserId}
                            onChange={(e) => {
                              setSelectedTransferUserId(e.target.value);
                              setVerifiedTransferUser(null);
                              setDeleteError(null);
                            }}
                          >
                            <option value="">
                              {requiresRoleTransfer
                                ? 'Select a user to transfer role…'
                                : 'Keep existing team without transfer'}
                            </option>
                            {transferCandidates.map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.name} ({maskValue(c.email, 'email')} · {c.role})
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    )}

                    <div className="space-y-1.5">
                      <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Or look up by email, phone, or National ID
                      </label>
                      <div className="flex gap-2">
                        <Input
                          type="text"
                          value={transferIdentifier}
                          onChange={(e) => {
                            setTransferIdentifier(e.target.value);
                            setVerifiedTransferUser(null);
                          }}
                          placeholder="user@example.com, +254..., or ID"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={lookingUpTransfer || !transferIdentifier.trim() || !isOnline}
                          onClick={() => void handleLookupTransferUser()}
                        >
                          {lookingUpTransfer ? 'Finding…' : 'Verify'}
                        </Button>
                      </div>
                      {verifiedTransferUser && (
                        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          Verified: {verifiedTransferUser.name} (
                          {maskValue(verifiedTransferUser.email, 'email')})
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </section>
            )}

            <section className="space-y-4 rounded-xl border border-neutral-200 p-5 dark:border-neutral-800">
              <Field label="Your password">
                {(p) => (
                  <PasswordInput
                    {...p}
                    required
                    autoComplete="current-password"
                    value={deletePassword}
                    onChange={(e) => {
                      setDeletePassword(e.target.value);
                      setDeleteError(null);
                    }}
                  />
                )}
              </Field>
              <Field label="Type DELETE to confirm">
                {(p) => (
                  <Input
                    {...p}
                    type="text"
                    autoComplete="off"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="DELETE"
                  />
                )}
              </Field>

              {deleteError && (
                <p
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200"
                >
                  {deleteError}
                </p>
              )}
            </section>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-neutral-200 pt-5 dark:border-neutral-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={backNav.goBack}
                disabled={deleting}
              >
                Cancel
              </Button>
              <button
                type="submit"
                disabled={
                  deleting ||
                  !isOnline ||
                  !deletePassword ||
                  deleteConfirmText !== 'DELETE' ||
                  (requiresRoleTransfer && !hasTransferTarget)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{deleting ? 'Deleting…' : 'Delete my account'}</span>
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
};
