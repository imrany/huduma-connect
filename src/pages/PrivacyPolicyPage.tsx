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

export const PrivacyPolicyPage: React.FC = () => {
  const {user} = useHuduma();
  const {data: bootstrap} = useQuery({
    queryKey: ['bootstrap-status'],
    queryFn: () => api.getBootstrapStatus(),
    retry: 1,
  });
  const branding = bootstrap?.branding;
  const appTitle = 'Huduma Guide';
  const centreName = branding?.centerName || 'Huduma Centre';
  const dpoName = branding?.dpoName?.trim() || '';
  const dpoEmail = branding?.dpoEmail?.trim() || '';
  const dpoPhone = branding?.dpoPhone?.trim() || '';
  const odpcReg = branding?.odpcRegistrationNumber?.trim() || '';
  const hasDpoSetup = Boolean(dpoName || dpoEmail || dpoPhone || odpcReg);
  const isFirstRunSetup = Boolean(bootstrap && !bootstrap.hasAdmin);
  const backNav = useGoBack(
    isFirstRunSetup ? '/info' : '/centre',
    isFirstRunSetup ? 'About Huduma Guide' : 'Huduma Centre',
    {
      isAuthenticated: Boolean(user),
      centreName: bootstrap?.branding?.centerName,
      ignorePathnames: isFirstRunSetup ? ['/centre', '/register'] : undefined,
    },
  );

  useDocumentSeo(
    {
      title: `Privacy Policy — ${centreName} | Huduma Guide`,
      description: `How ${appTitle} at ${centreName} collects, protects, and handles citizen personal data under the Kenya Data Protection Act, 2019.`,
      path: '/privacy',
      image: branding?.heroImageUrl || '/og-image.png',
      imageAlt: `Privacy Policy — ${centreName} | Huduma Guide`,
      siteName: 'Huduma Guide',
    },
    '/privacy',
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
            Privacy Policy
          </h1>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
            How {appTitle} collects, protects, and handles your personal details under the{' '}
            <span className="font-semibold text-black dark:text-white">
              Kenya Data Protection Act, 2019
            </span>{' '}
            and the{' '}
            <span className="font-semibold text-black dark:text-white">
              Data Protection (General) Regulations, 2021
            </span>
            .
          </p>
          <p className="mt-2 text-xs text-neutral-500 dark:text-neutral-400">
            Last updated: December 26, 2026 · Policy version: 2026-12-26 ·{' '}
            <Link to="/terms" className="font-semibold text-red-600 hover:underline dark:text-red-400">
              Read Terms &amp; Conditions &rarr;
            </Link>
          </p>
        </div>

        <div className="divide-y divide-neutral-200 border-t border-neutral-200 text-sm leading-relaxed text-neutral-700 dark:divide-neutral-800 dark:border-neutral-800 dark:text-neutral-300">
          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              01. Who Runs This Service &amp; Why We Collect Your Info
            </h2>
            <p className="mt-2">
              {centreName} runs {appTitle} to help citizens reach government service desks, book
              centre events, and confirm their identity. We only collect and use your information
              to deliver public services, with your clear permission, and as required by Kenyan law.
              To register an account, you must confirm that you are at least 18 years old or acting
              as an authorized staff member.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              02. What Personal Information We Collect
            </h2>
            <p className="mt-2">
              We only ask for details needed to run your account and serve your desk requests:
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Account &amp; Contact Details:
                </span>{' '}
                Your full name, email address, Kenyan phone number, National ID (7–8 digits) or
                Maisha Namba (9 digits), and county or centre location.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Face Photos &amp; National ID Records:
                </span>{' '}
                If you turn on Face ID or verify your National ID / Maisha Namba, we collect your
                front ID photo, live selfie, and ID number only after you agree.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Messages, Files, Feedback &amp; Activity:
                </span>{' '}
                Room messages, private 1-to-1 desk chats, uploaded documents, voice notes, event
                bookings, optional satisfaction feedback after resolved inquiries (shown to
                administrators in aggregate without personal identifiers), notification preferences,
                and security activity logs.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  On-Device Checklists &amp; Bookmarks:
                </span>{' '}
                Document readiness checklists and saved service desks or events stay stored only in
                your browser&apos;s local storage and are not uploaded to our servers or shared with
                third parties.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Partner Messages:
                </span>{' '}
                Context-aware sponsor banners and cards are matched by room topic, time of day, and
                general device type. We count only aggregate views and clicks per campaign—never
                personal ad profiles or cross-site tracking.
              </li>
            </ul>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              03. How Your Data Is Checked, Encrypted &amp; Kept
            </h2>
            <p className="mt-2">
              Everything stays on {centreName}&apos;s own server. Your ID photos, face photos, and
              messages are never sent to outside AI companies or external services:
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Checked Privately on Our Server:
                </span>{' '}
                Reading your ID number and matching your live selfie to your ID or saved face photo
                happen directly on our server without sharing your images outside.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Protected &amp; Encrypted Storage:
                </span>{' '}
                All uploaded documents, photos, voice notes, messages, Face ID photos, and ID
                images are stored encrypted and locked so only you and authorized staff handling
                your request can open them.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Keeping Your ID Photos for Future Services:
                </span>{' '}
                Your encrypted front ID card photo and verification selfie remain saved on your
                account so Huduma desks can check them for future requests without making you
                upload your ID again every time. They are permanently deleted if you cancel a
                pending review, if an administrator resets your ID record, or when you delete your
                account.
              </li>
            </ul>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              04. Private 1-to-1 Desk Chats, Masked PII &amp; Staff Accountability
            </h2>
            <p className="mt-2">
              Messages in{' '}
              <span className="font-semibold text-black dark:text-white">#general</span> or public
              rooms can be read by people in those rooms, while private rooms are invite-only.
              Department desk inquiries, uploaded files, internal desk notes, and ID check records
              are strictly private to you, the officers assigned to your desk, and authorized centre
              administrators.
            </p>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Masked by Default &amp; Purpose-Bound Requests:
                </span>{' '}
                Your phone number, email address, location, National ID details, and face or ID
                photos remain masked from desk staff until a temporary, audited access request is
                active for your open inquiry.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Single-Use Face Photos, 30-Minute Auto-Revoke &amp; 4-Hour Cooldown:
                </span>{' '}
                Face photo grants allow strictly{' '}
                <span className="font-semibold text-black dark:text-white">
                  one View-once inspection
                </span>{' '}
                before revoking immediately. All approved desk data-access grants automatically
                expire and revoke after{' '}
                <span className="font-semibold text-black dark:text-white">30 minutes</span> (or
                immediately when an inquiry is resolved, released, reassigned, or transferred), with
                a{' '}
                <span className="font-semibold text-black dark:text-white">4-hour cooldown</span>{' '}
                between approved requests per desk.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Watermarked Previews &amp; Full Audit Logging:
                </span>{' '}
                Verification photo previews display viewer and timestamp watermarks with right-click
                and drag protection. Every time staff unmask protected details, view encrypted ID or
                face photos, change permissions, or revoke records, the action is permanently
                recorded under Kenya&apos;s Official Secrets Act (Cap. 187) and the Data Protection
                Act, 2019.
              </li>
            </ul>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              05. Single-Device Protection, Offline Drafts &amp; Breach Alerts
            </h2>
            <p className="mt-2">
              Your password, quick passcode, and backup recovery codes are protected before being
              saved so nobody—not even staff—can read them. Each account can only stay active on
              one device at a time, and you can lock your account immediately if needed. Recent
              messages and unsent replies are saved temporarily on your device so the app still
              works when signal drops; signing out or deleting your account clears those local
              copies right away. If a serious data incident ever occurs, {centreName} will notify
              the Office of the Data Protection Commissioner (ODPC) and affected users within 72
              hours as required by Kenyan law.
            </p>
          </section>

          <section className="py-6">
            <h2 className="font-display text-lg font-semibold text-black dark:text-white">
              06. Your Rights &amp; How to Reach Us
            </h2>
            <p className="mt-2">
              Under the Kenya Data Protection Act, 2019, you have the right to:
            </p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Get a Copy of Your Data:
                </span>{' '}
                Request a copy of your profile details, consent history, linked devices, ID check
                status, event bookings, and messages from{' '}
                <Link
                  to="/settings"
                  className="font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Account Settings &rarr; Data protection &amp; privacy rights
                </Link>
                . Once an administrator or authorized centre manager approves your request, you can
                download the copy once.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Fix Details or Withdraw Permission &amp; Revoke Desk Access:
                </span>{' '}
                Update your profile, request a verified phone number change, inspect active
                department data-access grants and click{' '}
                <span className="font-semibold text-black dark:text-white">Revoke access</span>{' '}
                anytime in{' '}
                <Link
                  to="/settings"
                  className="font-semibold text-red-600 hover:underline dark:text-red-400"
                >
                  Account Settings &rarr; Privacy
                </Link>
                , remove your saved Face ID photo anytime, or cancel a pending National ID check.
              </li>
              <li>
                <span className="font-semibold text-black dark:text-white">
                  Delete Your Account:
                </span>{' '}
                Permanently erase your account, messages, uploaded files, Face ID photo, and saved
                ID photos in Account Settings (if you are the only administrator or only officer on
                a desk, you must first hand over that role to someone else).
              </li>
            </ul>
            {hasDpoSetup && (
              <div className="mt-4 rounded-xl border border-neutral-200 bg-neutral-50 p-4 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                <div className="font-semibold text-black dark:text-white">
                  Data Protection Officer (DPO) &amp; Regulator Contact
                </div>
                <p className="mt-1 text-neutral-600 dark:text-neutral-400">
                  {[
                    dpoName || null,
                    dpoEmail ? (
                      <React.Fragment key="dpo-email">
                        Email:{' '}
                        <span className="font-semibold text-black dark:text-white">{dpoEmail}</span>
                      </React.Fragment>
                    ) : null,
                    dpoPhone ? `Phone: ${dpoPhone}` : null,
                    branding?.centerLocation?.trim() || null,
                    odpcReg ? `ODPC Registration: ${odpcReg}` : null,
                  ]
                    .filter(Boolean)
                    .map((part, idx) => (
                      <React.Fragment key={idx}>
                        {idx > 0 && ' · '}
                        {part}
                      </React.Fragment>
                    ))}
                  .
                </p>
                <p className="mt-1.5 text-neutral-600 dark:text-neutral-400">
                  If you ever feel your privacy rights were violated, you may file a complaint with
                  the{' '}
                  <a
                    href="https://www.odpc.go.ke"
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-red-600 hover:underline dark:text-red-400"
                  >
                    Office of the Data Protection Commissioner (ODPC) — odpc.go.ke
                  </a>{' '}
                  (complaints@odpc.go.ke).
                </p>
              </div>
            )}
          </section>
        </div>
      </main>

      <SiteFooter branding={branding} />
    </div>
  );
};
