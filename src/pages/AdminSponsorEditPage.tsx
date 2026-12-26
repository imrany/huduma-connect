import {useQuery, useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate, useParams} from '@tanstack/react-router';
import {Globe, Handshake, Mail, MapPin, Phone, Save} from 'lucide-react';
import React, {useEffect, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
import {AdminPartnerManagersCard} from '../components/AdminPartnerManagersCard.tsx';
import {
  ADMIN_ACCENT_SWATCHES,
  ADMIN_FIELD,
  ADMIN_ROW_NEUTRAL,
  AdminField,
  adminErrorText,
} from '../components/AdminUiPrimitives.tsx';
import {ImagePickerDropzone} from '../components/ImagePickerDropzone.tsx';
import {MediaImage} from '../components/MediaPlaceholder.tsx';
import {Button} from '../components/ui/button.tsx';
import {Input, Select, Textarea} from '../components/ui/input.tsx';
import {useToast} from '../context/ToastContext.tsx';
import {useAdminGuard} from '../lib/adminHelpers.ts';
import {api, type SponsorCategory, type SponsorTier} from '../lib/api.ts';
import {
  deriveSlugPreview,
  EMPTY_SPONSOR_FORM,
  SPONSOR_CATEGORIES,
  SPONSOR_TIERS,
  tierBadgeClass,
  tierLabel,
} from '../lib/sponsorFormConstants.ts';

export const AdminSponsorEditPage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard('canManageSettings');
  const {sponsorId: rawSponsorId} = useParams({strict: false}) as {sponsorId?: string};
  const sponsorId = Number(rawSponsorId);
  const validSponsorId = Number.isInteger(sponsorId) && sponsorId > 0;

  const {data, isLoading, isError} = useQuery({
    queryKey: ['admin-sponsors'],
    enabled: Boolean(ready && isOnline && validSponsorId),
    queryFn: () => api.getAdminSponsors(),
  });

  const sponsor = data?.sponsors.find((s) => s.id === sponsorId) ?? null;

  const [form, setForm] = useState(EMPTY_SPONSOR_FORM);
  const [initializedForId, setInitializedForId] = useState<number | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!sponsor || initializedForId === sponsor.id) return;
    setForm({
      name: sponsor.name,
      slug: sponsor.slug,
      tagline: sponsor.tagline,
      description: sponsor.description,
      category: sponsor.category,
      tier: sponsor.tier,
      websiteUrl: sponsor.websiteUrl,
      contactPhone: sponsor.contactPhone,
      contactEmail: sponsor.contactEmail,
      location: sponsor.location,
      county: sponsor.county,
      accentColor: sponsor.accentColor || '#059669',
      sortOrder: String(sponsor.sortOrder ?? 0),
      showOnCentrePage: sponsor.showOnCentrePage,
      isActive: sponsor.isActive,
      removeLogo: false,
      removeBannerImage: false,
    });
    setLogoFile(null);
    setBannerFile(null);
    setFormError(null);
    setInitializedForId(sponsor.id);
  }, [sponsor, initializedForId]);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  useEffect(() => {
    if (!bannerFile) {
      setBannerPreview(null);
      return;
    }
    const url = URL.createObjectURL(bannerFile);
    setBannerPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [bannerFile]);

  if (!ready) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsor) return;
    setFormError(null);

    if (!form.name.trim()) {
      setFormError('Partner name is required.');
      return;
    }

    const rawWeb = form.websiteUrl.trim();
    if (rawWeb && !/^https?:\/\//i.test(rawWeb)) {
      setFormError('Website URL must start with http:// or https://.');
      return;
    }

    const rawEmail = form.contactEmail.trim();
    if (rawEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      setFormError('Enter a valid partner contact email address.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = new FormData();
      payload.append('name', form.name.trim());
      if (form.slug.trim()) payload.append('slug', form.slug.trim());
      payload.append('tagline', form.tagline.trim());
      payload.append('description', form.description.trim());
      payload.append('category', form.category);
      payload.append('tier', form.tier);
      payload.append('websiteUrl', rawWeb);
      payload.append('contactPhone', form.contactPhone.trim());
      payload.append('contactEmail', rawEmail);
      payload.append('location', form.location.trim());
      payload.append('county', form.county.trim());
      payload.append('accentColor', form.accentColor.trim() || '#059669');
      const orderNum = Math.max(0, Math.min(999, Math.trunc(Number(form.sortOrder) || 0)));
      payload.append('sortOrder', String(orderNum));
      payload.append('showOnCentrePage', String(form.showOnCentrePage));
      payload.append('isActive', String(form.isActive));
      if (logoFile) payload.append('logo', logoFile);
      if (bannerFile) payload.append('bannerImage', bannerFile);
      if (form.removeLogo) payload.append('removeLogo', 'true');
      if (form.removeBannerImage) payload.append('removeBannerImage', 'true');

      await api.updateAdminSponsor(sponsor.id, payload);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['public-partners']}),
        queryClient.invalidateQueries({queryKey: ['chatroom-ad']}),
        queryClient.invalidateQueries({queryKey: ['event-sponsor-options']}),
      ]);

      toast.success(`${form.name.trim()} changes are live.`, {title: 'Partner updated'});
      void navigate({to: '/admin/sponsors'});
    } catch (err) {
      setFormError(adminErrorText(err, 'Unable to save partner.'));
    } finally {
      setSubmitting(false);
    }
  };

  const breadcrumbs = [
    {label: 'Operations'},
    {label: 'Sponsors & ads', to: '/admin/sponsors'},
    {label: sponsor ? `Edit ${sponsor.name}` : 'Edit partner'},
  ];

  if (!validSponsorId || (!isLoading && (isError || !sponsor))) {
    return (
      <AdminLayout
        title="Partner not found"
        description="The requested partner record could not be loaded."
        breadcrumbs={breadcrumbs}
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center dark:border-neutral-800 dark:bg-neutral-900">
            <Handshake className="mx-auto mb-2 h-7 w-7 text-neutral-400" aria-hidden />
            <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
              {isError
                ? 'Unable to load partner details right now.'
                : 'This partner may have been removed.'}
            </p>
            <div className="mt-4">
              <Link to="/admin/sponsors" className={ADMIN_ROW_NEUTRAL}>
                Back to Sponsors &amp; ads
              </Link>
            </div>
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (isLoading || !sponsor) {
    return (
      <AdminLayout
        title="Edit partner"
        description="Update branding, funding tier, contact info, and centre carousel visibility."
        breadcrumbs={breadcrumbs}
      >
        <div className="border-t border-neutral-200 pt-6 dark:border-neutral-800">
          <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900">
            Loading partner details…
          </div>
        </div>
      </AdminLayout>
    );
  }

  const previewSlug = deriveSlugPreview(form.slug, form.name);
  const previewName = form.name.trim() || 'Partner organization';
  const effectiveLogoPreview = logoPreview ?? (form.removeLogo ? null : sponsor.logoUrl || null);
  const effectiveBannerPreview =
    bannerPreview ?? (form.removeBannerImage ? null : sponsor.bannerImageUrl || null);

  return (
    <AdminLayout
      title={`Edit ${sponsor.name}`}
      description="Update branding, funding tier, contact info, and centre carousel visibility."
      breadcrumbs={breadcrumbs}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border-t border-neutral-200 pt-6 dark:border-neutral-800"
      >
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <AdminField label="Partner name *">
                <Input
                  id="sp-name"
                  required
                  value={form.name}
                  onChange={(e) => setForm((f) => ({...f, name: e.target.value}))}
                  placeholder="e.g. Mama Njeri Kitchen"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField
                label="URL slug (optional)"
                hint={`Public profile: /partners/${previewSlug}`}
              >
                <Input
                  id="sp-slug"
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({...f, slug: e.target.value}))}
                  placeholder="mama-njeri-kitchen"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Category">
                <Select
                  id="sp-cat"
                  value={form.category}
                  onChange={(e) =>
                    setForm((f) => ({...f, category: e.target.value as SponsorCategory}))
                  }
                  className={`${ADMIN_FIELD} min-w-0`}
                >
                  {SPONSOR_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </AdminField>

              <AdminField label="Sponsorship tier">
                <Select
                  id="sp-tier"
                  value={form.tier}
                  onChange={(e) =>
                    setForm((f) => ({...f, tier: e.target.value as SponsorTier}))
                  }
                  className={`${ADMIN_FIELD} min-w-0`}
                >
                  {SPONSOR_TIERS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label} — {t.hint}
                    </option>
                  ))}
                </Select>
              </AdminField>

              <AdminField label="Short tagline" className="sm:col-span-2">
                <Input
                  id="sp-tagline"
                  value={form.tagline}
                  onChange={(e) => setForm((f) => ({...f, tagline: e.target.value}))}
                  placeholder="Fresh nyama choma & lunch specials near Huduma Centre"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="About this partner" className="sm:col-span-2">
                <Textarea
                  id="sp-desc"
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({...f, description: e.target.value}))}
                  placeholder="Share what this partner offers and how they support citizens."
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Website URL">
                <Input
                  id="sp-web"
                  value={form.websiteUrl}
                  onChange={(e) => setForm((f) => ({...f, websiteUrl: e.target.value}))}
                  placeholder="https://example.co.ke"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Phone">
                <Input
                  id="sp-phone"
                  value={form.contactPhone}
                  onChange={(e) => setForm((f) => ({...f, contactPhone: e.target.value}))}
                  placeholder="+254 700 000 000"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Email">
                <Input
                  id="sp-email"
                  type="email"
                  value={form.contactEmail}
                  onChange={(e) => setForm((f) => ({...f, contactEmail: e.target.value}))}
                  placeholder="hello@partner.co.ke"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Location / Branch">
                <Input
                  id="sp-loc"
                  value={form.location}
                  onChange={(e) => setForm((f) => ({...f, location: e.target.value}))}
                  placeholder="Kenyatta Ave, opposite Huduma Centre"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="County">
                <Input
                  id="sp-county"
                  value={form.county}
                  onChange={(e) => setForm((f) => ({...f, county: e.target.value}))}
                  placeholder="Nairobi"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Sort order" hint="Lower numbers appear earlier in lists (0–999).">
                <Input
                  id="sp-order"
                  type="number"
                  min={0}
                  max={999}
                  value={form.sortOrder}
                  onChange={(e) => setForm((f) => ({...f, sortOrder: e.target.value}))}
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <div className="min-w-0 sm:col-span-2">
                <span className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                  Accent color
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {ADMIN_ACCENT_SWATCHES.map((swatch) => (
                    <button
                      key={swatch}
                      type="button"
                      onClick={() => setForm((f) => ({...f, accentColor: swatch}))}
                      aria-label={`Select accent color ${swatch}`}
                      style={{backgroundColor: swatch}}
                      className={`h-8 w-8 rounded-md transition sm:h-7 sm:w-7 ${
                        form.accentColor.toLowerCase() === swatch.toLowerCase()
                          ? 'ring-2 ring-black ring-offset-2 dark:ring-white dark:ring-offset-neutral-950'
                          : 'opacity-80 hover:opacity-100'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom partner accent color"
                    value={form.accentColor}
                    onChange={(e) => setForm((f) => ({...f, accentColor: e.target.value}))}
                    className="h-8 w-10 cursor-pointer rounded-md border border-neutral-300 bg-white p-0.5 sm:h-7 sm:w-10 dark:border-neutral-700 dark:bg-neutral-900"
                  />
                </div>
              </div>

              <div className="min-w-0 space-y-2.5">
                <ImagePickerDropzone
                  className="min-w-0"
                  label="Partner logo"
                  file={logoFile}
                  previewUrl={effectiveLogoPreview}
                  previewAlt="Partner logo preview"
                  emptyTitle="Upload partner logo"
                  emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP, GIF)."
                  filledDescription="Click, paste, or drop a new logo to replace."
                  onSelectFile={(f) => {
                    setLogoFile(f);
                    setForm((prev) => ({...prev, removeLogo: false}));
                  }}
                  onRemove={() => {
                    setLogoFile(null);
                    if (sponsor.logoUrl) {
                      setForm((prev) => ({...prev, removeLogo: true}));
                    }
                  }}
                  onError={(msg) => setFormError(msg)}
                />
                {sponsor.logoUrl && !logoFile && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <input
                      type="checkbox"
                      checked={form.removeLogo}
                      onChange={(e) => setForm((f) => ({...f, removeLogo: e.target.checked}))}
                      className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
                    />
                    <span>Remove current logo</span>
                  </label>
                )}
              </div>

              <div className="min-w-0 space-y-2.5">
                <ImagePickerDropzone
                  className="min-w-0"
                  label="Banner image (partner page)"
                  file={bannerFile}
                  previewUrl={effectiveBannerPreview}
                  previewAlt="Partner banner preview"
                  emptyTitle="Upload banner image (optional)"
                  emptyDescription="Shown at the top of the public partner page."
                  filledDescription="Click, paste, or drop a new banner to replace."
                  onSelectFile={(f) => {
                    setBannerFile(f);
                    setForm((prev) => ({...prev, removeBannerImage: false}));
                  }}
                  onRemove={() => {
                    setBannerFile(null);
                    if (sponsor.bannerImageUrl) {
                      setForm((prev) => ({...prev, removeBannerImage: true}));
                    }
                  }}
                  onError={(msg) => setFormError(msg)}
                />
                {sponsor.bannerImageUrl && !bannerFile && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                    <input
                      type="checkbox"
                      checked={form.removeBannerImage}
                      onChange={(e) =>
                        setForm((f) => ({...f, removeBannerImage: e.target.checked}))
                      }
                      className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
                    />
                    <span>Remove current banner</span>
                  </label>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:flex-wrap sm:gap-x-6">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                <input
                  type="checkbox"
                  checked={form.showOnCentrePage}
                  onChange={(e) =>
                    setForm((f) => ({...f, showOnCentrePage: e.target.checked}))
                  }
                  className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
                />
                <span>Show logo in Huduma Centre carousel</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-800 dark:text-neutral-200">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((f) => ({...f, isActive: e.target.checked}))}
                  className="h-4 w-4 shrink-0 rounded border-neutral-300 accent-emerald-600"
                />
                <span>Active</span>
              </label>
            </div>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-5 lg:row-span-2 lg:sticky lg:top-16">
            <div>
              <div className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Public partner page preview
              </div>
              <article className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                <div className="h-1.5 w-full" style={{backgroundColor: form.accentColor}} />
                {effectiveBannerPreview && (
                  <MediaImage
                    src={effectiveBannerPreview}
                    alt=""
                    wrapperClassName="aspect-[16/7] w-full border-b border-neutral-200 dark:border-neutral-800"
                    className="h-full w-full object-cover"
                  />
                )}
                <div className="p-4 sm:p-5">
                  <div className="flex items-start gap-3.5">
                    {effectiveLogoPreview ? (
                      <img
                        src={effectiveLogoPreview}
                        alt=""
                        className="h-14 w-14 shrink-0 rounded-xl border border-neutral-200 bg-white object-contain p-1.5 dark:border-neutral-700"
                      />
                    ) : (
                      <div
                        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-base font-bold text-white"
                        style={{backgroundColor: form.accentColor || '#059669'}}
                      >
                        {previewName.slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex rounded-md px-2 py-0.5 text-[10px] font-semibold ${tierBadgeClass(form.tier)}`}
                        >
                          {tierLabel(form.tier)} partner
                        </span>
                        <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                          {form.category}
                        </span>
                      </div>
                      <h4 className="mt-1 break-words font-display text-lg font-bold text-black dark:text-white">
                        {previewName}
                      </h4>
                      {form.tagline.trim() && (
                        <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-300">
                          {form.tagline.trim()}
                        </p>
                      )}
                    </div>
                  </div>

                  {form.description.trim() && (
                    <p className="mt-3 whitespace-pre-wrap break-words text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
                      {form.description.trim()}
                    </p>
                  )}

                  {(form.location.trim() ||
                    form.county.trim() ||
                    form.websiteUrl.trim() ||
                    form.contactPhone.trim() ||
                    form.contactEmail.trim()) && (
                    <div className="mt-4 space-y-1.5 border-t border-neutral-100 pt-3 text-xs text-neutral-600 dark:border-neutral-800 dark:text-neutral-400">
                      {(form.location.trim() || form.county.trim()) && (
                        <div className="flex items-start gap-1.5">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span>
                            {[form.location.trim(), form.county.trim()].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                      )}
                      {form.websiteUrl.trim() && (
                        <div className="flex items-center gap-1.5 truncate">
                          <Globe className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{form.websiteUrl.trim()}</span>
                        </div>
                      )}
                      {form.contactPhone.trim() && (
                        <div className="flex items-center gap-1.5">
                          <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span>{form.contactPhone.trim()}</span>
                        </div>
                      )}
                      {form.contactEmail.trim() && (
                        <div className="flex items-center gap-1.5 truncate">
                          <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{form.contactEmail.trim()}</span>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3 text-[11px] text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                    <span className="font-mono">/partners/{previewSlug}</span>
                    <span>
                      {!form.isActive
                        ? 'Paused'
                        : form.showOnCentrePage
                          ? 'In centre carousel'
                          : 'Direct link only'}
                    </span>
                  </div>
                </div>
              </article>
            </div>
          </div>

          <div className="min-w-0 space-y-4 lg:col-span-7">
            {formError && (
              <div
                role="alert"
                className="rounded-lg bg-red-50/80 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:bg-red-950/40 dark:text-red-300"
              >
                {formError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end dark:border-neutral-800">
              <Link
                to="/admin/sponsors"
                className={`${ADMIN_ROW_NEUTRAL} w-full justify-center sm:w-auto`}
              >
                Cancel
              </Link>
              <Button
                type="submit"
                size="sm"
                disabled={submitting || !isOnline}
                className="w-full justify-center sm:w-auto"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{submitting ? 'Saving…' : 'Save partner'}</span>
              </Button>
            </div>
          </div>
        </div>
      </form>
      <AdminPartnerManagersCard
        sponsorId={sponsor.id}
        sponsorName={sponsor.name}
        isOnline={isOnline}
      />
    </AdminLayout>
  );
};
