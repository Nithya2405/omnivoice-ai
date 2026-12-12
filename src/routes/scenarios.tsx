import * as React from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { CheckCircle2, ExternalLink, FlaskConical, Play, PlayCircle, XCircle } from 'lucide-react'
import { AppShell } from '~/components/AppShell'
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, SectionLabel } from '~/components/ui'
import type { ScenarioRunRecord } from '~/lib/types'
import { LANGUAGE_LABELS } from '~/lib/utils'
import {
  getAgentConfigFn,
  listScenarioRunsFn,
  listScenariosFn,
  runAllScenariosFn,
  runScenarioFn,
} from '~/server/functions'

export const Route = createFileRoute('/scenarios')({
  loader: async ({ context }) => {
    const [scenarios, runs, config] = await Promise.all([
      listScenariosFn(),
      listScenarioRunsFn(),
      getAgentConfigFn(),
    ])
    return { scenarios, initialRuns: runs, config, user: context.user! }
  },
  component: ScenariosPage,
})

function ScenariosPage() {
  const { scenarios, initialRuns, config, user } = Route.useLoaderData()
  const [runs, setRuns] = React.useState<ScenarioRunRecord[]>(initialRuns)
  const [runningId, setRunningId] = React.useState<string | null>(null)
  const [runningAll, setRunningAll] = React.useState(false)

  const latestByScenario = React.useMemo(() => {
    const map = new Map<string, ScenarioRunRecord>()
    for (const r of runs) {
      if (!map.has(r.scenario_id)) map.set(r.scenario_id, r)
    }
    return map
  }, [runs])

  const executedCount = latestByScenario.size
  const passedCount = Array.from(latestByScenario.values()).filter((r) => r.status === 'passed').length
  const passRate = executedCount > 0 ? Math.round((passedCount / executedCount) * 100) : 0

  const handleRunOne = async (scenarioId: string) => {
    setRunningId(scenarioId)
    try {
      const run = await runScenarioFn({ data: { scenarioId } })
      setRuns((prev) => [run, ...prev])
    } finally {
      setRunningId(null)
    }
  }

  const handleRunAll = async () => {
    setRunningAll(true)
    try {
      const newRuns = await runAllScenariosFn()
      setRuns((prev) => [...newRuns.reverse(), ...prev])
    } finally {
      setRunningAll(false)
    }
  }

  return (
    <AppShell user={user} businessName={config.business_name}>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SectionLabel>Evaluation Suite</SectionLabel>
            <h1 className="font-heading text-2xl font-bold tracking-tight">
              16 Multilingual Test Scenarios
            </h1>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Replays scripted caller turns against the live agent loop and evaluates outcome, extraction, language switching, and interruptions honestly.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {executedCount > 0 && (
              <Badge variant={passRate >= 80 ? 'success' : 'warning'} className="px-3 py-1 text-xs">
                Pass rate: {passedCount}/{executedCount} ({passRate}%)
              </Badge>
            )}
            <Button onClick={handleRunAll} disabled={runningAll || runningId !== null}>
              <PlayCircle className="h-4 w-4" />
              {runningAll ? 'Running all 16...' : 'Run All Scenarios'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {scenarios.map((s) => {
            const latest = latestByScenario.get(s.id)
            const isRunning = runningId === s.id || runningAll
            return (
              <Card key={s.id} className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="teal">{s.category}</Badge>
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {LANGUAGE_LABELS[s.language]}
                        </Badge>
                        <Badge variant="outline" className="capitalize text-[10px]">
                          {s.difficulty}
                        </Badge>
                      </div>
                      <CardTitle className="flex items-center gap-2 pt-1">
                        <FlaskConical className="h-4 w-4 text-[#06B6D4] shrink-0" />
                        <span>{s.title}</span>
                      </CardTitle>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleRunOne(s.id)}
                      disabled={isRunning}
                    >
                      <Play className="h-3.5 w-3.5" />
                      {isRunning ? 'Running...' : 'Run'}
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <p className="text-xs text-[var(--color-muted-foreground)]">{s.description}</p>

                  {latest && (
                    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-muted)]/50 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <Badge variant={latest.status === 'passed' ? 'success' : 'danger'}>
                          {latest.status.toUpperCase()} · {latest.score}%
                        </Badge>
                        <Link
                          to="/calls/$id"
                          params={{ id: latest.call_id }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-[#06B6D4] hover:underline"
                        >
                          View Call <ExternalLink className="h-3 w-3" />
                        </Link>
                      </div>
                      <div className="space-y-1">
                        {latest.checks.map((chk, idx) => (
                          <div key={idx} className="flex items-start gap-1.5 text-xs">
                            {chk.passed ? (
                              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            ) : (
                              <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                            )}
                            <div>
                              <span className="font-medium">{chk.label}:</span>{' '}
                              <span className="text-[var(--color-muted-foreground)]">{chk.detail}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </div>
    </AppShell>
  )
}
