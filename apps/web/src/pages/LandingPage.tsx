import { Link } from 'react-router-dom';
import { ArrowRight, Clock, FileSearch, Lock, ShieldCheck, Terminal } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CompetitionTimer } from '@/components/common/competition-timer';
import { CryptixLogo } from '@/components/common/cryptix-logo';
import { useTeamMe } from '@/hooks/use-auth';
import { useEventStatus } from '@/hooks/use-gameplay';

export function LandingPage() {
  const { data: team } = useTeamMe();
  const { data: eventStatus } = useEventStatus();

  const rules = [
    'Ten sequential corporate forensic investigations. Unlock each classified dossier only by verifying the preceding findings.',
    'One authoritative competition clock synchronized to the server. Authorized pauses never penalize active elapsed time.',
    'Zero negative marking. Official standings rank by total verified score, then active elapsed time at your final solve.',
    'All evidence downloads, answer verifications, and progression states are strictly server-authoritative.',
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 py-2 sm:py-4">
      <section className="obsidian-classified-card relative overflow-hidden rounded-lg p-7 sm:p-10">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#E5B94E]/60 to-transparent" />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <CryptixLogo variant="wordmark" size="sm" showTagline />
          {eventStatus?.timing && eventStatus.eventId && (
            <CompetitionTimer
              serverNow={eventStatus.timing.serverNow}
              remainingMilliseconds={eventStatus.timing.remainingMilliseconds}
              eventStatus={eventStatus.timing.status}
            />
          )}
        </div>

        <div className="mt-7 flex items-center gap-2">
          <Badge variant="default">CLASSIFIED BRIEFING // NEXORA TECHNOLOGIES</Badge>
        </div>

        <h1 className="mt-4 max-w-3xl font-display text-3xl font-bold tracking-tight text-[#F4F1E8] sm:text-5xl sm:leading-[1.08]">
          The truth is hidden in the evidence.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#A5A5A5] sm:text-lg">
          Investigate ten interconnected corporate crises across financial ledgers, legal contracts,
          engineering logs, and executive records before the deadline expires.
        </p>

        {eventStatus?.eventName && (
          <div className="mt-6 inline-flex flex-wrap items-center gap-3 rounded-md border border-[#40351F] bg-[#080808] px-4 py-2 font-mono text-xs text-[#F4F1E8]">
            <span className="text-[#E5B94E]">OPERATION:</span>
            <span className="font-semibold">{eventStatus.eventName}</span>
            <span className="text-[#858585]">·</span>
            <span className="text-[#A5A5A5]">{eventStatus.expectedClueCount ?? 10} Dossiers</span>
            <span className="text-[#858585]">·</span>
            <span className="text-[#A5A5A5]">
              {Math.round((eventStatus.timing.durationSeconds ?? 3600) / 60)} Min
            </span>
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
          {!team && (
            <Link to="/play/register">
              <Button variant="outline" size="lg">
                Register / Join Team
              </Button>
            </Link>
          )}
          <Link to="/admin/login">
            <Button variant="ghost" size="sm">
              <ShieldCheck className="h-4 w-4 text-[#E5B94E]" />
              Organizer Access
            </Button>
          </Link>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-base">
              <span className="flex h-8 w-8 items-center justify-center rounded border border-[#40351F] bg-[#1B1B1B] text-[#E5B94E]">
                <FileSearch className="h-4 w-4" />
              </span>
              Forensic Dossiers
            </CardTitle>
            <CardDescription>
              Analyze multi-format digital evidence including financial workbooks, transcripts, JSON logs, and sealed PDFs.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-base">
              <span className="flex h-8 w-8 items-center justify-center rounded border border-[#40351F] bg-[#1B1B1B] text-[#E5B94E]">
                <Lock className="h-4 w-4" />
              </span>
              Sequential Clearance
            </CardTitle>
            <CardDescription>
              Each confidential case unlocks strictly in sequence upon deterministic server-side verification.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card className="border-[#30343B] bg-[#111111]">
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5 text-base">
              <span className="flex h-8 w-8 items-center justify-center rounded border border-[#40351F] bg-[#1B1B1B] text-[#E5B94E]">
                <Clock className="h-4 w-4" />
              </span>
              Authoritative Timing
            </CardTitle>
            <CardDescription>
              Centralized competition clock with millisecond-accurate solve recording and immutable audit trails.
            </CardDescription>
          </CardHeader>
        </Card>
      </section>

      <Card className="border-[#30343B] bg-[#080808]">
        <CardHeader className="pb-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#8C692D]">
            DIRECTIVE 01 // ENGAGEMENT RULES
          </div>
          <CardTitle className="text-base">Competition Protocol &amp; Rules</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2.5 text-sm text-[#A5A5A5]">
            {rules.map((rule, idx) => (
              <li key={idx} className="flex items-start gap-3">
                <span className="mt-0.5 font-mono text-xs font-semibold text-[#E5B94E]">
                  0{idx + 1}.
                </span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
