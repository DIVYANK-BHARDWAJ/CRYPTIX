import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { useAdminAuditLogs } from '@/hooks/use-admin';
import { formatIstTimestamp } from '../format-ist';

export function AdminAuditPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useAdminAuditLogs(eventId, {
    search: search || undefined,
    page,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#E2E8F0]">Audit Logs</h1>
        <p className="text-sm text-[#94A3B8]">
          Immutable record of administrative and system actions.
        </p>
      </div>

      <Card className="border-[#253142] bg-[#111B2A]">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <CardTitle className="text-base">Audit Trail ({data?.total ?? 0})</CardTitle>
          <input
            type="text"
            placeholder="Filter action or reason..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="rounded border border-[#253142] bg-[#080C14] px-3 py-1.5 text-xs text-[#E2E8F0]"
          />
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState label="Loading audit trail..." />
          ) : !data?.items.length ? (
            <p className="py-8 text-center text-sm text-[#94A3B8]">No audit records found.</p>
          ) : (
            <div className="space-y-3">
              {data.items.map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded border border-[#253142] bg-[#080C14] px-4 py-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={log.actorType === 'SYSTEM' ? 'warning' : 'default'}>
                        {log.actorType === 'SYSTEM' ? 'SYSTEM' : log.adminUsername ?? 'ADMIN'}
                      </Badge>
                      <span className="font-mono font-semibold text-[#E2E8F0]">{log.action}</span>
                      <span className="font-mono text-[#94A3B8]">
                        {log.targetType}
                        {log.targetId ? `:${log.targetId.slice(0, 8)}` : ''}
                      </span>
                    </div>
                    {log.reason && <p className="text-[#94A3B8]">Reason: {log.reason}</p>}
                  </div>
                  <span className="font-mono text-[11px] text-[#94A3B8]">
                    {formatIstTimestamp(log.occurredAt)}
                  </span>
                </div>
              ))}

              <div className="flex items-center justify-between pt-2 text-xs text-[#94A3B8]">
                <span>Page {data.page}</span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={page * data.pageSize >= data.total}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
