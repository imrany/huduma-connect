import React from 'react';

export interface AgencyBrandMeta {
  rgb: string;
  hex: string;
  darkHex: string;
  secondaryHex: string;
}

export const AGENCY_BRANDING: Record<string, AgencyBrandMeta> = {
  nrb: {
    rgb: '15, 118, 110',
    hex: '#0f766e',
    darkHex: '#2dd4bf',
    secondaryHex: '#b91c1c',
  },
  crs: {
    rgb: '159, 18, 57',
    hex: '#9f1239',
    darkHex: '#fb7185',
    secondaryHex: '#d97706',
  },
  immigration: {
    rgb: '3, 105, 161',
    hex: '#0369a1',
    darkHex: '#38bdf8',
    secondaryHex: '#ca8a04',
  },
  kra: {
    rgb: '220, 38, 38',
    hex: '#dc2626',
    darkHex: '#f87171',
    secondaryHex: '#171717',
  },
  ntsa: {
    rgb: '234, 88, 12',
    hex: '#ea580c',
    darkHex: '#fb923c',
    secondaryHex: '#1e293b',
  },
  sha: {
    rgb: '2, 132, 199',
    hex: '#0284c7',
    darkHex: '#38bdf8',
    secondaryHex: '#16a34a',
  },
  nssf: {
    rgb: '22, 163, 74',
    hex: '#16a34a',
    darkHex: '#4ade80',
    secondaryHex: '#eab308',
  },
  dci: {
    rgb: '29, 78, 216',
    hex: '#1e3a8a',
    darkHex: '#60a5fa',
    secondaryHex: '#ca8a04',
  },
  helb: {
    rgb: '79, 70, 229',
    hex: '#4f46e5',
    darkHex: '#818cf8',
    secondaryHex: '#eab308',
  },
  brs: {
    rgb: '124, 58, 237',
    hex: '#7c3aed',
    darkHex: '#a78bfa',
    secondaryHex: '#d97706',
  },
  ufaa: {
    rgb: '217, 119, 6',
    hex: '#d97706',
    darkHex: '#fbbf24',
    secondaryHex: '#334155',
  },
  nea: {
    rgb: '37, 99, 235',
    hex: '#2563eb',
    darkHex: '#60a5fa',
    secondaryHex: '#0ea5e9',
  },
  lands: {
    rgb: '4, 120, 87',
    hex: '#047857',
    darkHex: '#34d399',
    secondaryHex: '#b45309',
  },
  'customer-care': {
    rgb: '185, 28, 28',
    hex: '#b91c1c',
    darkHex: '#f87171',
    secondaryHex: '#15803d',
  },
};

const DEFAULT_BRAND: AgencyBrandMeta = {
  rgb: '82, 82, 82',
  hex: '#525252',
  darkHex: '#a3a3a3',
  secondaryHex: '#404040',
};

export function getAgencyBrand(agencyId: string): AgencyBrandMeta {
  return AGENCY_BRANDING[agencyId] ?? DEFAULT_BRAND;
}

export function getAgencyCardGradient(agencyId: string): string {
  const {rgb} = getAgencyBrand(agencyId);
  return `linear-gradient(90deg, rgba(${rgb}, 0.18) 0%, rgba(${rgb}, 0.08) 45%, rgba(${rgb}, 0.02) 78%, rgba(${rgb}, 0) 100%)`;
}

interface AgencyLogoProps {
  agencyId: string;
  className?: string;
}

/**
 * Multi-tone Kenyan government agency vector crests & emblems.
 * Built as pure scalable SVGs so every agency has an unmistakable logo
 * with zero broken external image requests or network failures.
 */
