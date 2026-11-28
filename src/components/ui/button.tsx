import {cva, type VariantProps} from 'class-variance-authority';
import React from 'react';
import {cn} from '../../lib/utils.ts';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600/30 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-red-600 text-white hover:bg-red-700',
        primary: 'bg-red-600 text-white hover:bg-red-700',
        secondary: 'bg-black text-white hover:bg-neutral-800',
        outline:
          'border border-neutral-300 bg-white text-black hover:border-black hover:bg-neutral-50',
        subtle:
          'border border-neutral-200 bg-white text-neutral-800 hover:border-red-600 hover:text-red-600',
        ghost: 'bg-transparent text-neutral-600 hover:bg-neutral-100 hover:text-black',
        destructive:
          'border border-red-200 bg-red-50 text-red-700 hover:bg-red-600 hover:text-white',
      },
      size: {
        xs: 'h-7 px-2.5 text-[11px]',
        sm: 'h-8 px-3 text-xs',
        md: 'h-9 px-4 text-xs',
        lg: 'h-11 px-6 text-sm',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-8 w-8 p-0',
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
