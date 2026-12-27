import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowLeft} from 'lucide-react';
import React from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
import {Button} from '../components/ui/button.tsx';
import {useHuduma} from '../context/HudumaContext.tsx';
import {api} from '../lib/api.ts';
import {useGoBack} from '../lib/navigationHistory.ts';
import {useDocumentSeo} from '../lib/seo.ts';

export const TermsPage: React.FC = () => {
  const {user} = useHuduma();
  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });
  const branding = bootstrap?.branding;
  const appTitle = 'Huduma Hub';
  const centreName = branding?.centerName || 'Huduma Centre';
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const backNav = useGoBack(
    isFirstRunSetup ? '/info' : '/centre',
    isFirstRunSetup ? 'About Huduma Hub' : 'Huduma Centre',
    {
      isAuthenticated: Boolean(user),
      centreName: bootstrap?.branding?.centerName,
      ignorePathnames: isFirstRunSetup ? ['/centre', '/register'] : undefined,
    },
  );

  useDocumentSeo(
    {
      title: `Terms & Conditions — ${centreName} | Huduma Hub`,
      description: `Rules and service terms for citizens and government officers using ${appTitle} at ${centreName} under the Laws of the Republic of Kenya.`,
      path: '/terms',
      image: branding?.heroImageUrl || '/og-image.png',
      imageAlt: `Terms & Conditions — ${centreName} | Huduma Hub`,
      siteName: 'Huduma Hub',
    },
    '/terms',
  );

  return (
    <div className="flex min-h-screen flex-col text-black dark:text-neutral-100">
      <SiteHeader
        branding={branding}
        activeTab="none"
        isFirstRunSetup={isFirstRunSetup}
        floating
        hideExplore
      />

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 pt-20 pb-12 lg:pt-24">
        <div className="mb-8">
          <div className="flex flex-wrap items-center gap-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={backNav.goBack}
              aria-label={backNav.label}
              title={backNav.label}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
              <span>{backNav.label}</span>
            </Button>
          </div>
          <h1
            className="mt-4 font-display text-3xl font-bold tracking-tight text-black dark:text-white sm:text-4xl"
            style={{textWrap: 'balance'}}
          >
            Terms &amp; Conditions
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            Clear rules for everyone using {appTitle} under the Laws of the Republic of Kenya.
          </p>
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Last updated: December 26, 2026 · Policy version: 2026-12-26 ·{' '}
            <Link to="/privacy" className="font-semibold text-red-600 hover:underline dark:text-red-400">
              Read Privacy Policy &rarr;
            </Link>
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 text-sm leading-relaxed text-neutral-700 dark:divide-neutral-800 dark:border-neutral-800 dark:text-neutral-300">
          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              01. Eligibility &amp; Proper Use
            </h2>
            <p className="mt-2">
              By creating an account or signing in to {appTitle} at {centreName}, you confirm that
              you are at least 18 years old or acting as an authorized government officer. You agree
              to use {appTitle} only for genuine Kenyan public service requests, centre events, and
              official desk support.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              02. Real Details &amp; ID Checks
            </h2>
            <p className="mt-2">
              In line with Kenya&apos;s{' '}
              <span className="font-semibold text-black dark:text-white">
                Registration of Persons Act (Cap. 107)
              </span>{' '}
              and the{' '}
              <span className="font-semibold text-black dark:text-white">
                Kenya Data Protection Act, 2019
              </span>
              , you must register with your own true contact details and National ID or Maisha
              Namba. Once saved, National ID numbers and citizen phone numbers are locked; if you
              need to change a locked phone number, submit a phone-change request in Account
              Settings for administrator review. Using fake or altered IDs, someone else&apos;s
              documents, or someone else&apos;s face photo is strictly against the rules and may
              lead to account suspension and legal action.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              03. Account Safety &amp; Single-Device Use
            </h2>
            <p className="mt-2">
              Use of this platform is covered by Kenya&apos;s{' '}
              <span className="font-semibold text-black dark:text-white">
                Computer Misuse and Cybercrimes Act (Cap. 79C)
              </span>{' '}
              and the{' '}
              <span className="font-semibold text-black dark:text-white">
                Kenya Information and Communications Act (Cap. 411A)
              </span>
              . Trying to break into accounts, copy other people&apos;s information, share your
              login, or upload harmful files is illegal. Keep your password, quick passcode, and
              recovery codes safe. Accounts stay signed in on one device at a time, and you can
              lock your account right away in Account Settings if you think someone else has
              access.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              04. Private Desk Confidentiality &amp; Conduct
            </h2>
            <p className="mt-2">
              Follow the posted rules in{' '}
              <span className="font-semibold text-black dark:text-white">#general</span>, custom
              rooms, and department desks. Citizen requests, uploaded documents, voice notes, and ID
              records seen by staff are protected official records under Kenya&apos;s{' '}
              <span className="font-semibold text-black dark:text-white">
                Official Secrets Act (Cap. 187)
              </span>{' '}
              and the Data Protection Act, 2019. Citizen contact info, ID records, and face photos
              stay masked until an audited temporary grant is active: face photo access is strictly{' '}
              <span className="font-semibold text-black dark:text-white">single-view (View once)</span>,
              grants auto-revoke after 30 minutes or upon inquiry closure/transfer with a 4-hour
              cooldown between requests, and previews are watermarked. Staff must never copy,
              screenshot, or share citizen records outside official desk work. Every data grant, PII
              reveal, and encrypted ID or face photo view is permanently recorded.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Offline Messages &amp; Deleting Your Account
            </h2>
            <p className="mt-2">
              Messages written without internet are held on your device and reach the desk only once
              you are back online. Saved document checklists and bookmarked desks or events are
              stored locally in your browser. Optional post-resolution feedback should be accurate
              and respectful, and any clearly labeled partner messages are provided by independent
              sponsors supporting {centreName}&apos;s free citizen services. You can inspect and
              immediately revoke active desk data-access grants under{' '}
              <span className="font-semibold text-black dark:text-white">Privacy</span>, request a
              one-time download of your data once approved by an administrator or centre manager, or
              permanently delete your account anytime in{' '}
              <Link
                to="/settings"
                className="font-semibold text-red-600 hover:underline dark:text-red-400"
              >
                Account Settings
              </Link>
              . If you are the only active administrator or the only officer running a desk, you must
              first assign someone else to that role before deleting your account so citizens are not
              left without support.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              06. Kenyan Law &amp; Support Contact
            </h2>
            <p className="mt-2">
              These Terms &amp; Conditions follow the{' '}
              <span className="font-semibold text-black dark:text-white">
                Laws of the Republic of Kenya
              </span>
              . When important terms change, we update the policy date and version. For account help,
              privacy questions, or official support, contact{' '}
              <span className="font-semibold text-black dark:text-white">
                {branding?.dpoEmail || branding?.supportEmail || 'support@hudumacentre.go.ke'}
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
