import {useQuery} from '@tanstack/react-query';
import {Link} from '@tanstack/react-router';
import {ArrowLeft} from 'lucide-react';
import React from 'react';
import {SiteFooter} from '../components/SiteFooter.tsx';
import {SiteHeader} from '../components/SiteHeader.tsx';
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
            <button
              type="button"
              onClick={backNav.goBack}
              aria-label={backNav.label}
              title={backNav.label}
              className="inline-flex items-center gap-1.5 rounded-md py-1.5 text-xs font-semibold text-neutral-600 transition hover:text-black focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 [@media(pointer:coarse)]:min-h-[40px] dark:text-neutral-400 dark:hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span>{backNav.label}</span>
            </button>
            {!isFirstRunSetup && bootstrap?.hasAdmin && (
              <Link
                to="/centre"
                className="text-xs font-semibold text-red-600 transition hover:underline dark:text-red-400"
              >
                {centreName} Directory &rarr;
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
            Clear rules for everyone using {appTitle} under the Laws of the Republic of Kenya.
          </p>
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Last updated: December 5, 2026 · Policy version: 2026-12-05 ·{' '}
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
              and the Data Protection Act, 2019. Staff must never copy, screenshot, or share citizen
              records outside official desk work. Every time staff open an encrypted ID or face
              photo, the view is recorded.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Offline Messages &amp; Deleting Your Account
            </h2>
            <p className="mt-2">
              Messages written without internet are held on your device and reach the desk only once
              you are back online. You can request a copy of your data (available for a one-time
              download once approved by an administrator or centre manager) or permanently delete
              your account anytime in{' '}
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
