import {AlertTriangle, ArrowLeft, Check, ChevronDown, ChevronUp, Copy, Home, RefreshCw} from 'lucide-react';
import React, {useState} from 'react';
import {HudumaLogoMark} from '../components/HudumaLogo.tsx';
import {Button} from '../components/ui/button.tsx';
import {getAuthToken} from '../lib/api.ts';
import {readCachedSessionUser} from '../lib/pwaCache.ts';

export interface CustomErrorPageProps {
  error?: unknown;
  reset?: () => void;
  info?: {componentStack?: string};
}

function formatErrorMessage(error: unknown): string {
  if (!error) return 'An unexpected application error occurred.';
  if (error instanceof Error) {
    return error.message || error.name || 'Unexpected error';
  }
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error, null, 2);
  } catch {
    return String(error);
  }
}

export const CustomErrorPage: React.FC<CustomErrorPageProps> = ({error, reset, info}) => {
  const [showDetails, setShowDetails] = useState(false);
  const [copied, setCopied] = useState(false);

  const cachedUser = readCachedSessionUser();
  const isSignedIn = Boolean(cachedUser || getAuthToken());
  const homeHref = isSignedIn ? '/channels/general' : '/centre';
  const homeLabel = isSignedIn ? 'Return to workspace' : 'Visit Huduma Centre';

  const errorMessage = formatErrorMessage(error);
  const stackText =
    error instanceof Error && error.stack
      ? error.stack
      : info?.componentStack
        ? info.componentStack.trim()
        : '';

  const handleCopyDetails = async () => {
    const details = [errorMessage, stackText].filter(Boolean).join('\n\n');
    if (!details || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(details);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleTryAgain = () => {
    if (reset) {
      reset();
      return;
    }
    window.location.reload();
  };

  const handleReload = () => {
    window.location.reload();
  };

  const handleGoBack = () => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.assign(homeHref);
  };

  const handleGoHome = () => {
    window.location.assign(homeHref);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 px-6 py-12 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <main className="mx-auto w-full max-w-lg text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
          <AlertTriangle className="h-8 w-8" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-center gap-2 text-xs font-medium text-red-700 dark:text-red-400">
          <span>Service view interrupted</span>
          <span aria-hidden="true" className="text-neutral-400 dark:text-neutral-600">
            ·
          </span>
          <span className="text-neutral-600 dark:text-neutral-400">Recovery options ready</span>
        </div>

        <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight text-balance text-neutral-900 sm:text-3xl dark:text-white">
          Something interrupted this page
        </h1>

        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
          This view ran into an unexpected display error before it finished loading. Your account
          session and saved data are safe — try restoring the view or reload the page.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <Button variant="primary" size="lg" onClick={handleTryAgain}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{reset ? 'Try again' : 'Reload page'}</span>
          </Button>

          {reset && (
            <Button variant="outline" size="lg" onClick={handleReload}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reload page</span>
            </Button>
          )}

          <Button variant="outline" size="lg" onClick={handleGoBack}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Go back</span>
          </Button>

          <Button variant="outline" size="lg" onClick={handleGoHome}>
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{homeLabel}</span>
          </Button>
        </div>

        {Boolean(error) && (
          <div className="mt-7 text-center">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowDetails((prev) => !prev)}
              aria-expanded={showDetails}
            >
              <span>{showDetails ? 'Hide technical details' : 'View technical details'}</span>
              {showDetails ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>

            {showDetails && (
              <div className="mt-3 rounded-xl border border-neutral-200 bg-white p-4 text-left dark:border-neutral-800 dark:bg-neutral-900">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Error details
                  </span>
                  <Button variant="subtle" size="xs" onClick={() => void handleCopyDetails()}>
                    {copied ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </Button>
                </div>
                <pre className="max-h-48 overflow-auto font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-neutral-700 dark:text-neutral-300">
                  {errorMessage}
                </pre>
              </div>
            )}
          </div>
        )}

        <footer className="mt-10 flex items-center justify-center gap-2 border-t border-neutral-200 pt-6 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          <HudumaLogoMark className="h-4 w-4 shrink-0" />
          <span>Huduma Hub · Kenya Public Service Delivery Platform</span>
        </footer>
      </main>
    </div>
  );
};
