import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded border px-2 py-0.5 font-mono text-xs font-medium tracking-wide uppercase',
  {
    variants: {
      variant: {
        default: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300',
        blue: 'border-blue-500/30 bg-blue-500/10 text-blue-300',
        success: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
        warning: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
        danger: 'border-red-500/30 bg-red-500/10 text-red-300',
        muted: 'border-[#232a38] bg-[#171c26] text-slate-400',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
