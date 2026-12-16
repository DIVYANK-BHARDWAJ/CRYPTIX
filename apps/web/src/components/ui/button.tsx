import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5B94E]/60 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080808] disabled:pointer-events-none disabled:opacity-45',
  {
    variants: {
      variant: {
        default:
          'bg-[#E5B94E] text-[#080808] font-semibold hover:bg-[#F5D78E] active:bg-[#C99A32] shadow-sm shadow-[#E5B94E]/15',
        secondary:
          'bg-[#111111] text-[#F4F1E8] border border-[#40351F] hover:border-[#E5B94E]/70 hover:bg-[#1B1B1B]',
        outline:
          'border border-[#30343B] bg-transparent text-[#F4F1E8] hover:border-[#E5B94E]/50 hover:bg-[#1B1B1B] hover:text-[#F5D78E]',
        ghost:
          'text-[#A5A5A5] hover:bg-[#1B1B1B] hover:text-[#F4F1E8]',
        destructive:
          'border border-[#E05252]/50 bg-[#E05252]/15 text-[#E05252] hover:bg-[#E05252] hover:text-[#080808]',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 px-3 text-xs',
        lg: 'h-11 px-6 text-sm font-semibold',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  ),
);
Button.displayName = 'Button';
