import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium tracking-wider uppercase',
  {
    variants: {
      variant: {
        default: 'border-[#40351F] bg-[#E5B94E]/12 text-[#F5D78E]',
        blue: 'border-[#6D9EEB]/35 bg-[#6D9EEB]/10 text-[#6D9EEB]',
        success: 'border-[#39C98A]/35 bg-[#39C98A]/10 text-[#39C98A]',
        warning: 'border-[#F0A93B]/35 bg-[#F0A93B]/10 text-[#F0A93B]',
        danger: 'border-[#E05252]/40 bg-[#E05252]/12 text-[#E05252]',
        muted: 'border-[#30343B] bg-[#1B1B1B] text-[#A5A5A5]',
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
