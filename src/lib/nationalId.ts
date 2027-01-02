export type NationalIdKind = 'national_id' | 'maisha_namba';

export type NationalIdVerificationStatus =
  | 'unverified'
  | 'pending_review'
  | 'verified'
  | 'rejected';

export interface KenyanNationalIdValidation {
  valid: boolean;
  normalized: string;
  kind: NationalIdKind | null;
  label: string;
  error?: string;
}

export const KENYAN_NATIONAL_ID_ERROR =
  'Enter a valid Kenyan National ID (7–8 digits) or Maisha Namba (9 digits), without letters or placeholder sequences.';

const TRIVIAL_SEQUENCES = new Set([
  '0123456',
  '01234567',
  '012345678',
  '1234567',
  '12345678',
  '123456789',
  '987654321',
  '98765432',
  '9876543',
  '87654321',
  '8765432',
  '7654321',
]);

/**
 * Validates and normalizes Kenyan National ID (7–8 digits) and Maisha Namba (9 digits) values.
 * Rejects letters, invalid lengths, repeated identical digits (e.g. 00000000), and obvious test sequences.
 */
export function validateKenyanNationalId(raw: string): KenyanNationalIdValidation {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      kind: null,
      label: '',
      error: KENYAN_NATIONAL_ID_ERROR,
    };
  }

  // Allow users to type spaces, hyphens, or commas cleanly while normalizing to plain digits
  const compact = trimmed.replace(/[\s,-]/g, '');
  if (!/^\d{7,9}$/.test(compact)) {
    return {
      valid: false,
      normalized: '',
      kind: null,
      label: '',
      error: KENYAN_NATIONAL_ID_ERROR,
    };
  }

  // Reject repeated digits (e.g., 00000000, 11111111, 999999999)
  if (/^(\d)\1+$/.test(compact)) {
    return {
      valid: false,
      normalized: '',
      kind: null,
      label: '',
      error: 'Please enter your genuine Kenyan National ID or Maisha Namba (repeated digits are not accepted).',
    };
  }

  // Reject trivial sequential placeholders (12345678, 123456789, etc.)
  if (TRIVIAL_SEQUENCES.has(compact)) {
    return {
      valid: false,
      normalized: '',
      kind: null,
      label: '',
      error: 'Please enter your genuine Kenyan National ID or Maisha Namba (sequential placeholder digits are not accepted).',
    };
  }

  const kind: NationalIdKind = compact.length === 9 ? 'maisha_namba' : 'national_id';
  const label = kind === 'maisha_namba' ? 'Maisha Namba' : 'Kenyan National ID';

  return {
    valid: true,
    normalized: compact,
    kind,
    label,
  };
}

export function formatKenyanNationalIdKind(kind?: string | null): string {
  if (kind === 'maisha_namba') return 'Maisha Namba';
  if (kind === 'national_id') return 'National ID';
  return 'National ID / Maisha Namba';
}
