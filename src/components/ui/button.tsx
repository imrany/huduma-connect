import {cva, type VariantProps} from 'class-variance-authority';
import React from 'react';
import {cn} from '../../lib/utils.ts';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/35 dark:focus-visible:ring-red-500/45 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-red-600 text-white hover:bg-red-700',
        primary: 'bg-red-600 text-white hover:bg-red-700',
        secondary:
          'border border-black bg-black text-white hover:bg-white hover:text-black focus-visible:bg-white focus-visible:text-black dark:border-neutral-700 dark:bg-neutral-900 dark:text-white dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black',
        outline:
          'border border-neutral-300 bg-white text-black hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black',
        subtle:
          'border border-neutral-200 bg-white text-neutral-800 hover:border-black hover:bg-black hover:text-white focus-visible:border-black focus-visible:bg-black focus-visible:text-white dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-200 dark:hover:border-white dark:hover:bg-white dark:hover:text-black dark:focus-visible:border-white dark:focus-visible:bg-white dark:focus-visible:text-black',
        ghost: 'bg-transparent text-neutral-600 hover:bg-neutral-100 hover:text-black dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white',
        destructive:
          'border border-red-200 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white dark:border-red-900 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-600 dark:hover:text-white',
      },
      size: {
        xs: 'h-7 px-2.5 text-[11px] [@media(pointer:coarse)]:min-h-[36px]',
        sm: 'h-8 px-3 text-xs [@media(pointer:coarse)]:min-h-[40px]',
        md: 'h-9 px-3.5 text-xs [@media(pointer:coarse)]:min-h-[40px]',
        lg: 'h-9 px-4 text-xs [@media(pointer:coarse)]:min-h-[40px]',
        icon: 'h-9 w-9 p-0 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10',
        'icon-sm': 'h-8 w-8 p-0 [@media(pointer:coarse)]:h-10 [@media(pointer:coarse)]:w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'md',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({className, variant, size, type = 'button', ...props}, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(buttonVariants({variant, size}), className)}
        {...props}
      />
    );
  },
);

Button.displayName = 'Button';
