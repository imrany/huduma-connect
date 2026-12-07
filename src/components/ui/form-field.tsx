import React, {useId} from 'react';

export const FormField: React.FC<{
  label: string;
  labelAside?: React.ReactNode;
  hint?: string;
  error?: string | null;
  className?: string;
  layout?: 'row' | 'stack';
  children: (props: {
    id: string;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
  }) => React.ReactNode;
}> = ({label, labelAside, hint, error, className, layout = 'row', children}) => {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={layout === 'stack' ? (className ? `space-y-1.5 ${className}` : 'space-y-1.5') : className}>
      {layout === 'stack' && !labelAside ? (
        <label htmlFor={id} className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
          {label}
        </label>
      ) : (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label htmlFor={id} className="block text-sm font-medium text-neutral-800 dark:text-neutral-200">
            {label}
          </label>
          {labelAside}
        </div>
      )}
      {children({id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined})}
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-1.5 text-xs text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
};

export const AuthField: React.FC<{
  label: string;
  labelAside?: React.ReactNode;
  hint?: string;
  className?: string;
  children: (id: string) => React.ReactNode;
}> = ({label, labelAside, hint, className, children}) => {
  const id = useId();
  return (
    <div className={className}>
      {labelAside ? (
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <label htmlFor={id} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
            {label}
          </label>
          {labelAside}
        </div>
      ) : (
        <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-neutral-700 dark:text-neutral-300">
          {label}
        </label>
      )}
      {children(id)}
      {hint && <p className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">{hint}</p>}
    </div>
  );
};
