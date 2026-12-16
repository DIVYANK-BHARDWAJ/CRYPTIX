import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import type { EventStatus } from '@cryptix/shared';

interface ServerTimerProps {
  serverNow: string;
  remainingMilliseconds: number;
  eventStatus: EventStatus;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((v) => String(v).padStart(2, '0')).join(':');
}

export function ServerTimer({
  serverNow,
  remainingMilliseconds,
  eventStatus,
}: ServerTimerProps) {
  const [displayMs, setDisplayMs] = useState(remainingMilliseconds);

  useEffect(() => {
    const syncTime = Date.now();
    const serverTimeMs = Date.parse(serverNow);
    const baseRemaining = Number.isNaN(serverTimeMs)
      ? remainingMilliseconds
      : remainingMilliseconds;

    setDisplayMs(baseRemaining);

    if (eventStatus !== 'LIVE') {
      return;
    }

    const interval = window.setInterval(() => {
      const elapsedSinceSync = Date.now() - syncTime;
      setDisplayMs(Math.max(0, baseRemaining - elapsedSinceSync));
    }, 500);

    return () => window.clearInterval(interval);
  }, [serverNow, remainingMilliseconds, eventStatus]);

  return (
    <div className="flex items-center gap-2 rounded-md border border-[#40351F] bg-[#111111] px-3 py-1.5 font-mono text-xs tabular-nums text-[#F4F1E8]">
      <Clock className="h-3.5 w-3.5 text-[#E5B94E]" />
      <span className="text-[#A5A5A5]">{eventStatus}:</span>
      <span className="font-semibold text-[#E5B94E]">{formatDuration(displayMs)}</span>
    </div>
  );
}
