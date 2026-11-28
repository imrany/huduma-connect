import {cva, type VariantProps} from 'class-variance-authority';
import React from 'react';
import {cn} from '../../lib/utils.ts';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap',
  {
    variants: {
      variant: {
        neutral: 'border-neutral-200 bg-neutral-50 text-neutral-700',
        red: 'border-red-200 bg-red-50 text-red-700',
        emerald: 'border-emerald-200 bg-emerald-50 text-emerald-700',
        black: 'border-black bg-black text-white',
      },
    },
    defaultVariants: {
      variant: 'neutral',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export const Badge: React.FC<BadgeProps> = ({className, variant, ...props}) => (
  <span className={cn(badgeVariants({variant}), className)} {...props} />
);
