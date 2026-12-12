import * as React from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FlaskConical,
  Globe,
  PhoneCall,
  Radio,
  TrendingUp,
  UserCheck,
} from 'lucide-react'
import { AppShell } from '~/components/AppShell'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, SectionLabel } from '~/components/ui'
import { formatDateTime, formatDuration, LANGUAGE_LABELS } from '~/lib/utils'
import { getAgentConfigFn, getDashboardDataFn } from '~/server/functions'

export const Route = createFileRoute('/')({
  loader: async ({ context }) => {
    const [dashboard, config] = await Promise.all([getDashboardDataFn(), getAgentConfigFn()])
    return { dashboard, config, user: context.user! }
  },
  component: DashboardPage,
})

function DashboardPage() {
  const { dashboard, config, user } = Route.useLoaderData()
  const { kpis, weeklyVolume, outcomeCounts, languageCounts, topFailures, recentCalls } = dashboard

  const maxVol = Math.max(1, ...weeklyVolume.map((d) => d.total))
  const totalOutcomes = Math.max(1, Object.values(outcomeCounts).reduce((a, b) => a + b, 0))
  const totalLangs = Math.max(1, Object.values(languageCounts).reduce((a, b) => a + b, 0))

  return (
    <AppShell user={user} businessName={config.business_name}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SectionLabel>Overview</SectionLabel>
            <h1 className="font-heading text-2xl font-bold tracking-tight">
              Voice Intelligence Dashboard
            </h1>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Real-time call analytics, multilingual coverage, and lead qualification for {config.business_name}.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/scenarios">
              <Button variant="outline">
                <FlaskConical className="h-4 w-4" />
                Run Scenarios
              </Button>
            </Link>
            <Link to="/live">
              <Button>
                <Radio className="h-4 w-4" />
                Start Live Call
              </Button>
            </Link>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <SectionLabel>Total Calls</SectionLabel>
                <PhoneCall className="h-4 w-4 text-[#06B6D4]" />
              </div>
              <div className="mt-2 font-heading text-3xl font-bold">{kpis.totalCalls}</div>
              <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                Inbound, outbound & scenario runs
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <SectionLabel>Qualified Leads</SectionLabel>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-2 font-heading text-3xl font-bold">{kpis.qualifiedLeads}</div>
              <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                Passed required & threshold rules
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <SectionLabel>Qualification Rate</SectionLabel>
                <TrendingUp className="h-4 w-4 text-[#06B6D4]" />
              </div>
              <div className="mt-2 font-heading text-3xl font-bold">{kpis.qualificationRate}%</div>
              <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                Threshold: {config.qualified_threshold}%
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <SectionLabel>Average Duration</SectionLabel>
                <Clock className="h-4 w-4 text-[#06B6D4]" />
              </div>
              <div className="mt-2 font-heading text-3xl font-bold">
                {formatDuration(kpis.avgDuration)}
              </div>
              <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                Mean conversation length
              </p>
            </CardContent>
          </Card>
        </div>

        {kpis.totalCalls === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-14 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--color-secondary)] text-[#134E4A]">
                <Radio className="h-6 w-6" />
              </div>
              <h2 className="mt-4 font-heading text-lg font-semibold">No calls recorded yet</h2>
              <p className="mt-1 max-w-md text-sm text-[var(--color-muted-foreground)]">
                Start your first live voice call in English, Hindi, Tamil, or Telugu — or run the 16 seeded test scenarios to populate real analytics.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-3">
                <Link to="/live">
                  <Button>Start First Call</Button>
                </Link>
                <Link to="/scenarios">
                  <Button variant="outline">Run Test Suite</Button>
                </Link>
              </div>
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Weekly Volume Chart */}
              <Card className="lg:col-span-2">
                <CardHeader>
                  <SectionLabel>7-Day Trend</SectionLabel>
                  <CardTitle>Weekly Call Volume</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="flex h-48 items-end justify-between gap-2 pt-4">
                    {weeklyVolume.map((d, idx) => {
                      const totalH = Math.round((d.total / maxVol) * 100)
                      const qualH = d.total > 0 ? Math.round((d.qualified / d.total) * totalH) : 0
                      return (
                        <div key={idx} className="flex flex-1 flex-col items-center gap-2">
                          <span className="text-[11px] font-medium text-[var(--color-muted-foreground)]">
                            {d.total}
                          </span>
                          <div className="relative flex h-32 w-full max-w-[36px] items-end rounded-lg bg-[var(--color-muted)] overflow-hidden">
                            <div
                              className="w-full rounded-t-lg bg-[#06B6D4]/35 transition-all"
                              style={{ height: `${totalH}%` }}
                            />
                            <div
                              className="absolute bottom-0 w-full rounded-t-lg bg-[#06B6D4] transition-all"
                              style={{ height: `${qualH}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium">{d.day}</span>
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-xs text-[var(--color-muted-foreground)]">
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#06B6D4]" /> Qualified
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-sm bg-[#06B6D4]/35" /> Total Calls
                    </span>
                  </div>
                </CardContent>
              </Card>

              {/* Language Mix & Outcomes */}
              <Card>
                <CardHeader>
                  <SectionLabel>Distribution</SectionLabel>
                  <CardTitle>Outcomes & Languages</CardTitle>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[var(--color-muted-foreground)]">
                      Call Outcomes
                    </div>
                    {Object.entries(outcomeCounts).map(([outcome, count]) => (
                      <div key={outcome} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="capitalize">{outcome.replace(/_/g, ' ')}</span>
                          <span className="font-semibold">{count}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--color-muted)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#06B6D4]"
                            style={{ width: `${Math.round((count / totalOutcomes) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-[var(--color-border)]">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-muted-foreground)]">
                      <Globe className="h-3.5 w-3.5" /> Language Mix
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {Object.entries(languageCounts).map(([lang, count]) => (
                        <Badge key={lang} variant="teal">
                          {LANGUAGE_LABELS[lang as keyof typeof LANGUAGE_LABELS] || lang}:{' '}
                          {Math.round((count / totalLangs) * 100)}%
                        </Badge>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              {/* Top Failure Reasons */}
              <Card>
                <CardHeader>
                  <SectionLabel>Diagnostics</SectionLabel>
                  <CardTitle>Top Failure Reasons</CardTitle>
                </CardHeader>
                <CardContent>
                  {topFailures.length === 0 ? (
                    <p className="text-sm text-[var(--color-muted-foreground)]">
                      No failure or disqualification reasons recorded yet.
                    </p>
                  ) : (
                    <ul className="space-y-2.5">
                      {topFailures.map((f) => (
                        <li
                          key={f.reason}
                          className="flex items-start justify-between gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-muted)]/50 p-3 text-xs"
                        >
                          <span className="flex items-start gap-2">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                            <span>{f.reason}</span>
                          </span>
                          <Badge variant="warning">{f.count}</Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              {/* Recent Calls */}
              <Card className="lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <SectionLabel>Activity</SectionLabel>
                    <CardTitle>Recent Calls</CardTitle>
                  </div>
                  <Link to="/calls" className="text-xs font-medium text-[#06B6D4] hover:underline flex items-center gap-1">
                    View all <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </CardHeader>
                <CardContent>
                  <div className="divide-y divide-[var(--color-border)]">
                    {recentCalls.map((c) => (
                      <Link
                        key={c.id}
                        to="/calls/$id"
                        params={{ id: c.id }}
                        className="flex items-center justify-between gap-3 py-3 hover:bg-[var(--color-muted)]/40 px-2 rounded-lg transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-sm truncate">{c.customer_name}</span>
                            <Badge variant="outline" className="uppercase text-[10px]">
                              {c.direction}
                            </Badge>
                            {c.languages_used.map((l) => (
                              <Badge key={l} variant="teal" className="uppercase text-[10px]">
                                {l}
                              </Badge>
                            ))}
                          </div>
                          <div className="text-xs text-[var(--color-muted-foreground)] truncate">
                            {c.summary || c.phone} · {formatDateTime(c.started_at)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <Badge
                            variant={
                              c.qualification.status === 'qualified'
                                ? 'success'
                                : c.qualification.status === 'borderline'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {c.qualification.score}%
                          </Badge>
                        </div>
                      </Link>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppShell>
  )
}