export const AgencyLogo: React.FC<AgencyLogoProps> = ({agencyId, className = 'h-7 w-7'}) => {
  switch (agencyId) {
    case 'nrb':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#0f766e" fillOpacity="0.14" stroke="#0f766e" strokeWidth="3" />
          <rect x="17" y="24" width="46" height="32" rx="5" fill="#0f766e" />
          <rect x="17" y="29" width="46" height="5" fill="#b91c1c" />
          <circle cx="29" cy="43" r="4.5" fill="#ffffff" />
          <path d="M22.5 52c1.2-3 3.7-4.5 6.5-4.5s5.3 1.5 6.5 4.5" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M40 41h16M40 46.5h13M40 52h9" stroke="#ccfbf1" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'crs':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#9f1239" fillOpacity="0.12" stroke="#9f1239" strokeWidth="3" />
          <path d="M23 17h23l11 11v34a4 4 0 0 1-4 4H23a4 4 0 0 1-4-4V21a4 4 0 0 1 4-4Z" fill="#9f1239" />
          <path d="M46 17v11h11" fill="#fb7185" />
          <path d="M27 34h21M27 41h16" stroke="#ffe4e6" strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="45" cy="52" r="7" fill="#d97706" stroke="#fff7ed" strokeWidth="2" />
          <path d="M41.5 58l-2 9 5.5-2.5 5.5 2.5-2-9" fill="#d97706" />
        </svg>
      );

    case 'immigration':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#0369a1" fillOpacity="0.14" stroke="#0369a1" strokeWidth="3" />
          <rect x="20" y="14" width="40" height="52" rx="5" fill="#0369a1" stroke="#ca8a04" strokeWidth="2.2" />
          <circle cx="40" cy="36" r="12" stroke="#fde047" strokeWidth="2.4" />
          <ellipse cx="40" cy="36" rx="5.5" ry="12" stroke="#fde047" strokeWidth="2" />
          <path d="M28 36h24M30 55h20" stroke="#fde047" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="35" y="59" width="10" height="4" rx="1" fill="#fde047" />
        </svg>
      );

    case 'kra':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#dc2626" fillOpacity="0.12" stroke="#dc2626" strokeWidth="3" />
          <path d="M40 13L66 58H14L40 13Z" fill="#dc2626" />
          <path d="M40 27L54 51H26L40 27Z" fill="#171717" />
          <path d="M40 37L47 49H33L40 37Z" fill="#ffffff" />
          <rect x="18" y="61" width="44" height="5" rx="2.5" fill="#171717" />
        </svg>
      );

    case 'ntsa':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="34" fill="#ea580c" />
          <circle cx="40" cy="40" r="24" fill="#ffffff" />
          <circle cx="40" cy="40" r="19" fill="#1e293b" />
          <circle cx="40" cy="40" r="6.5" fill="#ea580c" />
          <path d="M21 36h13M46 36h13M40 46.5V59" stroke="#ffffff" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M28 55l7-10M52 55l-7-10" stroke="#fdba74" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      );

    case 'sha':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#0284c7" fillOpacity="0.14" stroke="#0284c7" strokeWidth="3" />
          <path d="M40 64S15 49.5 15 30.5A14 14 0 0 1 40 21.5a14 14 0 0 1 25 9C65 49.5 40 64 40 64Z" fill="#0284c7" />
          <path d="M18 39c3 9 11 17 22 25c0 0-8-14-2-23c-7 2-14 0-20-2Z" fill="#16a34a" />
          <path d="M40 29v18M31 38h18" stroke="#ffffff" strokeWidth="5.2" strokeLinecap="round" />
        </svg>
      );

    case 'nssf':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#16a34a" fillOpacity="0.15" stroke="#16a34a" strokeWidth="3.2" />
          <path d="M14 38C14 23 25.6 13 40 13s26 10 26 25H14Z" fill="#16a34a" />
          <path d="M19 38C21 27 29.5 19.5 40 19.5S59 27 61 38" stroke="#eab308" strokeWidth="3" fill="none" />
          <path d="M40 38v21a6 6 0 0 0 12 0" stroke="#15803d" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="25" cy="47" r="4" fill="#16a34a" />
          <path d="M19 61c0-3.5 2.7-6 6-6s6 2.5 6 6" fill="#16a34a" />
          <circle cx="56" cy="47" r="3.5" fill="#eab308" />
          <path d="M51 60c0-3 2.2-5 5-5s5 2 5 5" fill="#eab308" />
        </svg>
      );

    case 'dci':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <path d="M40 9L66 19v19c0 16-11 27.8-26 32C25 65.8 14 54 14 38V19l26-10Z" fill="#1e3a8a" stroke="#ca8a04" strokeWidth="3" strokeLinejoin="round" />
          <path d="M27 38c0-7.2 5.8-13 13-13s13 5.8 13 13" stroke="#fde047" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M32 39c0-4.4 3.6-8 8-8s8 3.6 8 8c0 6-2.5 11.5-8 16" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M27.5 44c0 5 2.2 9.5 5 12" stroke="#fde047" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="40" cy="39" r="2.6" fill="#fde047" />
        </svg>
      );

    case 'helb':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#4f46e5" fillOpacity="0.14" stroke="#4f46e5" strokeWidth="3" />
          <path d="M40 16L68 29L40 42L12 29L40 16Z" fill="#4f46e5" />
          <path d="M22 36.5V51c0 5.5 8 10 18 10s18-4.5 18-10V36.5L40 45 22 36.5Z" fill="#312e81" />
          <path d="M64 31v18" stroke="#eab308" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="64" cy="51" r="3.5" fill="#eab308" />
        </svg>
      );

    case 'brs':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#7c3aed" fillOpacity="0.14" stroke="#7c3aed" strokeWidth="3" />
          <path d="M40 14v48M25 62h30M18 25h44" stroke="#6d28d9" strokeWidth="4" strokeLinecap="round" />
          <path d="M21 25l-8 16h16l-8-16ZM59 25l-8 16h16l-8-16Z" stroke="#7c3aed" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M13 41a8 8 0 0 0 16 0H13ZM51 41a8 8 0 0 0 16 0H51Z" fill="#d97706" />
          <circle cx="40" cy="25" r="4.5" fill="#d97706" />
        </svg>
      );

    case 'ufaa':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#d97706" fillOpacity="0.15" stroke="#d97706" strokeWidth="3" />
          <rect x="16" y="18" width="48" height="44" rx="8" fill="#334155" stroke="#d97706" strokeWidth="2.6" />
          <circle cx="40" cy="40" r="13" fill="#f59e0b" />
          <circle cx="40" cy="40" r="5" fill="#334155" />
          <path d="M40 27v-4M40 57v-4M27 40h-4M57 40h-4" stroke="#fde68a" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'nea':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#2563eb" fillOpacity="0.14" stroke="#2563eb" strokeWidth="3" />
          <path d="M29 25v-5a4 4 0 0 1 4-4h14a4 4 0 0 1 4 4v5" stroke="#1d4ed8" strokeWidth="3.6" />
          <rect x="15" y="25" width="50" height="36" rx="6" fill="#2563eb" />
          <path d="M15 41h50" stroke="#93c5fd" strokeWidth="2.8" />
          <rect x="34" y="37" width="12" height="8" rx="2" fill="#ffffff" />
          <path d="M26 53h28" stroke="#bae6fd" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      );

    case 'lands':
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#047857" fillOpacity="0.14" stroke="#047857" strokeWidth="3" />
          <path d="M40 15L66 29L40 43L14 29L40 15Z" fill="#047857" />
          <path d="M14 41l26 14 26-14" stroke="#10b981" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M14 52l26 14 26-14" stroke="#b45309" strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="40" cy="29" r="5" fill="#fef3c7" stroke="#b45309" strokeWidth="2" />
        </svg>
      );

    case 'customer-care':
    default:
      return (
        <svg viewBox="0 0 80 80" fill="none" className={className} aria-hidden="true">
          <circle cx="40" cy="40" r="35" fill="#b91c1c" fillOpacity="0.14" stroke="#b91c1c" strokeWidth="3" />
          {/* Kenya tricolor ribbon arc */}
          <path d="M18 52c6 6 14 10 22 10s16-4 22-10" stroke="#15803d" strokeWidth="4" strokeLinecap="round" />
          <path d="M22 57c5 4 11 6 18 6s13-2 18-6" stroke="#171717" strokeWidth="3" strokeLinecap="round" />
          <path d="M20 40v-4a20 20 0 0 1 40 0v4" stroke="#b91c1c" strokeWidth="4.2" strokeLinecap="round" />
          <rect x="14" y="36" width="10" height="16" rx="5" fill="#b91c1c" />
          <rect x="56" y="36" width="10" height="16" rx="5" fill="#b91c1c" />
        </svg>
      );
  }
};
