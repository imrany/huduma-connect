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
            Service guidelines and terms governing citizen, department officer, and administrator
            access on {appTitle}.
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 text-sm leading-relaxed text-neutral-700 dark:divide-neutral-800 dark:border-neutral-800 dark:text-neutral-300">
          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              01. Acceptance of Terms
            </h2>
            <p className="mt-2">
              By creating an account or accessing {appTitle}, you agree to use the digital service
              hub strictly for legitimate public service inquiries, counter coordination, and
              official Huduma Centre communications.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              02. Account Accuracy &amp; Security
            </h2>
            <p className="mt-2">
              Citizens and agency officers must provide accurate registration details, keep strong
              passwords confidential, and safeguard any single-use recovery codes or quick login
              passcodes. Centre administrators reserve the right to suspend or block accounts that
              impersonate officials or violate service standards.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              03. Acceptable Communications &amp; Uploads
            </h2>
            <p className="mt-2">
              Users may upload supporting photos, documents, audio, or video strictly relevant to
              their inquiry. Abusive language, spam, unauthorized redistribution of other
              citizens&apos; records, or uploading harmful files is prohibited.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              04. Service Availability &amp; Monitoring
            </h2>
            <p className="mt-2">
              While offline caching queues messages during temporary network interruptions, official
              submission occurs once synchronized with the centre server. Communications across
              channels are logged for service quality assurance and auditability by authorized
              centre administrators and read-only managers.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Amendments &amp; Support
            </h2>
            <p className="mt-2">
              {appTitle} may update these terms as public service workflows evolve. For assistance
              with your account or counter inquiries, contact{' '}
              <span className="font-semibold text-black dark:text-white">
                {branding?.supportEmail || 'support@hudumacentre.go.ke'}
              </span>
              {branding?.supportPhone ? ` or call ${branding.supportPhone}` : ''}.
            </p>
          </section>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
