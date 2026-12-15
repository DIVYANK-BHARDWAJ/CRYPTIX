import { useState } from 'react';
import {
  Download,
  FileArchive,
  FileAudio,
  FileCode,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import type { ClueResourceMetaDto } from '@cryptix/shared';
import { Button } from '@/components/ui/button';
import { downloadCurrentResource } from '@/hooks/use-gameplay';

function pickResourceIcon(mimeType: string) {
  if (mimeType.startsWith('image/')) return ImageIcon;
  if (mimeType.startsWith('audio/')) return FileAudio;
  if (mimeType.includes('csv') || mimeType.includes('spreadsheet') || mimeType.includes('excel')) {
    return FileSpreadsheet;
  }
  if (mimeType.includes('json')) return FileCode;
  if (mimeType.includes('zip') || mimeType.includes('archive')) return FileArchive;
  return FileText;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function EvidenceResourceCard({ resource }: { resource: ClueResourceMetaDto }) {
  const Icon = pickResourceIcon(resource.mimeType);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');

  const handleDownload = async () => {
    setStatus('loading');
    try {
      const res = await downloadCurrentResource(resource.id);
      const a = document.createElement('a');
      a.href = res.downloadUrl;
      a.download = res.fileName;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-[#253142] bg-[#080C14] p-3">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-[#253142] bg-[#111B2A] text-[#22D3EE]">
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <div className="truncate text-sm font-medium text-[#E2E8F0]">
            {resource.originalFileName ?? resource.displayName}
          </div>
          <div className="font-mono text-[11px] text-[#94A3B8]">
            {resource.mimeType.includes('spreadsheet') ? 'XLSX' : resource.mimeType.split('/')[1]?.toUpperCase() ?? resource.mimeType}{' '}
            · {formatBytes(resource.fileSizeBytes)}
          </div>
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        variant={status === 'error' ? 'outline' : 'secondary'}
        disabled={status === 'loading'}
        onClick={handleDownload}
        className="shrink-0 font-mono text-xs"
      >
        {status === 'loading' ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Fetching
          </>
        ) : status === 'error' ? (
          <>
            <RotateCcw className="h-3.5 w-3.5 text-[#EF4444]" />
            Retry
          </>
        ) : (
          <>
            <Download className="h-3.5 w-3.5" />
            Download
          </>
        )}
      </Button>
    </div>
  );
}
