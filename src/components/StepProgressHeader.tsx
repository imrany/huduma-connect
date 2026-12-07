import React from 'react';

/** Title on the left, step dots on the far right. Completed dots go back a step when clickable. */
export const StepProgressHeader: React.FC<{
  title: React.ReactNode;
  description: React.ReactNode;
  step: number;
  total: number;
  onGo?: (step: number) => void;
  progressLabel?: string;
  headingAs?: 'h1' | 'h3';
  headingClassName?: string;
  descriptionClassName?: string;
  navClassName?: string;
  dotFocusRingClassName?: string;
}> = ({
  title,
  description,
  step,
  total,
  onGo,
  progressLabel = 'Progress',
  headingAs = 'h1',
  headingClassName = 'font-display text-2xl font-bold text-black dark:text-white',
  descriptionClassName = 'mt-1 text-sm text-neutral-600 dark:text-neutral-400',
  navClassName = 'flex shrink-0 items-center gap-1.5 pt-2.5',
  dotFocusRingClassName = '',
}) => {
  const Heading = headingAs;
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <Heading className={headingClassName} style={{textWrap: 'balance'}}>
          {title}
        </Heading>
        <nav aria-label={progressLabel} className={navClassName}>
          {Array.from({length: total}, (_, i) => i + 1).map((s) => (
            <button
              key={s}
              type="button"
              disabled={!onGo || s >= step}
              onClick={() => onGo?.(s)}
              aria-label={`Step ${s} of ${total}${onGo && s < step ? ', go back' : ''}`}
              aria-current={s === step ? 'step' : undefined}
              className={`h-2 rounded-full transition-all ${dotFocusRingClassName} ${
                s === step
                  ? 'w-8 bg-red-600'
                  : s < step
                    ? `w-4 bg-red-200 dark:bg-red-900 ${onGo ? 'cursor-pointer hover:bg-red-300 dark:hover:bg-red-800' : 'cursor-default'}`
                    : 'w-4 cursor-default bg-neutral-200 dark:bg-neutral-800'
              }`}
            />
          ))}
        </nav>
      </div>
      <p className={descriptionClassName}>{description}</p>
    </div>
  );
};

export const NumberedTitle: React.FC<{n: string; children: React.ReactNode}> = ({n, children}) => (
  <>
    <span className="text-red-600 dark:text-red-400">{n}.</span> {children}
  </>
);
