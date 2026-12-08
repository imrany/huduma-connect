import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import React from 'react';
import {api, type AppBranding} from '../lib/api.ts';

interface SiteFooterProps {
  branding?: AppBranding;
}

export const SiteFooter: React.FC<SiteFooterProps> = ({branding}) => {
  const year = new Date().getFullYear();
  const centerName = branding?.centerName;

  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });

  const centreIsConfigured = Boolean(bootstrap?.hasAdmin);
  const appVersion =
    bootstrap?.appVersion || bootstrap?.updates?.currentVersion || '0.1.0';
  const hasUpdate = Boolean(bootstrap?.updates?.hasUpdateAvailable);

  return (
    <footer className="border-t border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-6 py-8 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs text-neutral-600 dark:text-neutral-400">
          <span className="font-semibold text-black dark:text-white">Powered by Huduma Hub</span>
          <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden="true">
            ·
          </span>
          <Link
            to="/releases"
            className="font-mono text-[11px] font-semibold tabular-nums text-neutral-700 transition hover:text-black hover:underline dark:text-neutral-300 dark:hover:text-white"
          >
            v{appVersion}
          </Link>
          {centreIsConfigured && centerName && centerName !== 'Huduma Centre' && (
            <>
              <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden="true">
                ·
              </span>
              <span className="text-neutral-700 dark:text-neutral-300">{centerName}</span>
            </>
          )}
          <span className="mx-2 text-neutral-300 dark:text-neutral-700" aria-hidden="true">
            ·
          </span>
          <span>&copy; {year} Huduma Hub. All rights reserved.</span>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-neutral-600 dark:text-neutral-400"
        >
          {centreIsConfigured && (
            <Link
              to="/centre"
              className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
            >
              Huduma Centre
            </Link>
          )}
          <Link
            to="/info"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            About System
          </Link>
          <Link
            to="/releases"
            className="inline-flex items-center gap-1.5 transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            <span>Releases</span>
            {hasUpdate && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-red-600"
                title="Update available"
              />
            )}
          </Link>
          <Link
            to="/privacy"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            Privacy Policy
          </Link>
          <Link
            to="/terms"
            className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
          >
            Terms &amp; Conditions
          </Link>
          {centreIsConfigured ? (
            <>
              <Link
                to="/register"
                search={{mode: 'citizen'}}
                className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
              >
                Register
              </Link>
              <Link
                to="/login"
                className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
              >
                Sign In
              </Link>
            </>
          ) : (
            <Link
              to="/login"
              className="transition hover:text-black hover:underline dark:hover:text-white whitespace-nowrap"
            >
              Start Setup
            </Link>
          )}
        </nav>
      </div>
    </footer>
  );
};
