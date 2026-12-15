import { Loader2 } from 'lucide-react';

interface LoadingStateProps {
  label?: string;
}

export function LoadingState({ label = 'Initializing terminal...' }: LoadingStateProps) {
  return (
    <div className="flex items-center justify-center gap-3 py-12 text-sm text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
      <span className="font-mono">{label}</span>
    </div>
  );
}
