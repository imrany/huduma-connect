import {Link} from '@tanstack/react-router';
import {AlertCircle, ArrowLeft, Home} from 'lucide-react';
import React from 'react';
import {HudumaLogoMark} from '../components/HudumaLogo.tsx';
import {Button, buttonVariants} from '../components/ui/button.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';

export const CustomNotFoundPage: React.FC = () => {
  const {user} = useHuduma();

  const handleGoBack = () => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.assign(user ? '/channels/general' : '/centre');
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-neutral-50 px-6 py-12 text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <main className="mx-auto w-full max-w-lg text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-red-200 bg-red-50 text-red-600 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400">
          <AlertCircle className="h-8 w-8" aria-hidden="true" />
        </div>

        <div className="flex items-center justify-center gap-2 text-xs font-medium text-red-700 dark:text-red-400">
          <span>Page not found</span>
          <span aria-hidden="true" className="text-neutral-400 dark:text-neutral-600">
            ·
          </span>
          <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-400">404</span>
        </div>

        <h1 className="mt-2.5 font-display text-2xl font-bold tracking-tight text-balance text-neutral-900 sm:text-3xl dark:text-white">
          We couldn&apos;t find that page
        </h1>

        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
          The link you followed may be broken, or the page may have been moved or removed from this
          Huduma Centre hub.
        </p>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
          <Link
            to={user ? '/channels/$channelId' : '/centre'}
            params={user ? {channelId: 'general'} : undefined}
            className={buttonVariants({variant: 'primary', size: 'lg'})}
          >
            <Home className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{user ? 'Return to workspace' : 'Visit Huduma Centre'}</span>
          </Link>

          <Button variant="outline" size="lg" onClick={handleGoBack}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Go back</span>
          </Button>
        </div>

        <footer className="mt-10 flex items-center justify-center gap-2 border-t border-neutral-200 pt-6 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
          <HudumaLogoMark className="h-4 w-4 shrink-0" />
          <span>Huduma Hub · Kenya Public Service Delivery Platform</span>
        </footer>
      </main>
    </div>
  );
};
