import {Link} from '@tanstack/react-router';
import React from 'react';

export const TermsCheckbox: React.FC<{
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({checked, onChange}) => (
  <label className="flex items-start gap-2.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
    <input
      type="checkbox"
      required
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className="mt-0.5 h-4 w-4 shrink-0 rounded border-neutral-300 accent-red-600 dark:border-neutral-700"
    />
    <span>
      I agree to the{' '}
      <Link to="/terms" className="font-semibold text-red-600 hover:underline dark:text-red-400">
        Terms &amp; Conditions
      </Link>{' '}
      and{' '}
      <Link to="/privacy" className="font-semibold text-red-600 hover:underline dark:text-red-400">
        Privacy Policy
      </Link>
      .
    </span>
  </label>
);
