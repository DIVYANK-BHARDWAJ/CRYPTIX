import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import type { EventStatus } from '@cryptix/shared';
import { cn } from '@/lib/utils';

interface CompetitionTimerProps {
  serverNow: string;
  remainingMilliseconds: number;
  eventStatus: EventStatus;
  onResyncNeeded?: () => void;
  onZeroReached?: () => void;
}

export function formatCompetitionDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((v) => String(v).padStart(2, '0')).join(':');
}

export function CompetitionTimer({
  serverNow,
  remainingMilliseconds,
  eventStatus,
  onResyncNeeded,
  onZeroReached,
}: CompetitionTimerProps) {
  const [displayMs, setDisplayMs] = useState(remainingMilliseconds);
  const zeroNotifiedRef = useRef(false);

  useEffect(() => {
    const syncMonotonic = performance.now();
    const baseRemaining = Math.max(0, remainingMilliseconds);
    setDisplayMs(baseRemaining);
    zeroNotifiedRef.current = baseRemaining === 0;

    if (eventStatus !== 'LIVE') {
      return;
    }

    const interval = window.setInterval(() => {
      const elapsed = performance.now() - syncMonotonic;
      const next = Math.max(0, baseRemaining - elapsed);
      setDisplayMs(next);
      if (next === 0 && !zeroNotifiedRef.current) {
        zeroNotifiedRef.current = true;
        onZeroReached?.();
      }
    }, 500);

    return () => window.clearInterval(interval);
  }, [serverNow, remainingMilliseconds, eventStatus, onZeroReached]);

  useEffect(() => {
    const handleFocus = () => onResyncNeeded?.();
    const handleOnline = () => onResyncNeeded?.();
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [onResyncNeeded]);

  const isCriticalTime = eventStatus === 'LIVE' && displayMs > 0 && displayMs <= 3 * 60 * 1000;
  const isApproachingTime =
    eventStatus === 'LIVE' && displayMs > 3 * 60 * 1000 && displayMs <= 10 * 60 * 1000;
  const isPaused = eventStatus === 'PAUSED';

  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-md border px-3 py-1.5 font-mono text-xs tabular-nums transition-colors',
        isPaused || isApproachingTime
          ? 'border-[#F0A93B]/45 bg-[#F0A93B]/10 text-[#F0A93B]'
          : isCriticalTime
            ? 'border-[#E05252]/55 bg-[#E05252]/12 text-[#E05252]'
            : 'border-[#40351F] bg-[#111111] text-[#E5B94E]',
      )}
      aria-label="Competition countdown timer"
    >
      <Clock className="h-3.5 w-3.5 shrink-0" />
      <span className="uppercase">{eventStatus}</span>
      <span className="font-bold tracking-wider">
        {formatCompetitionDuration(displayMs)}
      </span>
    </div>
  );
}
