export interface PasswordStrengthResult {
  valid: boolean;
  error: string | null;
  score: number;
  checks: {
    minLength: boolean;
    upper: boolean;
    lower: boolean;
    number: boolean;
    special: boolean;
  };
}

export const STRONG_PASSWORD_HINT =
  'At least 8 characters with uppercase, lowercase, number, and special character.';

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const value = typeof password === 'string' ? password : '';
  const checks = {
    minLength: value.length >= 8,
    upper: /[A-Z]/.test(value),
    lower: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    special: /[^A-Za-z0-9]/.test(value),
  };

  const score = Object.values(checks).filter(Boolean).length;
  const valid = score === 5;

  let error: string | null = null;
  if (!checks.minLength) {
    error = 'Password must be at least 8 characters long.';
  } else if (!checks.upper) {
    error = 'Password must include at least one uppercase letter (A-Z).';
  } else if (!checks.lower) {
    error = 'Password must include at least one lowercase letter (a-z).';
  } else if (!checks.number) {
    error = 'Password must include at least one number (0-9).';
  } else if (!checks.special) {
    error = 'Password must include at least one special character (e.g. !@#$%).';
  }

  return {valid, error, score, checks};
}
