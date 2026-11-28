export interface KenyanPhoneValidation {
  valid: boolean;
  normalized: string;
  error?: string;
}

export const KENYAN_PHONE_ERROR =
  'Enter a valid Kenyan phone number (e.g. +254712345678, 0712345678, 0112345678, or +254206900020).';

/**
 * Validates and normalizes Kenyan mobile and landline phone numbers to E.164 (+254...) format.
 * Supported mobile prefixes: 07XXXXXXXX, 01XXXXXXXX, +2547XXXXXXXX, +2541XXXXXXXX, 2547XXXXXXXX, 2541XXXXXXXX
 * Supported Kenyan regional/institutional landlines: 020XXXXXXX, 04XXXXXXXX, 05XXXXXXXX, 06XXXXXXXX (with 0 or +254)
 */
export function validateKenyanPhone(raw: string): KenyanPhoneValidation {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      normalized: '',
      error: KENYAN_PHONE_ERROR,
    };
  }

  const compact = trimmed.replace(/[\s\-().]/g, '');

  const mobileMatch = /^(?:\+?254|0)(7\d{8}|1\d{8})$/.exec(compact);
  if (mobileMatch) {
    return {
      valid: true,
      normalized: `+254${mobileMatch[1]}`,
    };
  }

  const landlineMatch = /^(?:\+?254|0)(20\d{7}|[456]\d{7,8})$/.exec(compact);
  if (landlineMatch) {
    return {
      valid: true,
      normalized: `+254${landlineMatch[1]}`,
    };
  }

  return {
    valid: false,
    normalized: '',
    error: KENYAN_PHONE_ERROR,
  };
}
