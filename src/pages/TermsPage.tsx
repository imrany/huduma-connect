import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowLeft} from 'lucide-react';
import React from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';

export const TermsPage: React.FC = () => {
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
            Terms &amp; Conditions
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            Service rules and terms governing citizen, department officer, centre manager, and
            administrator access on {appTitle}.
          </p>
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Last updated: December 5, 2026 ·{' '}
            <Link to="/privacy" className="font-semibold text-red-600 hover:underline dark:text-red-400">
              Read Privacy Policy &rarr;
            </Link>
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 text-sm leading-relaxed text-neutral-700 dark:divide-neutral-800 dark:border-neutral-800 dark:text-neutral-300">
          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              01. Acceptance &amp; Official Purpose
            </h2>
            <p className="mt-2">
              By creating an account or accessing {appTitle}, you agree to use the service hub
              solely for legitimate public service inquiries, Huduma Centre coordination, event
              participation, and official agency communications.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              02. Account Accuracy, Identity Verification &amp; Locked Fields
            </h2>
            <p className="mt-2">
              Citizens and agency staff must register using accurate personal or official agency
              information, including a valid Kenyan phone number and Kenyan National ID or Maisha
              Namba where required. To prevent impersonation, verified phone numbers and National
              IDs are locked after setup; citizens must submit an authenticated phone change request
              for administrator approval to update a locked phone number. Submitting another
              person&apos;s ID card, falsified documents, or proxy selfies during National ID or
              Face ID checks is strictly prohibited and may result in immediate account suspension.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              03. Account Security, Linked Devices &amp; Emergency Lock
            </h2>
            <p className="mt-2">
              You are responsible for safeguarding your password, quick-login passcode, linked
              browser sessions, and single-use backup recovery codes. If you suspect unauthorized
              access, you may trigger an emergency account lock or sign out active sessions from
              Account Settings; locked accounts require verification and unlock by a Centre
              Administrator.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              04. Channel Conduct, Attachments &amp; Desk Workflows
            </h2>
            <p className="mt-2">
              Users must comply with published rules in{' '}
              <span className="font-semibold text-black dark:text-white">#general</span>, custom
              chatrooms, and department desks. Supporting documents, photos, voice notes, and videos
              must relate strictly to your inquiry. Abusive conduct, spam, unauthorized sharing of
              another citizen&apos;s records, or uploading malicious files is prohibited. Department
              officers may organize unresolved inquiries into desk tasks or transfer misrouted
              inquiries to the appropriate Huduma department desk.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Service Availability, Monitoring &amp; Account Termination
            </h2>
            <p className="mt-2">
              While offline caching queues messages during network interruptions, official
              submission occurs only after synchronization with the centre server. Channel activity
              and identity verification reviews are logged for auditability by authorized
              administrators and managers within their assigned permissions. You may delete your
              account permanently in Account Settings; however, the sole remaining administrator or
              sole department desk officer must first transfer their role to an eligible active user
              to maintain continuity of public service.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              06. Amendments &amp; Support
            </h2>
            <p className="mt-2">
              {appTitle} may update these terms as public service workflows evolve. For help with
              your account, locked-account recovery, or counter inquiries, contact{' '}
              <span className="font-semibold text-black dark:text-white">
                {branding?.supportEmail || 'support@hudumacentre.go.ke'}
              </span>
              {branding?.supportPhone ? ` or call ${branding.supportPhone}` : ''}
              {branding?.centerLocation ? ` (${branding.centerLocation})` : ''}.
            </p>
          </section>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
