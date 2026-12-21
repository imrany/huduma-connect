import {useQueryClient} from '@tanstack/react-query';
import {Link, useNavigate} from '@tanstack/react-router';
import {Globe, Handshake, Mail, MapPin, Phone} from 'lucide-react';
import React, {useEffect, useRef, useState} from 'react';
import {AdminLayout} from '../components/AdminLayout.tsx';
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

const SPONSOR_CATEGORIES: SponsorCategory[] = [
  'Restaurant & Food',
  'Banking & Finance',
  'Telecom',
  'Health & Pharmacy',
  'Transport & Mobility',
  'Education',
  'Retail',
  'Civic Partner',
  'Other',
];

const SPONSOR_TIERS: Array<{value: SponsorTier; label: string; hint: string}> = [
  {value: 'platinum', label: 'Platinum', hint: 'Highest priority (+30)'},
  {value: 'gold', label: 'Gold', hint: 'Strong boost (+20)'},
  {value: 'silver', label: 'Silver', hint: 'Standard boost (+10)'},
  {value: 'community', label: 'Community', hint: 'Baseline partner'},
];

function tierBadgeClass(tier: SponsorTier): string {
  switch (tier) {
    case 'platinum':
      return 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900';
    case 'gold':
      return 'bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300';
    case 'silver':
      return 'bg-neutral-200 text-neutral-800 dark:bg-neutral-800 dark:text-neutral-200';
    default:
      return 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300';
  }
}

function deriveSlugPreview(rawSlug: string, name: string): string {
  const source = (rawSlug.trim() || name.trim()).toLowerCase();
  const cleaned = source
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return cleaned || 'partner-slug';
}

export const AdminSponsorCreatePage: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const {ready, isOnline} = useAdminGuard('canManageSettings');

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState({
    name: '',
    slug: '',
    tagline: '',
    description: '',
    category: 'Restaurant & Food' as SponsorCategory,
    tier: 'gold' as SponsorTier,
    websiteUrl: '',
    contactPhone: '',
    contactEmail: '',
    location: '',
    county: '',
    accentColor: '#059669',
    sortOrder: '0',
    showOnCentrePage: true,
    isActive: true,
  });
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!ready) return;
    window.setTimeout(() => {
      nameInputRef.current?.focus({preventScroll: true});
    }, 60);
  }, [ready]);

  if (!ready) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

      await api.createAdminSponsor(payload);
      await Promise.all([
        queryClient.invalidateQueries({queryKey: ['admin-sponsors']}),
        queryClient.invalidateQueries({queryKey: ['public-partners']}),
        queryClient.invalidateQueries({queryKey: ['chatroom-ad']}),
        queryClient.invalidateQueries({queryKey: ['event-sponsor-options']}),
      ]);

      toast.success(`${form.name.trim()} is now configured.`, {title: 'Partner added'});
      void navigate({to: '/admin/sponsors'});
    } catch (err) {
      setFormError(adminErrorText(err, 'Unable to save partner right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  const previewSlug = deriveSlugPreview(form.slug, form.name);
  const previewName = form.name.trim() || 'Partner organization';
  const tierLabel = form.tier.charAt(0).toUpperCase() + form.tier.slice(1);

  return (
    <AdminLayout
      title="Add Huduma partner"
      description="Configure branding, funding tier, contact info, and centre carousel visibility for a sponsoring partner."
      breadcrumbs={[
        {label: 'Operations'},
        {label: 'Sponsors & ads', to: '/admin/sponsors'},
        {label: 'Add partner'},
      ]}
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
                  ref={nameInputRef}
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
                  value={form.slug}
                  onChange={(e) => setForm((f) => ({...f, slug: e.target.value}))}
                  placeholder="mama-njeri-kitchen"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Category">
                <Select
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
                  value={form.tagline}
                  onChange={(e) => setForm((f) => ({...f, tagline: e.target.value}))}
                  placeholder="Fresh nyama choma & lunch specials near Huduma Centre"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="About this partner" className="sm:col-span-2">
                <Textarea
                  rows={4}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({...f, description: e.target.value}))}
                  placeholder="Share what this partner offers and how they support citizens."
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Website URL">
                <Input
                  value={form.websiteUrl}
                  onChange={(e) => setForm((f) => ({...f, websiteUrl: e.target.value}))}
                  placeholder="https://example.co.ke"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Phone">
                <Input
                  value={form.contactPhone}
                  onChange={(e) => setForm((f) => ({...f, contactPhone: e.target.value}))}
                  placeholder="+254 700 000 000"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Email">
                <Input
                  type="email"
                  value={form.contactEmail}
                  onChange={(e) => setForm((f) => ({...f, contactEmail: e.target.value}))}
                  placeholder="hello@partner.co.ke"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Location / Branch">
                <Input
                  value={form.location}
                  onChange={(e) => setForm((f) => ({...f, location: e.target.value}))}
                  placeholder="Kenyatta Ave, opposite Huduma Centre"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="County">
                <Input
                  value={form.county}
                  onChange={(e) => setForm((f) => ({...f, county: e.target.value}))}
                  placeholder="Nairobi"
                  className={`${ADMIN_FIELD} min-w-0`}
                />
              </AdminField>

              <AdminField label="Sort order" hint="Lower numbers appear earlier in lists (0–999).">
                <Input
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
                    className="h-8 w-11 cursor-pointer rounded border border-neutral-300 bg-white p-0.5 sm:h-7 sm:w-10 dark:border-neutral-700 dark:bg-neutral-900"
                  />
                </div>
              </div>

              <ImagePickerDropzone
                className="min-w-0"
                label="Partner logo"
                file={logoFile}
                previewUrl={logoPreview}
                previewAlt="Partner logo preview"
                emptyTitle="Upload partner logo"
                emptyDescription="Drag & drop, paste, or browse (PNG, JPG, WEBP, GIF)."
                filledDescription="Click, paste, or drop a new logo to replace."
                onSelectFile={(f) => setLogoFile(f)}
                onRemove={() => setLogoFile(null)}
                onError={(msg) => setFormError(msg)}
              />

              <ImagePickerDropzone
                className="min-w-0"
                label="Banner image (partner page)"
                file={bannerFile}
                previewUrl={bannerPreview}
                previewAlt="Partner banner preview"
                emptyTitle="Upload banner image (optional)"
                emptyDescription="Shown at the top of the public partner page."
                filledDescription="Click, paste, or drop a new banner to replace."
                onSelectFile={(f) => setBannerFile(f)}
                onRemove={() => setBannerFile(null)}
                onError={(msg) => setFormError(msg)}
              />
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
                <span>Active immediately</span>
              </label>
            </div>
          </div>

          {/* Live public preview */}
          <div className="min-w-0 space-y-4 lg:col-span-5 lg:row-span-2 lg:sticky lg:top-6">
            <div>
              <div className="mb-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                Public partner page preview
              </div>
              <article className="overflow-hidden rounded-xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
                <div className="h-1.5 w-full" style={{backgroundColor: form.accentColor}} />
                {bannerPreview && (
                  <MediaImage
                    src={bannerPreview}
                    alt=""
                    wrapperClassName="aspect-[16/7] w-full border-b border-neutral-200 dark:border-neutral-800"
                    className="h-full w-full object-cover"
                  />
                )}
                <div className="p-4 sm:p-5">
                  <div className="flex items-start gap-3.5">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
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
                          {tierLabel} partner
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
                <Handshake className="h-3.5 w-3.5" />
                <span>{submitting ? 'Creating…' : 'Create partner'}</span>
              </Button>
            </div>
          </div>
        </div>
      </form>
    </AdminLayout>
  );
};
