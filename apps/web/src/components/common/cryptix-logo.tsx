import { cn } from '@/lib/utils';

export interface CryptixLogoProps {
  variant?: 'wordmark' | 'icon' | 'admin';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

export function CryptixLogo({
  variant = 'wordmark',
  size = 'md',
  showTagline = false,
  className,
}: CryptixLogoProps) {
  const iconSize = size === 'sm' ? 'h-7 w-7' : size === 'lg' ? 'h-11 w-11' : 'h-8 w-8';
  const wordSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-2xl' : 'text-base';

  const mark = (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={cn(iconSize, 'shrink-0')}
    >
      <path
        d="M16 3H32L45 16V32L32 45H16L3 32V16L16 3Z"
        fill="#080808"
        stroke="#40351F"
        strokeWidth="1.75"
      />
      <path
        d="M31.5 15.8C29.4 13.7 26.5 12.4 23.2 12.4C16.8 12.4 11.6 17.6 11.6 24C11.6 30.4 16.8 35.6 23.2 35.6C26.5 35.6 29.4 34.3 31.5 32.2"
        stroke="#E5B94E"
        strokeWidth="3.4"
        strokeLinecap="square"
      />
      <circle cx="24" cy="21.5" r="3" fill="#F5D78E" />
      <path d="M22.5 24.5H25.5L26.6 31H21.4L22.5 24.5Z" fill="#E5B94E" />
      <path d="M35 24H41" stroke="#8C692D" strokeWidth="1.5" />
    </svg>
  );

  if (variant === 'icon') {
    return <span className={cn('inline-flex items-center', className)}>{mark}</span>;
  }

  return (
    <span className={cn('inline-flex items-center gap-3', className)}>
      {mark}
      <span className="flex flex-col leading-none">
        <span className="flex items-center gap-2">
          <span
            className={cn(
              'font-display font-bold tracking-[0.22em] text-[#F4F1E8]',
              wordSize,
            )}
          >
            CRYPTIX
          </span>
          {variant === 'admin' && (
            <span className="rounded border border-[#40351F] bg-[#1B1B1B] px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#E5B94E]">
              COMMAND
            </span>
          )}
        </span>
        {showTagline && (
          <span className="mt-1 font-mono text-[10px] uppercase tracking-[0.24em] text-[#8C692D]">
            INVESTIGATE. DECODE. CONQUER.
          </span>
        )}
      </span>
    </span>
  );
}
