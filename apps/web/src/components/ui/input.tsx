import * as React from 'react';
import { cn } from '@/lib/utils';

export type InputProps = React.InputHTMLAttributes<HTMLInputElement>;

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'w-full rounded-md border border-[#30343B] bg-[#080808] px-3.5 py-2.5 text-sm text-[#F4F1E8] placeholder:text-[#858585] transition-colors focus:border-[#E5B94E] focus:outline-none focus:ring-1 focus:ring-[#E5B94E]/40 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = 'Input';
