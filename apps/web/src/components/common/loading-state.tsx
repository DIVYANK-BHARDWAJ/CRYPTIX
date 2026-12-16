import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = 'Initializing intelligence terminal...' }: LoadingStateProps) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-sm text-[#A5A5A5]">
      <Loader2 className="h-4 w-4 animate-spin text-[#E5B94E]" />
      <span className="font-mono text-xs uppercase tracking-wider">{label}</span>
    </div>
  );
}
