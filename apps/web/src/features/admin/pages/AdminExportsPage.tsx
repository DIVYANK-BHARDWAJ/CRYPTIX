import { useParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL?.replace(/\/$/, '') || '/api/v1';

export function AdminExportsPage() {
  const { eventId } = useParams<{ eventId: string }>();

  const exportTypes = [
    {
      type: 'team-registration',
      title: 'Team Registration List',
      description: 'Registered team names, codes, captain, and participant counts (no credentials).',
    },
    {
      type: 'team-progress',
      title: 'Preliminary Team Progress',
      description: 'Current clue order, solve counts, scores, and completion timestamps (not official qualification ranking).',
    },
    {
      type: 'submissions',
      title: 'Submission History',
      description: 'Complete read-only log of submitted answers, correctness, and elapsed times.',
    },
    {
      type: 'summary',
      title: 'Operational Event Summary',
      description: 'High-level competition configuration and aggregate counts.',
    },
  ];

  const handleDownload = (type: string) => {
    window.open(
      `${API_BASE_URL}/admin/events/${eventId}/export?type=${type}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#F4F1E8]">Operational Exports</h1>
        <p className="text-sm text-[#A5A5A5]">
          Formula-injection-safe CSV exports. All exports are recorded in the audit log.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {exportTypes.map((item) => (
          <Card key={item.type} className="border-[#30343B] bg-[#111111]">
            <CardHeader>
              <CardTitle className="text-base">{item.title}</CardTitle>
              <CardDescription>{item.description}</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="secondary" onClick={() => handleDownload(item.type)}>
                <Download className="h-4 w-4" />
                Download CSV
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
