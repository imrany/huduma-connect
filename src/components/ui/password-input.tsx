import {Eye, EyeOff} from 'lucide-react';
import React, {useState} from 'react';
import type {usePasswordVisibility} from '../../lib/usePersistedInput.ts';
import {Input} from './input.tsx';

export type PasswordVisibilityState = ReturnType<typeof usePasswordVisibility>;

const DEFAULT_AUTH_INPUT_CLASS =
  'w-full rounded-lg border border-neutral-300 bg-white px-3.5 py-2.5 text-sm text-neutral-900 placeholder-neutral-400 focus:border-red-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600/20 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:placeholder-neutral-500';

export const PasswordInput: React.FC<
  React.InputHTMLAttributes<HTMLInputElement> & {id?: string}
> = ({className, ...props}) => {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        {...props}
        type={visible ? 'text' : 'password'}
        className={className ? `pr-10 ${className}` : 'pr-10'}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-neutral-500 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-red-600 dark:text-neutral-400 dark:hover:text-white"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
};

export const AuthPasswordInput: React.FC<{
  id: string;
  vis: PasswordVisibilityState;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
  mono?: boolean;
  minLength?: number;
  maxLength?: number;
  noun?: string;
  inputClassName?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
}> = ({
  id,
  vis,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true,
  mono,
  minLength,
  maxLength,
  noun = 'password',
  inputClassName = DEFAULT_AUTH_INPUT_CLASS,
  onKeyDown,
}) => (
  <div className="relative">
    <input
      id={id}
      type={vis.type}
      required={required}
      value={value}
      minLength={minLength}
      maxLength={maxLength}
      autoComplete={autoComplete}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      className={`${inputClassName} pr-11 ${mono ? 'font-mono tracking-widest' : ''}`}
    />
    <button
      type="button"
      onClick={vis.toggle}
      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-200"
      aria-label={vis.visible ? `Hide ${noun}` : `Show ${noun}`}
    >
      {vis.visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
    </button>
  </div>
);
