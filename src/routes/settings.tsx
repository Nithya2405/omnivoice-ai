import * as React from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { AlertTriangle, CheckCircle2, Plus, Save, Trash2 } from 'lucide-react'
import { AppShell } from '~/components/AppShell'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  SectionLabel,
  Select,
  Textarea,
} from '~/components/ui'
import type { AgentConfig, LanguageCode, QualificationRule, RuleOperator } from '~/lib/types'
import { LANGUAGE_LABELS } from '~/lib/utils'
import { getAgentConfigFn, saveAgentConfigFn } from '~/server/functions'

export const Route = createFileRoute('/settings')({
  loader: async ({ context }) => {
    const config = await getAgentConfigFn()
    return { initialConfig: config, user: context.user! }
  },
  component: SettingsPage,
})

function SettingsPage() {
  const { initialConfig, user } = Route.useLoaderData()
  const [config, setConfig] = React.useState<AgentConfig>(initialConfig)
  const [saving, setSaving] = React.useState(false)
  const [notice, setNotice] = React.useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const isAdmin = user.role === 'admin'
  const totalWeight = config.rules.reduce((sum, r) => sum + (Number(r.weight) || 0), 0)

  const toggleLanguage = (lang: LanguageCode) => {
    setConfig((prev) => {
      const exists = prev.supported_languages.includes(lang)
      const next = exists
        ? prev.supported_languages.filter((l) => l !== lang)
        : [...prev.supported_languages, lang]
      return { ...prev, supported_languages: next.length > 0 ? next : ['en'] }
    })
  }

  const updateRule = (idx: number, patch: Partial<QualificationRule>) => {
    setConfig((prev) => ({
      ...prev,
      rules: prev.rules.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    }))
  }

  const addRule = () => {
    setConfig((prev) => ({
      ...prev,
      rules: [
        ...prev.rules,
        {
          id: `rule-${Date.now()}`,
          label: 'New qualification rule',
          field: 'location',
          operator: 'is_not_empty',
          value: '',
          weight: 10,
          required: false,
        },
      ],
    }))
  }

  const removeRule = (idx: number) => {
    setConfig((prev) => ({
      ...prev,
      rules: prev.rules.filter((_, i) => i !== idx),
    }))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setNotice(null)
    try {
      const saved = await saveAgentConfigFn({ data: config })
      setConfig(saved)
      setNotice({ type: 'ok', text: 'Agent configuration saved. Next calls will use these settings.' })
    } catch (err) {
      setNotice({ type: 'err', text: err instanceof Error ? err.message : 'Failed to save settings' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <AppShell user={user} businessName={config.business_name}>
      <form onSubmit={handleSave} className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SectionLabel>Configuration</SectionLabel>
            <h1 className="font-heading text-2xl font-bold tracking-tight">
              Agent & Qualification Settings
            </h1>
            <p className="text-sm text-[var(--color-muted-foreground)]">
              Changes immediately govern the next live call and scenario run.
            </p>
          </div>
          <Button type="submit" disabled={!isAdmin || saving}>
            <Save className="h-4 w-4" />
            {saving ? 'Saving...' : isAdmin ? 'Save Settings' : 'Admin Only'}
          </Button>
        </div>

        {!isAdmin && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
            You are signed in as an advisor. Only admins can modify AgentConfig.
          </div>
        )}

        {notice && (
          <div
            className={`flex items-center gap-2 rounded-xl border p-3 text-xs font-medium ${
              notice.type === 'ok'
                ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                : 'border-rose-300 bg-rose-50 text-rose-900'
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice.text}
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <SectionLabel>Identity</SectionLabel>
              <CardTitle>Business & Persona</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Business Name</label>
                  <Input
                    value={config.business_name}
                    onChange={(e) => setConfig({ ...config, business_name: e.target.value })}
                    disabled={!isAdmin}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Agent Name</label>
                  <Input
                    value={config.agent_name}
                    onChange={(e) => setConfig({ ...config, agent_name: e.target.value })}
                    disabled={!isAdmin}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Offer Summary</label>
                <Textarea
                  rows={2}
                  value={config.offer_summary}
                  onChange={(e) => setConfig({ ...config, offer_summary: e.target.value })}
                  disabled={!isAdmin}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Persona</label>
                <Textarea
                  rows={2}
                  value={config.persona}
                  onChange={(e) => setConfig({ ...config, persona: e.target.value })}
                  disabled={!isAdmin}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Inbound Greeting</label>
                <Textarea
                  rows={2}
                  value={config.greeting}
                  onChange={(e) => setConfig({ ...config, greeting: e.target.value })}
                  disabled={!isAdmin}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium">Outbound Opening</label>
                <Textarea
                  rows={2}
                  value={config.outbound_opening}
                  onChange={(e) => setConfig({ ...config, outbound_opening: e.target.value })}
                  disabled={!isAdmin}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <SectionLabel>Voice & Thresholds</SectionLabel>
              <CardTitle>Languages & Timing</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium">Supported Languages</label>
                <div className="flex flex-wrap gap-2">
                  {(['en', 'hi', 'ta', 'te'] as LanguageCode[]).map((lang) => {
                    const active = config.supported_languages.includes(lang)
                    return (
                      <button
                        key={lang}
                        type="button"
                        disabled={!isAdmin}
                        onClick={() => toggleLanguage(lang)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                          active
                            ? 'border-[#06B6D4] bg-[#06B6D4]/15 text-[#134E4A] dark:text-[#22D3EE]'
                            : 'border-[var(--color-border)] opacity-60'
                        }`}
                      >
                        {LANGUAGE_LABELS[lang]}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium">Qualified Threshold (%)</label>
                  <Input
                    type="number"
                    value={config.qualified_threshold}
                    onChange={(e) =>
                      setConfig({ ...config, qualified_threshold: Number(e.target.value) })
                    }
                    disabled={!isAdmin}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Borderline Threshold (%)</label>
                  <Input
                    type="number"
                    value={config.borderline_threshold}
                    onChange={(e) =>
                      setConfig({ ...config, borderline_threshold: Number(e.target.value) })
                    }
                    disabled={!isAdmin}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Silence Timeout (sec)</label>
                  <Input
                    type="number"
                    value={config.silence_timeout_seconds}
                    onChange={(e) =>
                      setConfig({ ...config, silence_timeout_seconds: Number(e.target.value) })
                    }
                    disabled={!isAdmin}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-medium">Max Retries</label>
                  <Input
                    type="number"
                    value={config.max_retries}
                    onChange={(e) => setConfig({ ...config, max_retries: Number(e.target.value) })}
                    disabled={!isAdmin}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Rules Editor */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <SectionLabel>Deterministic Scoring</SectionLabel>
              <CardTitle>Qualification Rules</CardTitle>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={totalWeight === 100 ? 'success' : 'warning'}>
                Total Weight: {totalWeight} / 100
              </Badge>
              {isAdmin && (
                <Button type="button" size="sm" variant="outline" onClick={addRule}>
                  <Plus className="h-3.5 w-3.5" /> Add Rule
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {totalWeight !== 100 && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Rule weights currently total {totalWeight}. Adjust weights to total 100 for balanced percentage scoring.
              </div>
            )}

            {config.rules.map((r, idx) => (
              <div
                key={r.id}
                className="grid grid-cols-1 gap-2 rounded-xl border border-[var(--color-border)] p-3 sm:grid-cols-12 sm:items-center"
              >
                <Input
                  className="sm:col-span-3"
                  value={r.label}
                  onChange={(e) => updateRule(idx, { label: e.target.value })}
                  disabled={!isAdmin}
                  placeholder="Rule label"
                />
                <Select
                  className="sm:col-span-2"
                  value={r.field}
                  onChange={(e) => updateRule(idx, { field: e.target.value })}
                  disabled={!isAdmin}
                >
                  <option value="budget_amount">budget_amount</option>
                  <option value="requirement">requirement</option>
                  <option value="location">location</option>
                  <option value="interest_level">interest_level</option>
                  <option value="preferred_callback_time">preferred_callback_time</option>
                </Select>
                <Select
                  className="sm:col-span-2"
                  value={r.operator}
                  onChange={(e) => updateRule(idx, { operator: e.target.value as RuleOperator })}
                  disabled={!isAdmin}
                >
                  <option value="is_not_empty">is_not_empty</option>
                  <option value="is_at_least">is_at_least</option>
                  <option value="is_at_most">is_at_most</option>
                  <option value="equals">equals</option>
                  <option value="is_one_of">is_one_of</option>
                  <option value="contains">contains</option>
                </Select>
                <Input
                  className="sm:col-span-2"
                  value={r.value}
                  onChange={(e) => updateRule(idx, { value: e.target.value })}
                  disabled={!isAdmin}
                  placeholder="Value"
                />
                <Input
                  className="sm:col-span-1"
                  type="number"
                  value={r.weight}
                  onChange={(e) => updateRule(idx, { weight: Number(e.target.value) })}
                  disabled={!isAdmin}
                />
                <label className="sm:col-span-1 flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={r.required}
                    onChange={(e) => updateRule(idx, { required: e.target.checked })}
                    disabled={!isAdmin}
                  />
                  Req
                </label>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => removeRule(idx)}
                    className="sm:col-span-1 flex justify-end text-rose-600 hover:text-rose-700 cursor-pointer"
                    aria-label="Delete rule"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      </form>
    </AppShell>
  )
}
