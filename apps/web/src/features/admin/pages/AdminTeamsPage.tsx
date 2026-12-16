import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, Plus, Search, Upload } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingState } from '@/components/common/loading-state';
import {
  useAdminEvent,
  useAdminTeams,
  useCreateTeam,
  useImportTeams,
  useValidateTeamImport,
} from '@/hooks/use-admin';
import { ApiClientError } from '@/lib/api-client';
import { formatIstTimestamp } from '../format-ist';
import { AdminRegistrationPanel } from '../components/AdminRegistrationPanel';

function safeCsvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function AdminTeamsPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { data: event } = useAdminEvent(eventId);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useAdminTeams(eventId, {
    search: search || undefined,
    status: statusFilter || undefined,
    page,
    pageSize: 50,
  });

  const createTeamMutation = useCreateTeam(eventId ?? '');
  const validateImportMutation = useValidateTeamImport();
  const importTeamsMutation = useImportTeams(eventId ?? '');

  // Single registration state
  const [showRegister, setShowRegister] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [teamCode, setTeamCode] = useState('');
  const [captainName, setCaptainName] = useState('');
  const [participantCount, setParticipantCount] = useState<number>(3);
  const [singleCred, setSingleCred] = useState<{ teamCode: string; credential: string } | null>(
    null,
  );

  // Bulk import state
  const [showImport, setShowImport] = useState(false);
  const [csvContent, setCsvContent] = useState('');
  const [importedCreds, setImportedCreds] = useState<
    Array<{ teamId: string; teamName: string; teamCode: string; credential: string }>
  >([]);

  // Clear one-time credentials from memory when leaving the screen
  useEffect(() => {
    return () => {
      setImportedCreds([]);
      setSingleCred(null);
    };
  }, []);

  const isLocked = event !== undefined && event.status !== 'DRAFT' && event.status !== 'READY';

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await createTeamMutation.mutateAsync({
      teamName,
      teamCode,
      captainName: captainName || undefined,
      participantCount,
    });
    setSingleCred({ teamCode: res.team.teamCode, credential: res.oneTimeCredential });
    setTeamName('');
    setTeamCode('');
    setCaptainName('');
  };

  const downloadTemplate = () => {
    const sample = 'teamName,teamCode,participantCount,captainName\r\nTeam Orion,ORION-001,3,Alice\r\nTeam Nexus,NEXUS-002,4,Bob\r\n';
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'cryptix-teams-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setCsvContent(text);
    if (eventId) {
      await validateImportMutation.mutateAsync({ eventId, csvContent: text });
    }
  };

  const handleConfirmImport = async () => {
    if (!csvContent) return;
    const res = await importTeamsMutation.mutateAsync(csvContent);
    setImportedCreds(res.credentials);
    setCsvContent('');
    validateImportMutation.reset();
  };

  const downloadCredentialsCsv = () => {
    if (importedCreds.length === 0) return;
    const lines = [
      ['teamName', 'teamCode', 'credential'].join(','),
      ...importedCreds.map((c) =>
        [c.teamName, c.teamCode, c.credential].map(safeCsvCell).join(','),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}\r\n`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cryptix-credentials-${eventId?.slice(0, 8)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#F4F1E8]">Teams</h1>
          <p className="text-sm text-[#A5A5A5]">
            Register participants, import rosters, and monitor live progress.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            disabled={isLocked}
            onClick={() => {
              setShowImport((v) => !v);
              setShowRegister(false);
            }}
          >
            <Upload className="h-4 w-4" />
            Bulk CSV Import
          </Button>
          <Button
            disabled={isLocked}
            onClick={() => {
              setShowRegister((v) => !v);
              setShowImport(false);
            }}
          >
            <Plus className="h-4 w-4" />
            Register Team
          </Button>
        </div>
      </div>

      {singleCred && (
        <div className="rounded-lg border border-[#39C98A]/40 bg-[#39C98A]/10 p-4 text-xs text-[#F4F1E8]">
          <p className="font-semibold text-[#39C98A]">
            Team registered! Copy this one-time credential now (it cannot be retrieved later):
          </p>
          <p className="mt-1 font-mono text-sm">
            {singleCred.teamCode}: <span className="text-[#E5B94E]">{singleCred.credential}</span>
          </p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => setSingleCred(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {showRegister && (
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="text-base">Register Team</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleRegister} className="grid gap-4 sm:grid-cols-4">
              <input
                type="text"
                required
                placeholder="Team Name"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                className="rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-sm text-[#F4F1E8]"
              />
              <input
                type="text"
                required
                placeholder="TEAM-001"
                value={teamCode}
                onChange={(e) => setTeamCode(e.target.value)}
                className="rounded border border-[#30343B] bg-[#080808] px-3 py-2 font-mono text-sm text-[#F4F1E8]"
              />
              <input
                type="text"
                placeholder="Captain (optional)"
                value={captainName}
                onChange={(e) => setCaptainName(e.target.value)}
                className="rounded border border-[#30343B] bg-[#080808] px-3 py-2 text-sm text-[#F4F1E8]"
              />
              <div className="flex gap-2">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={participantCount}
                  onChange={(e) => setParticipantCount(Number(e.target.value))}
                  className="w-20 rounded border border-[#30343B] bg-[#080808] px-2 py-2 font-mono text-sm text-[#F4F1E8]"
                />
                <Button type="submit" disabled={createTeamMutation.isPending}>
                  Create
                </Button>
              </div>
            </form>
            {createTeamMutation.isError && (
              <p className="mt-2 text-xs text-[#E05252]">
                {createTeamMutation.error instanceof ApiClientError
                  ? createTeamMutation.error.message
                  : 'Failed to register team'}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {showImport && (
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="text-base">Bulk Team CSV Import</CardTitle>
            <CardDescription>
              All-or-nothing validation. One-time credentials are shown only once after import.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" size="sm" onClick={downloadTemplate}>
                <Download className="h-3.5 w-3.5" />
                1. Download Template
              </Button>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleCsvFile(e.target.files?.[0])}
                className="text-xs text-[#A5A5A5] file:mr-3 file:rounded file:border-0 file:bg-[#E5B94E] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-slate-950"
              />
            </div>

            {validateImportMutation.data && (
              <div className="rounded border border-[#30343B] bg-[#080808] p-4 text-xs space-y-2">
                <div className="flex gap-4 font-mono">
                  <span>Total: {validateImportMutation.data.totalRows}</span>
                  <span className="text-[#39C98A]">
                    Valid: {validateImportMutation.data.validRows.length}
                  </span>
                  <span className="text-[#E05252]">
                    Errors: {validateImportMutation.data.errors.length}
                  </span>
                </div>
                {validateImportMutation.data.errors.length > 0 && (
                  <ul className="space-y-1 text-[#E05252]">
                    {validateImportMutation.data.errors.slice(0, 10).map((err, i) => (
                      <li key={i}>
                        Row {err.rowNumber} {err.teamCode ? `(${err.teamCode})` : ''}: {err.message}
                      </li>
                    ))}
                  </ul>
                )}
                {validateImportMutation.data.valid && (
                  <Button
                    onClick={() => void handleConfirmImport()}
                    disabled={importTeamsMutation.isPending}
                  >
                    Confirm Import ({validateImportMutation.data.validRows.length} Teams)
                  </Button>
                )}
              </div>
            )}

            {importedCreds.length > 0 && (
              <div className="rounded border border-[#39C98A]/40 bg-[#39C98A]/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#39C98A]">
                    Imported {importedCreds.length} teams. Download credentials now — they will be cleared when you leave this page.
                  </p>
                  <Button size="sm" onClick={downloadCredentialsCsv}>
                    <Download className="h-3.5 w-3.5" />
                    Download Credentials CSV
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card className="border-[#30343B] bg-[#111111]">
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#A5A5A5]" />
              <input
                type="text"
                placeholder="Search team name or code..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-[#30343B] bg-[#080808] pl-8 pr-3 py-1.5 text-xs text-[#F4F1E8]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="rounded border border-[#30343B] bg-[#080808] px-2.5 py-1.5 font-mono text-xs text-[#F4F1E8]"
            >
              <option value="">All Statuses</option>
              <option value="REGISTERED">REGISTERED</option>
              <option value="ACTIVE">ACTIVE</option>
              <option value="COMPLETED">COMPLETED</option>
              <option value="EXPIRED">EXPIRED</option>
              <option value="DISQUALIFIED">DISQUALIFIED</option>
            </select>
          </div>
          <span className="font-mono text-xs text-[#A5A5A5]">
            {data ? `${data.total} total teams` : ''}
          </span>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <LoadingState label="Loading teams..." />
          ) : !data?.items.length ? (
            <p className="py-8 text-center text-sm text-[#A5A5A5]">No teams match the filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#30343B] font-mono uppercase text-[#A5A5A5]">
                  <tr>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Clue</th>
                    <th className="py-2 pr-3">Solved</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Attempts</th>
                    <th className="py-2 pr-3">Last Active</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#30343B]/60">
                  {data.items.map((t) => (
                    <tr key={t.id} className="hover:bg-[#111111]">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-[#F4F1E8]">{t.teamName}</div>
                        <div className="font-mono text-[11px] text-[#A5A5A5]">{t.teamCode}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            t.status === 'DISQUALIFIED'
                              ? 'danger'
                              : t.status === 'COMPLETED'
                                ? 'success'
                                : t.status === 'ACTIVE'
                                  ? 'blue'
                                  : 'muted'
                          }
                        >
                          {t.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{t.currentClueOrder}</td>
                      <td className="py-2.5 pr-3 font-mono">{t.solvedCount}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#E5B94E]">{t.score}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#A5A5A5]">
                        {t.correctAttempts}/{t.totalAttempts}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-[#A5A5A5]">
                        {formatIstTimestamp(t.lastActiveAt)}
                      </td>
                      <td className="py-2.5 text-right">
                        <Link to={`/admin/events/${eventId}/teams/${t.id}`}>
                          <Button size="sm" variant="outline">
                            Inspect
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {eventId && <AdminRegistrationPanel eventId={eventId} />}
    </div>
  );
}
