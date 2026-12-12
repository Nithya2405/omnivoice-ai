import * as React from 'react'
import { Link, createFileRoute } from '@tanstack/react-router'
import { ExternalLink, Users, X } from 'lucide-react'
import { AppShell } from '~/components/AppShell'
import { Badge, Card, CardContent, SectionLabel } from '~/components/ui'
import type { CallRecord, CustomerRecord } from '~/lib/types'
import { formatBudget, formatDateTime, LANGUAGE_LABELS } from '~/lib/utils'
import { getAgentConfigFn, getCustomerDetailFn, listCustomersFn } from '~/server/functions'

export const Route = createFileRoute('/leads')({
  loader: async ({ context }) => {
    const [customers, config] = await Promise.all([listCustomersFn(), getAgentConfigFn()])
    return { customers, config, user: context.user! }
  },
  component: LeadsPage,
})

function LeadsPage() {
  const { customers, config, user } = Route.useLoaderData()
  const [selected, setSelected] = React.useState<{
    customer: CustomerRecord
    calls: CallRecord[]
  } | null>(null)
  const [loadingDetail, setLoadingDetail] = React.useState(false)

  const openDetail = async (id: string) => {
    setLoadingDetail(true)
    try {
      const detail = await getCustomerDetailFn({ data: { id } })
      setSelected(detail)
    } finally {
      setLoadingDetail(false)
    }
  }

  return (
    <AppShell user={user} businessName={config.business_name}>
      <div className="space-y-6">
        <div>
          <SectionLabel>CRM Memory</SectionLabel>
          <h1 className="font-heading text-2xl font-bold tracking-tight">Leads & Memory</h1>
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Every caller is persisted with carried-over conversation memory, open questions, and call history.
          </p>
        </div>

        {customers.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-[var(--color-muted-foreground)]">
              <Users className="mx-auto mb-2 h-6 w-6 opacity-50" />
              No leads yet. Start a call in the Live Console to create your first lead record.
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {customers.map((c) => (
              <Card
                key={c.id}
                onClick={() => openDetail(c.id)}
                className="cursor-pointer hover:border-[#06B6D4] transition-colors"
              >
                <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-heading font-semibold text-sm">{c.name}</span>
                      <span className="text-xs text-[var(--color-muted-foreground)]">{c.phone}</span>
                      <Badge variant="teal" className="text-[10px]">
                        {LANGUAGE_LABELS[c.language_preference]}
                      </Badge>
                      <Badge variant="outline" className="text-[10px]">
                        {c.call_count} call{c.call_count === 1 ? '' : 's'}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--color-muted-foreground)] line-clamp-1">
                      {c.memory_summary || c.requirement || 'Initial enquiry recorded'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="text-xs font-medium">
                      {formatBudget(c.budget_amount, c.budget_text)}
                    </span>
                    <Badge
                      variant={
                        c.status === 'qualified'
                          ? 'success'
                          : c.status === 'borderline'
                            ? 'warning'
                            : c.status === 'not_qualified'
                              ? 'danger'
                              : 'default'
                      }
                    >
                      {c.status.replace(/_/g, ' ')}
                    </Badge>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Lead Detail Sheet */}
      {(selected || loadingDetail) && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
          <div className="h-full w-full max-w-lg overflow-y-auto bg-[var(--color-card)] p-6 shadow-xl border-l border-[var(--color-border)]">
            {loadingDetail || !selected ? (
              <div className="text-sm text-[var(--color-muted-foreground)]">Loading lead memory...</div>
            ) : (
              <div className="space-y-5">
                <div className="flex items-start justify-between">
                  <div>
                    <SectionLabel>Lead Profile</SectionLabel>
                    <h2 className="font-heading text-xl font-bold">{selected.customer.name}</h2>
                    <p className="text-xs text-[var(--color-muted-foreground)]">
                      {selected.customer.phone} · Last contact {formatDateTime(selected.customer.last_contact)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelected(null)}
                    className="rounded-lg p-1.5 hover:bg-[var(--color-muted)] cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>

                <div className="rounded-xl bg-[var(--color-muted)] p-4 space-y-2 text-xs">
                  <div className="font-semibold uppercase tracking-wider text-[10px] text-[var(--color-muted-foreground)]">
                    Carried-Over Memory
                  </div>
                  <p className="text-sm">{selected.customer.memory_summary || 'No summary yet.'}</p>
                </div>

                {selected.customer.open_questions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold">Open Questions</div>
                    <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-300">
                      {selected.customer.open_questions.map((q, i) => (
                        <li key={i}>• {q}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="text-xs font-semibold">Recent Calls ({selected.calls.length})</div>
                  {selected.calls.map((c) => (
                    <Link
                      key={c.id}
                      to="/calls/$id"
                      params={{ id: c.id }}
                      className="flex items-center justify-between rounded-xl border border-[var(--color-border)] p-3 text-xs hover:border-[#06B6D4]"
                    >
                      <div>
                        <div className="font-medium">
                          {c.direction.toUpperCase()} · {c.outcome.replace(/_/g, ' ') || c.status}
                        </div>
                        <div className="text-[var(--color-muted-foreground)]">
                          {formatDateTime(c.started_at)}
                        </div>
                      </div>
                      <ExternalLink className="h-3.5 w-3.5 text-[#06B6D4]" />
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  )
}
