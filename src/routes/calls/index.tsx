import * as React from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ArrowRight, PhoneCall, Search } from 'lucide-react'
import { AppShell } from '~/components/AppShell'
import { Badge, Card, CardContent, Input, SectionLabel, Select } from '~/components/ui'
import { formatBudget, formatDateTime, formatDuration } from '~/lib/utils'
import { getAgentConfigFn, listCallsFn } from '~/server/functions'

export const Route = createFileRoute('/calls/')({
  loader: async ({ context }) => {
    const [calls, config] = await Promise.all([listCallsFn(), getAgentConfigFn()])
    return { calls, config, user: context.user! }
  },
  component: CallsPage,
})

function CallsPage() {
  const { calls, config, user } = Route.useLoaderData()
  const [query, setQuery] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState('all')
  const [qualFilter, setQualFilter] = React.useState('all')

  const filtered = React.useMemo(() => {
    return calls.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false
      if (qualFilter !== 'all' && c.qualification.status !== qualFilter) return false
      if (query.trim()) {
        const q = query.toLowerCase()
        const hay = `${c.customer_name} ${c.phone} ${c.summary} ${c.extracted.location} ${c.extracted.requirement}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [calls, query, statusFilter, qualFilter])

  return (
    <AppShell user={user} businessName={config.business_name}>
      <div className="space-y-6">
        <div>
          <SectionLabel>Call History</SectionLabel>
          <h1 className="font-heading text-2xl font-bold tracking-tight">Calls Log</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Search and filter all live voice calls and scenario simulations.
          </p>
        </div>

        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="relative sm:col-span-2">
                <Search className="absolute left-3 top-3 h-4 w-4 text-[var(--color-muted-foreground)]" />
                <Input
                  className="pl-9"
                  placeholder="Search caller, phone, location, requirement..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="in_progress">In Progress</option>
                <option value="failed">Failed</option>
                <option value="abandoned">Abandoned</option>
              </Select>
              <Select value={qualFilter} onChange={(e) => setQualFilter(e.target.value)}>
                <option value="all">All Qualifications</option>
                <option value="qualified">Qualified</option>
                <option value="borderline">Borderline</option>
                <option value="not_qualified">Not Qualified</option>
              </Select>
            </div>
          </CardContent>
        </Card>

        {filtered.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-[var(--color-muted-foreground)]">
              <PhoneCall className="mx-auto mb-2 h-6 w-6 opacity-50" />
              No calls match the current filters.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((c) => (
              <Link key={c.id} to="/calls/$id" params={{ id: c.id }} className="block">
                <Card className="hover:border-[#06B6D4] transition-colors">
                  <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-heading font-semibold text-sm">{c.customer_name}</span>
                        <span className="text-xs text-[var(--color-muted-foreground)]">{c.phone}</span>
                        <Badge variant="outline" className="uppercase text-[10px]">
                          {c.direction}
                        </Badge>
                        {c.languages_used.map((l) => (
                          <Badge key={l} variant="teal" className="uppercase text-[10px]">
                            {l}
                          </Badge>
                        ))}
                      </div>
                      <p className="text-xs text-[var(--color-muted-foreground)] line-clamp-1">
                        {c.summary || `${c.extracted.requirement || 'Enquiry'} · ${formatBudget(c.extracted.budget_amount, c.extracted.budget_text)}`}
                      </p>
                      <div className="text-[11px] text-[var(--color-muted-foreground)]">
                        {formatDateTime(c.started_at)} · Duration {formatDuration(c.duration_seconds)} · {c.turn_count} turns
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
                        {c.qualification.status.replace(/_/g, ' ')} ({c.qualification.score}%)
                      </Badge>
                      <ArrowRight className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  )
}
