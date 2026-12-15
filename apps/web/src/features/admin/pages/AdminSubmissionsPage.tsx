import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/common/loading-state';
import { useAdminSubmissions } from '@/hooks/use-admin';
import { formatElapsedMs, formatIstTimestamp } from '../format-ist';

export function AdminSubmissionsPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const [correctFilter, setCorrectFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useAdminSubmissions(eventId, {
    isCorrect: correctFilter || undefined,
    page,
    pageSize: 50,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#E2E8F0]">Submission History</h1>
        <p className="text-sm text-[#94A3B8]">
          Read-only audit of all accepted gameplay submissions.
        </p>
      </div>

      <Card className="border-[#253142] bg-[#111B2A]">
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">
            Submissions ({data?.total ?? 0})
          </CardTitle>
          <select
            value={correctFilter}
            onChange={(e) => {
              setCorrectFilter(e.target.value);
              setPage(1);
            }}
            className="rounded border border-[#253142] bg-[#080C14] px-2.5 py-1.5 font-mono text-xs text-[#E2E8F0]"
          >
            <option value="">All Results</option>
            <option value="true">Correct Only</option>
            <option value="false">Incorrect Only</option>
          </select>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState label="Loading submission history..." />
          ) : !data?.items.length ? (
            <p className="py-8 text-center text-sm text-[#94A3B8]">No submissions recorded.</p>
          ) : (
            <div className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#253142] font-mono uppercase text-[#94A3B8]">
                    <tr>
                      <th className="py-2 pr-3">Team</th>
                      <th className="py-2 pr-3">Clue</th>
                      <th className="py-2 pr-3">Submitted Answer</th>
                      <th className="py-2 pr-3">Result</th>
                      <th className="py-2 pr-3">Points</th>
                      <th className="py-2 pr-3">Elapsed</th>
                      <th className="py-2">Timestamp (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#253142]/60">
                    {data.items.map((s) => (
                      <tr key={s.id} className="hover:bg-[#0D1420]">
                        <td className="py-2 pr-3">
                          <div className="text-[#E2E8F0]">{s.teamName}</div>
                          <div className="font-mono text-[11px] text-[#94A3B8]">{s.teamCode}</div>
                        </td>
                        <td className="py-2 pr-3 font-mono">#{s.clueOrder}</td>
                        <td className="py-2 pr-3 font-mono text-[#E2E8F0]">{s.submittedAnswer}</td>
                        <td className="py-2 pr-3">
                          <Badge variant={s.isCorrect ? 'success' : 'danger'}>
                            {s.isCorrect ? 'CORRECT' : 'INCORRECT'}
                          </Badge>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[#22D3EE]">{s.awardedPoints}</td>
                        <td className="py-2 pr-3 font-mono text-[#94A3B8]">
                          {formatElapsedMs(s.elapsedMilliseconds)}
                        </td>
                        <td className="py-2 font-mono text-[11px] text-[#94A3B8]">
                          {formatIstTimestamp(s.submittedAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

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
