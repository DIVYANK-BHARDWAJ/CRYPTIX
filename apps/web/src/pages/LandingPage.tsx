import { Link } from 'react-router-dom';
import { ArrowRight, Clock, FileSearch, Lock, ShieldCheck, Terminal } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CompetitionTimer } from '@/components/common/competition-timer';
import { useTeamMe } from '@/hooks/use-auth';
import { useEventStatus } from '@/hooks/use-gameplay';

export function LandingPage() {
  const { data: team } = useTeamMe();
  const { data: eventStatus } = useEventStatus();

  const rules = [
    'Ten sequential digital investigation challenges. Unlock each dossier by verifying the previous answer.',
    'One shared global competition clock. Paused intervals do not count against active elapsed time.',
    'Zero negative marking. Rankings prioritize total score, then active elapsed time at your final solve.',
    'All submissions, timing, and progression are strictly server-authoritative.',
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-10 py-4">
      <section className="relative overflow-hidden rounded-xl border border-[#253142] bg-[#0D1420] p-8 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Badge variant="default">CRYPTIX // INVESTIGATE. DECODE. CONQUER.</Badge>
          {eventStatus?.timing && eventStatus.eventId && (
            <CompetitionTimer
              serverNow={eventStatus.timing.serverNow}
              remainingMilliseconds={eventStatus.timing.remainingMilliseconds}
              eventStatus={eventStatus.timing.status}
            />
          )}
        </div>

        <h1 className="mt-5 max-w-3xl text-3xl font-bold tracking-tight text-[#E2E8F0] sm:text-5xl">
          Every piece of evidence tells a story.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#94A3B8] sm:text-lg">
          Your mission is to uncover the truth. Ten challenges. One investigation. Limited time.
        </p>

        {eventStatus?.eventName && (
          <div className="mt-5 inline-flex flex-wrap items-center gap-3 rounded-md border border-[#253142] bg-[#080C14] px-3.5 py-2 font-mono text-xs text-[#E2E8F0]">
            <span className="text-[#22D3EE]">ACTIVE OPERATION:</span>
            <span>{eventStatus.eventName}</span>
            <span className="text-[#94A3B8]">·</span>
            <span>{eventStatus.expectedClueCount ?? 10} Challenges</span>
            <span className="text-[#94A3B8]">·</span>
            <span>{Math.round((eventStatus.timing.durationSeconds ?? 3600) / 60)} Min</span>
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <Link to={team ? '/play/investigation' : '/play/login'}>
            <Button size="lg">
              <Terminal className="h-4 w-4" />
              {team ? 'Resume Investigation' : 'Enter Investigation'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
          <Link to="/admin/login">
            <Button variant="ghost" size="sm" className="text-[#94A3B8] hover:text-[#E2E8F0]">
              <ShieldCheck className="h-4 w-4" />
              Organizer Access
            </Button>
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card className="border-[#253142] bg-[#111B2A]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSearch className="h-4 w-4 text-[#22D3EE]" />
              Forensic Dossiers
            </CardTitle>
            <CardDescription>
              Examine multi-format digital artifacts including logs, datasets, documents, and media.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="border-[#253142] bg-[#111B2A]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-[#3B82F6]" />
              Sequential Unlock
            </CardTitle>
            <CardDescription>
              Challenges unlock strictly in sequence upon cryptographic answer verification.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="border-[#253142] bg-[#111B2A]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock className="h-4 w-4 text-[#22C55E]" />
              Authoritative Timing
            </CardTitle>
            <CardDescription>
              Server-synchronized global clock with millisecond-accurate solve recording.
            </CardDescription>
          </CardHeader>
        </Card>
      </section>

      <Card className="border-[#253142] bg-[#0D1420]">
        <CardHeader>
          <CardTitle className="text-base">Competition Protocol &amp; Rules</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm text-[#94A3B8]">
            {rules.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs text-[#22D3EE]">0{idx + 1}.</span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
