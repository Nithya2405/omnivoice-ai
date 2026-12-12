import type {
  AgentConfig,
  CallRecord,
  ExtractedLeadData,
  QualificationResult,
  QualificationRule,
  ScenarioCheck,
  ScenarioRunCheck,
} from '../lib/types'

function getFieldValue(extracted: ExtractedLeadData, field: string): unknown {
  return (extracted as unknown as Record<string, unknown>)[field]
}

function evaluateRule(rule: QualificationRule, extracted: ExtractedLeadData): boolean {
  const raw = getFieldValue(extracted, rule.field)

  switch (rule.operator) {
    case 'is_not_empty': {
      if (raw === null || raw === undefined) return false
      if (Array.isArray(raw)) return raw.length > 0
      return String(raw).trim().length > 0
    }
    case 'is_at_least': {
      const num = typeof raw === 'number' ? raw : Number(raw)
      const target = Number(rule.value)
      return Number.isFinite(num) && Number.isFinite(target) && num >= target
    }
    case 'is_at_most': {
      const num = typeof raw === 'number' ? raw : Number(raw)
      const target = Number(rule.value)
      return Number.isFinite(num) && Number.isFinite(target) && num <= target
    }
    case 'equals': {
      return String(raw ?? '').trim().toLowerCase() === rule.value.trim().toLowerCase()
    }
    case 'is_one_of': {
      const val = String(raw ?? '').trim().toLowerCase()
      const allowed = rule.value
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
      return allowed.includes(val)
    }
    case 'contains': {
      return String(raw ?? '').toLowerCase().includes(rule.value.trim().toLowerCase())
    }
    default:
      return false
  }
}

export function qualifyLead(extracted: ExtractedLeadData, config: AgentConfig): QualificationResult {
  const rules = config.rules || []
  if (rules.length === 0) {
    return {
      status: 'borderline',
      score: 0,
      passed: [],
      failed: [],
      reasons: ['No qualification rules configured.'],
    }
  }

  let totalWeight = 0
  let earnedWeight = 0
  const passed: string[] = []
  const failed: string[] = []
  const reasons: string[] = []
  let requiredFailed = false

  for (const rule of rules) {
    const w = Math.max(0, Number(rule.weight) || 0)
    totalWeight += w
    const ok = evaluateRule(rule, extracted)
    if (ok) {
      earnedWeight += w
      passed.push(rule.label)
    } else {
      failed.push(rule.label)
      if (rule.required) {
        requiredFailed = true
        reasons.push(`Required rule failed: ${rule.label}`)
      } else {
        reasons.push(`Missed optional rule: ${rule.label}`)
      }
    }
  }

  const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0

  let status: QualificationResult['status'] = 'not_qualified'
  if (requiredFailed) {
    status = 'not_qualified'
  } else if (score >= config.qualified_threshold) {
    status = 'qualified'
  } else if (score >= config.borderline_threshold) {
    status = 'borderline'
  } else {
    status = 'not_qualified'
    reasons.push(`Score ${score}% is below borderline threshold (${config.borderline_threshold}%).`)
  }

  return {
    status,
    score,
    passed,
    failed,
    reasons,
  }
}

function resolveTarget(call: CallRecord, target: string): unknown {
  const parts = target.split('.')
  let curr: unknown = call
  for (const p of parts) {
    if (curr && typeof curr === 'object') {
      curr = (curr as Record<string, unknown>)[p]
    } else {
      return undefined
    }
  }
  return curr
}

export function evaluateScenarioChecks(
  checks: ScenarioCheck[],
  call: CallRecord,
): { results: ScenarioRunCheck[]; score: number; status: 'passed' | 'failed' } {
  if (checks.length === 0) {
    return { results: [], score: 100, status: 'passed' }
  }

  const results: ScenarioRunCheck[] = checks.map((chk) => {
    const actual = resolveTarget(call, chk.target)

    switch (chk.kind) {
      case 'outcome_equals': {
        const passed = String(actual ?? '') === chk.expected
        return {
          label: chk.label,
          passed,
          detail: passed ? `Matched "${chk.expected}"` : `Expected "${chk.expected}", got "${String(actual ?? 'none')}"`,
        }
      }
      case 'qualification_equals': {
        const passed = String(actual ?? '') === chk.expected
        return {
          label: chk.label,
          passed,
          detail: passed ? `Status "${chk.expected}"` : `Expected "${chk.expected}", got "${String(actual ?? 'none')}"`,
        }
      }
      case 'field_not_empty': {
        const passed = Array.isArray(actual)
          ? actual.length > 0
          : actual !== null && actual !== undefined && String(actual).trim().length > 0
        return {
          label: chk.label,
          passed,
          detail: passed ? `Captured (${Array.isArray(actual) ? actual.length : String(actual)})` : `${chk.target} was empty`,
        }
      }
      case 'field_contains': {
        const passed = String(actual ?? '').toLowerCase().includes(chk.expected.toLowerCase())
        return {
          label: chk.label,
          passed,
          detail: passed ? `Contains "${chk.expected}"` : `Value "${String(actual ?? '')}" does not contain "${chk.expected}"`,
        }
      }
      case 'language_used': {
        const langs = Array.isArray(actual) ? actual : []
        const passed = langs.includes(chk.expected)
        return {
          label: chk.label,
          passed,
          detail: passed ? `Used language "${chk.expected}"` : `Languages used: [${langs.join(', ')}]`,
        }
      }
      case 'languages_min_count': {
        const langs = Array.isArray(actual) ? actual : []
        const min = Number(chk.expected) || 1
        const passed = langs.length >= min
        return {
          label: chk.label,
          passed,
          detail: passed ? `${langs.length} languages used` : `Only ${langs.length} language(s) used (expected >= ${min})`,
        }
      }
      case 'min_interruptions': {
        const min = Number(chk.expected) || 1
        const count = Number(actual) || 0
        const passed = count >= min
        return {
          label: chk.label,
          passed,
          detail: `${count} interruption(s) recorded (expected >= ${min})`,
        }
      }
      case 'min_silence': {
        const min = Number(chk.expected) || 1
        const count = Number(actual) || 0
        const passed = count >= min
        return {
          label: chk.label,
          passed,
          detail: `${count} silence event(s) recorded (expected >= ${min})`,
        }
      }
      case 'min_retries': {
        const min = Number(chk.expected) || 1
        const count = Number(actual) || 0
        const passed = count >= min
        return {
          label: chk.label,
          passed,
          detail: `${count} retry(s) recorded (expected >= ${min})`,
        }
      }
      case 'flag_true': {
        const passed = Boolean(actual) === true
        return {
          label: chk.label,
          passed,
          detail: passed ? 'Flag is true' : `Flag ${chk.target} is ${String(actual)}`,
        }
      }
      case 'agent_mentions': {
        const agentText = call.transcript
          .filter((t) => t.role === 'agent')
          .map((t) => t.text)
          .join(' ')
          .toLowerCase()
        const passed = agentText.includes(chk.expected.toLowerCase())
        return {
          label: chk.label,
          passed,
          detail: passed ? `Agent mentioned "${chk.expected}"` : `Agent transcript did not mention "${chk.expected}"`,
        }
      }
      default:
        return { label: chk.label, passed: false, detail: 'Unknown check kind' }
    }
  })

  const passedCount = results.filter((r) => r.passed).length
  const score = Math.round((passedCount / results.length) * 100)
  return {
    results,
    score,
    status: passedCount === results.length ? 'passed' : 'failed',
  }
}
