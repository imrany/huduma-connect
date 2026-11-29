import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowLeft} from 'lucide-react';
import React from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';

export const PrivacyPolicyPage: React.FC = () => {
  const {user} = useHuduma();
  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });
  const backNav = useGoBack('/info', 'About System', {
    isAuthenticated: Boolean(user),
    centreName: bootstrap?.branding?.centerName,
  });

  const branding = bootstrap?.branding;
  const appTitle = 'Huduma Hub';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);

  return (
    <div className="flex min-h-screen flex-col bg-white text-black dark:bg-neutral-950 dark:text-neutral-100">
      <SiteHeader branding={branding} activeTab="none" isFirstRunSetup={isFirstRunSetup} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12">
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={backNav.goBack}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 transition hover:text-black dark:text-neutral-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{backNav.label}</span>
            </button>
            {!isFirstRunSetup && bootstrap?.hasAdmin && (
              <Link
                to="/centre"
                className="text-xs font-semibold text-red-600 transition hover:underline dark:text-red-400"
              >
                {branding?.centerName || 'Huduma Centre'} Directory &rarr;
              </Link>
            )}
          </div>
          <h1
            className="mt-4 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl"
            style={{textWrap: 'balance'}}
          >
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            How {appTitle} collects, protects, and manages citizen and department service records.
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 text-sm leading-relaxed text-neutral-700 dark:divide-neutral-800 dark:border-neutral-800 dark:text-neutral-300">
          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              01. Information We Collect
            </h2>
            <p className="mt-2">
              When you register on {appTitle}, we collect the identity details required to route and
              verify public service inquiries: your full name, email address, phone number, National
              ID or staff identifier, county or branch location, and encrypted authentication
              credentials. Department desks also provide official agency contact information and
              counter details.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              02. Private 1-to-1 Inquiry Confidentiality
            </h2>
            <p className="mt-2">
              Messages sent in <span className="font-semibold text-black dark:text-white">#general</span> are
              visible to signed-in members of the service hub for branch announcements and general
              guidance. Messages and attachments shared inside a department desk channel are scoped
              strictly as private 1-to-1 inquiries between the citizen, authorized officers assigned
              to that department, and designated centre administrators/monitors.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              03. Attachments, Voice Notes &amp; Offline Caching
            </h2>
            <p className="mt-2">
              Uploaded documents, photos, videos, and voice notes are stored behind signed,
              expiring access links. For offline-first reliability, recent channel messages and
              unsent outbox items are cached locally in your browser&apos;s IndexedDB and can be
              cleared anytime from your Account Settings page.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              04. Web Push &amp; Email Notifications
            </h2>
            <p className="mt-2">
              With your consent, {appTitle} stores browser Web Push subscription keys and delivers
              email alerts for inquiry replies, password recovery codes, and official centre
              broadcasts. You can enable or disable push and email alerts anytime in Account
              Settings.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Data Security &amp; Contact
            </h2>
            <p className="mt-2">
              Passwords and backup recovery codes are salted and hashed before storage. For privacy
              questions or record updates, contact{' '}
              <span className="font-semibold text-black dark:text-white">
                {branding?.supportEmail || 'support@hudumacentre.go.ke'}
              </span>
              {branding?.centerLocation ? ` (${branding.centerLocation})` : ''}.
            </p>
          </section>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
