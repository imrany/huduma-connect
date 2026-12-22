import {Link, useNavigate} from '@tanstack/react-router';
import {AlertCircle, ArrowLeft, Building2, Home, RefreshCw, Search} from 'lucide-react';
import React from 'react';
import {useHuduma} from '../context/HudumaContext.tsx';
import {CentreLogo} from '../components/HudumaLogo.tsx';

export const CustomNotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const {user} = useHuduma();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 px-6 py-12 text-black dark:bg-neutral-950 dark:text-neutral-100">
      <div className="mx-auto w-full max-w-md text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600 shadow-sm dark:border-red-900/50 dark:bg-red-950/50 dark:text-red-400">
          <AlertCircle className="h-8 w-8" />
        </div>

        <div className="text-xs font-semibold uppercase tracking-widest text-red-600 dark:text-red-400">
          Page not found · 404
        </div>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-neutral-900 dark:text-white">
          We couldn't find that page
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
          The link you followed may be broken, or the page may have been moved or removed from this
          Huduma Centre hub.
        </p>

        <div className="mt-8 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => window.history.back()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 text-xs font-medium whitespace-nowrap text-neutral-700 transition hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Go back</span>
          </button>

          <Link
            to={user ? '/channels/$channelId' : '/centre'}
            params={user ? {channelId: 'general'} : undefined}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold whitespace-nowrap text-white transition hover:bg-red-700"
          >
            <Home className="h-3.5 w-3.5" />
            <span>{user ? 'Return to workspace' : 'Visit Huduma Centre'}</span>
          </Link>
        </div>

        <div className="mt-12 border-t border-neutral-200 pt-6 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          Huduma Hub · Kenya Public Service Delivery Platform
        </div>
      </div>
    </div>
  );
};
