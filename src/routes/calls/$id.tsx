import * as React from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  MessageSquare,
  User,
  Volume2,
  XCircle,
} from 'lucide-react'
import { AppShell } from '~/components/AppShell'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, SectionLabel } from '~/components/ui'
import { formatBudget, formatDateTime, formatDuration } from '~/lib/utils'
import { getAgentConfigFn, getCallDetailFn } from '~/server/functions'

export const Route = createFileRoute('/calls/$id')({
  loader: async ({ params, context }) => {
    const [detail, config] = await Promise.all([
      getCallDetailFn({ data: { id: params.id } }),
      getAgentConfigFn(),
    ])
    return { ...detail, config, user: context.user! }
  },
  component: CallDetailPage,
})

function CallDetailPage() {
  const { call, signedAudioUrl, customer, config, user } = Route.useLoaderData()

  return (
    <AppShell user={user} businessName={config.business_name}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Link
              to="/calls"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#06B6D4] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Calls
            </Link>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="font-heading text-2xl font-bold tracking-tight">
                {call.customer_name}
              </h1>
              <Badge variant="outline" className="uppercase">
                {call.direction}
              </Badge>
              <Badge variant="teal" className="uppercase">
                {call.mode}
              </Badge>
              <Badge
                variant={
                  call.qualification.status === 'qualified'
                    ? 'success'
                    : call.qualification.status === 'borderline'
                      ? 'warning'
                      : 'danger'
                }
              >
                {call.qualification.status.replace(/_/g, ' ')} · {call.qualification.score}%
              </Badge>
            </div>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {call.phone} · Started {formatDateTime(call.started_at)} · Duration{' '}
              {formatDuration(call.duration_seconds)}
              {call.outcome && ` · Outcome: ${call.outcome.replace(/_/g, ' ')}`}
            </p>
          </div>

          {customer && (
            <Link to="/leads">
              <Button variant="outline" size="sm">
                <User className="h-4 w-4" />
                View Lead Record
              </Button>
            </Link>
          )}
        </div>

        {/* Summary & Signal Counts */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <SectionLabel>Conversation Summary</SectionLabel>
              <CardTitle>AI Summary & Next Action</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <p>{call.summary || 'Call in progress or no summary generated.'}</p>
              {call.next_action && (
                <div className="rounded-xl bg-[var(--color-muted)] p-3 text-xs">
                  <strong>Next Action:</strong> {call.next_action}
                </div>
              )}
              {call.failure_reason && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
                  <strong>Failure / Disqualification Reason:</strong> {call.failure_reason}
                </div>
              )}
              {signedAudioUrl && (
                <div className="pt-2">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium">
                    <Volume2 className="h-3.5 w-3.5 text-[#06B6D4]" /> Private Audio Sample (Signed URL)
                  </div>
                  <audio controls src={signedAudioUrl} className="w-full h-9" />
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionLabel>Telemetry</SectionLabel>
              <CardTitle>Signal Counts</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-[var(--color-muted)] p-3">
                <div className="font-heading text-xl font-bold">{call.turn_count}</div>
                <div className="text-[11px] text-[var(--color-muted-foreground)]">Turns</div>
              </div>
              <div className="rounded-xl bg-[var(--color-muted)] p-3">
                <div className="font-heading text-xl font-bold">{call.interruption_count}</div>
                <div className="text-[11px] text-[var(--color-muted-foreground)]">Interruptions</div>
              </div>
              <div className="rounded-xl bg-[var(--color-muted)] p-3">
                <div className="font-heading text-xl font-bold">{call.silence_count}</div>
                <div className="text-[11px] text-[var(--color-muted-foreground)]">Silences</div>
              </div>
              <div className="rounded-xl bg-[var(--color-muted)] p-3">
                <div className="font-heading text-xl font-bold">{call.retry_count}</div>
                <div className="text-[11px] text-[var(--color-muted-foreground)]">Retries</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Extraction & Qualification */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <SectionLabel>Structured Data</SectionLabel>
              <CardTitle>Extracted Lead Information</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-[var(--color-muted-foreground)]">Customer Name</div>
                <div className="font-medium mt-0.5">{call.extracted.customer_name || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--color-muted-foreground)]">Requirement</div>
                <div className="font-medium mt-0.5">{call.extracted.requirement || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--color-muted-foreground)]">Location</div>
                <div className="font-medium mt-0.5">{call.extracted.location || '—'}</div>
              </div>
              <div>
                <div className="text-[var(--color-muted-foreground)]">Budget</div>
                <div className="font-medium mt-0.5">
                  {formatBudget(call.extracted.budget_amount, call.extracted.budget_text)}
                </div>
              </div>
              <div>
                <div className="text-[var(--color-muted-foreground)]">Interest Level</div>
                <div className="font-medium mt-0.5 capitalize">{call.extracted.interest_level}</div>
              </div>
              <div>
                <div className="text-[var(--color-muted-foreground)]">Callback / Visit Time</div>
                <div className="font-medium mt-0.5">{call.extracted.preferred_callback_time || '—'}</div>
              </div>
              {call.extracted.requirement_changed && (
                <div className="col-span-2 rounded-xl bg-amber-50 p-2.5 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  <strong>Requirement Change:</strong> {call.extracted.change_note}
                </div>
              )}
              {call.extracted.unrelated_questions.length > 0 && (
                <div className="col-span-2 rounded-xl bg-[var(--color-muted)] p-2.5">
                  <strong>Unrelated Questions:</strong> {call.extracted.unrelated_questions.join('; ')}
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionLabel>Deterministic Scoring</SectionLabel>
              <CardTitle>Qualification Breakdown ({call.qualification.score}%)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              {call.qualification.passed.map((p) => (
                <div key={p} className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>{p}</span>
                </div>
              ))}
              {call.qualification.failed.map((f) => (
                <div key={f} className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>{f}</span>
                </div>
              ))}
              {call.qualification.reasons.length > 0 && (
                <div className="mt-2 rounded-xl bg-[var(--color-muted)] p-3 space-y-1">
                  <div className="font-semibold">Why it scored {call.qualification.score}%:</div>
                  {call.qualification.reasons.map((r, i) => (
                    <div key={i}>• {r}</div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Transcript & Timeline */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <SectionLabel className="flex items-center gap-1">
                <MessageSquare className="h-3 w-3" /> Full Conversation
              </SectionLabel>
              <CardTitle>Transcript</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {call.transcript.map((t, i) => (
                <div
                  key={i}
                  className={`rounded-xl p-3 text-xs ${
                    t.role === 'caller'
                      ? 'bg-[#06B6D4]/10 border border-[#06B6D4]/25 ml-6'
                      : t.role === 'system'
                        ? 'bg-amber-50 border border-amber-200 text-amber-900 text-center'
                        : 'bg-[var(--color-muted)] border border-[var(--color-border)] mr-6'
                  }`}
                >
                  <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-[var(--color-muted-foreground)]">
                    <span>
                      {t.role === 'agent' ? config.agent_name : t.role === 'caller' ? call.customer_name : 'System'} ·{' '}
                      {t.language}
                    </span>
                    <span>{t.event.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="text-sm">{t.text}</div>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionLabel className="flex items-center gap-1">
                <Clock className="h-3 w-3" /> Audit Trail
              </SectionLabel>
              <CardTitle>Event Timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {call.events.map((ev, i) => (
                <div key={i} className="border-l-2 border-[#06B6D4] pl-3 text-xs">
                  <div className="font-semibold capitalize">{ev.type.replace(/_/g, ' ')}</div>
                  <div className="text-[var(--color-muted-foreground)]">{ev.detail}</div>
                  <div className="text-[10px] text-[var(--color-muted-foreground)] mt-0.5">
                    {formatDateTime(ev.at)}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </AppShell>
  )
}
