import {Check, X} from 'lucide-react';
import React from 'react';
import {evaluatePasswordStrength} from '../lib/password.ts';

interface PasswordStrengthHintsProps {
  password: string;
  confirmPassword?: string;
}

export const PasswordStrengthHints: React.FC<PasswordStrengthHintsProps> = ({
  password,
  confirmPassword,
}) => {
  const {checks} = evaluatePasswordStrength(password);
  const rules = [
    {ok: checks.minLength, label: '8+ chars'},
    {ok: checks.upper, label: 'Uppercase'},
    {ok: checks.lower, label: 'Lowercase'},
    {ok: checks.number, label: 'Number'},
    {ok: checks.special, label: 'Symbol'},
  ];

  const hasConfirm = typeof confirmPassword === 'string' && confirmPassword.length > 0;
  const matches = hasConfirm && password === confirmPassword;

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
        {rules.map((rule) => (
          <span
            key={rule.label}
            className={`inline-flex items-center gap-1 ${
              rule.ok ? 'font-medium text-emerald-700' : 'text-neutral-500'
            }`}
          >
            {rule.ok ? (
              <Check className="h-3 w-3 text-emerald-600" />
            ) : (
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-neutral-300" />
            )}
            <span>{rule.label}</span>
          </span>
        ))}
      </div>
      {hasConfirm && (
        <div
          className={`inline-flex items-center gap-1 text-[11px] font-medium ${
            matches ? 'text-emerald-700' : 'text-red-600'
          }`}
        >
          {matches ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
          <span>{matches ? 'Passwords match' : 'Passwords do not match'}</span>
        </div>
      )}
    </div>
  );
};
