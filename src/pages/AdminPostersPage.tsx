import {useNavigate} from '@tanstack/react-router';
import {Printer, QrCode} from 'lucide-react';
import {motion} from 'motion/react';
import React from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {
  ADMIN_ROW_NEUTRAL,
  ADMIN_TABLE_SURFACE,
  AdminEmptyState,
  AdminEntityBadge,
  AdminSection,
} from '../components/AdminUiPrimitives.tsx';
import {QrCodeSvg} from '../components/QrCodeSvg.tsx';
import {Button} from '../components/ui/button.tsx';
import {SkeletonList} from '../components/ui/skeleton.tsx';
import {useAdminGuard, useAdminOverviewQuery} from '../lib/adminHelpers.ts';
import {FAST_TRANSITION, staggerContainer, staggerItem} from '../lib/motion.ts';

export const AdminPostersPage: React.FC = () => {
  const navigate = useNavigate();
  const {ready} = useAdminGuard();
  const {data, isLoading, isError, isFetching, dataUpdatedAt, refetch} =
    useAdminOverviewQuery(ready);

  if (!ready) return null;

  const approvedDepts = (data?.departments || []).filter(
    (d) => !d.isGeneral && d.isApproved !== false,
  );

  return (
    <AdminLayout
      title="QR posters"
      description="Print entrance and counter QR posters so citizens can scan straight into the Service Directory and department requirements checklists."
      breadcrumbs={[{label: 'Operations'}, {label: 'QR Posters'}]}
      onRefresh={() => void refetch()}
      isRefreshing={isFetching}
      updatedAt={dataUpdatedAt}
      isError={isError}
      onRetry={() => void refetch()}
    >
      <section className="grid gap-6 border-t border-neutral-200 py-6 md:grid-cols-[1fr_auto] md:items-center dark:border-neutral-800">
        <div className="space-y-3">
          <h2 className="font-display text-xl font-bold text-black dark:text-white">
            Main entrance poster
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">
            Print this for the entrance. Citizens scan the QR code to open the public Service Directory for{' '}
            <span className="font-semibold text-black dark:text-white">
              {data?.branding?.centerLocation || 'this Huduma Centre'}
            </span>{' '}
            — no account or sign-in required.
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button onClick={() => void navigate({to: '/poster', search: {type: 'centre'}})}>
              <Printer className="h-3.5 w-3.5" />
              <span>Customise and print</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => void navigate({to: '/poster', search: {type: 'pack'}})}
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Print All Counters Pack</span>
            </Button>
          </div>
        </div>
        <QrCodeSvg
          value={`${window.location.origin}/centre`}
          size={140}
          className="h-32 w-32 rounded-lg border border-neutral-200 bg-white p-2 dark:border-neutral-700"
          ariaLabel="Huduma Centre entrance Service Directory QR preview"
        />
      </section>

      <AdminSection
        title="Department counter posters"
        description="Each QR code opens that counter’s service list, required documents, turnaround timelines, and official fees."
      >
        {!data ? (
          isLoading ? (
            <SkeletonList rows={4} withAvatar withAction bordered={false} label="Loading desks" className="mt-3" />
          ) : (
            <AdminEmptyState>No data loaded.</AdminEmptyState>
          )
        ) : approvedDepts.length === 0 ? (
          <AdminEmptyState>Approve or add a department under Service desks first.</AdminEmptyState>
        ) : (
          <motion.ul
            variants={staggerContainer}
            initial="hidden"
            animate="visible"
            className={`mt-3 divide-y divide-neutral-200/60 dark:divide-neutral-800/60 ${ADMIN_TABLE_SURFACE}`}
          >
            {approvedDepts.map((dept) => (
              <motion.li
                key={dept.id}
                variants={staggerItem}
                transition={FAST_TRANSITION}
                className="flex flex-wrap items-center justify-between gap-4 px-2 py-4 sm:px-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <AdminEntityBadge entity={dept} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-black dark:text-white">
                      {dept.name}
                    </div>
                    <div className="text-xs text-neutral-600 dark:text-neutral-400">
                      {dept.shortCode}
                      {dept.counterNumber
                        ? ` · Counter ${dept.counterNumber.replace(/^counter\s+/i, '')}`
                        : ''}
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-neutral-500 dark:text-neutral-400">
                      {dept.description}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void navigate({
                      to: '/poster',
                      search: {type: 'department', dept: dept.slug},
                    })
                  }
                  className={ADMIN_ROW_NEUTRAL}
                >
                  <QrCode className="h-3.5 w-3.5" />
                  <span>Open poster</span>
                </button>
              </motion.li>
            ))}
          </motion.ul>
        )}
      </AdminSection>
    </AdminLayout>
  );
};
