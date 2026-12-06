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
            How {appTitle} collects, verifies, protects, and deletes citizen and department service
            records in line with the Kenya Data Protection Act, 2019.
          </p>
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Last updated: December 5, 2026 ·{' '}
            <Link to="/terms" className="font-semibold text-red-600 hover:underline dark:text-red-400">
              Read Terms &amp; Conditions &rarr;
            </Link>
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 text-sm leading-relaxed text-neutral-700 dark:divide-neutral-800 dark:border-neutral-800 dark:text-neutral-300">
          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              01. Information We Collect
            </h2>
            <p className="mt-2">
              When you register or update your profile on {appTitle}, we collect the details needed
              to route and verify public service inquiries: your full name, email address, Kenyan
              phone number, Kenyan National ID (7–8 digits) or Maisha Namba (9 digits), county or
              branch location, and encrypted authentication credentials. Department desks also
              provide official agency contact details, counter numbers, service hours, and branch
              locations.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              02. Kenyan National ID &amp; Biometric Face Verification
            </h2>
            <p className="mt-2">
              When you verify a Kenyan National ID or Maisha Namba or use Face ID, {appTitle}{' '}
              processes data locally without transmitting your ID photos or portraits to external
              third-party AI services:
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-semibold text-black dark:text-white">
                  National ID &amp; selfie checks:
                </span>{' '}
                Your physical ID card front photo and live selfie are compared locally to confirm
                portrait similarity. Raw ID card and selfie photos are{' '}
                <span className="font-semibold text-black dark:text-white">
                  automatically and permanently deleted immediately
                </span>{' '}
                upon automated approval or mismatch rejection.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  24-hour manual review purge:
                </span>{' '}
                If a borderline check enters the administrator review queue, encrypted temporary
                photos are kept strictly for authorized administrator inspection and are automatically
                purged as soon as a decision is recorded, if you cancel the request, or within 24
                hours—whichever comes first.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Face ID reference photo:
                </span>{' '}
                If you enroll a private Face ID reference photo, it stays linked solely to your
                account for identity checks required by specific service desks, sensitive phone
                number changes, or device linking. You may update or remove your Face ID reference
                anytime in Account Settings.
              </li>
            </ul>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              03. Private 1-to-1 Inquiry Confidentiality &amp; Desk Workflows
            </h2>
            <p className="mt-2">
              Messages sent in{' '}
              <span className="font-semibold text-black dark:text-white">#general</span> or public
              custom chatrooms are visible to authorized participants in those rooms, while private
              custom rooms are restricted to invited members and centre administrators. Messages,
              attachments, internal desk notes, case tasks, and status logs inside a department desk
              are scoped strictly as private 1-to-1 inquiries between you, authorized officers on
              that desk, and designated centre administrators/managers. When your inquiry is
              transferred to another Huduma desk, relevant inquiry context is shared with the
              receiving desk to prevent duplicate submissions.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              04. Attachments, Events &amp; Offline Browser Storage
            </h2>
            <p className="mt-2">
              Uploaded documents, photos, videos, and voice notes are stored behind authenticated
              access controls. Event RSVPs record your attendance count and booking status for
              Huduma Centre briefings and outreach clinics. For offline-first reliability, recent
              channel messages, draft replies, and unsent outbox items are cached locally in your
              browser&apos;s IndexedDB and session storage, which you can clear anytime from Account
              Settings.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Session Security, Device Linking &amp; Notifications
            </h2>
            <p className="mt-2">
              Passwords and single-use backup recovery codes are salted and hashed before storage.
              To protect your account against unauthorized access, {appTitle} records active session
              metadata, trusted device links, and security lock events. With your consent, we store
              Web Push subscription keys and send email alerts for inquiry replies, password resets,
              and official broadcasts—all configurable in Account Settings.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              06. Your Rights, Retention &amp; Contact
            </h2>
            <p className="mt-2">
              Under the Kenya Data Protection Act, 2019, you may access your profile details,
              request correction of locked identity fields (such as citizen phone changes verified
              with administrator review), leave department rooms to delete personal threads, or
              permanently delete your account and uploaded files from Account Settings (subject to
              role handover if you are the sole active administrator or desk officer). For privacy
              inquiries or data requests, contact{' '}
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
