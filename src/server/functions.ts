import crypto from 'node:crypto'
import { createServerFn } from '@tanstack/react-start'
import { deleteCookie, getCookie, setCookie } from '@tanstack/react-start/server'
import type {
  AgentConfig,
  CallDirection,
  CallEvent,
  CallMode,
  CallRecord,
  CustomerRecord,
  LanguageCode,
  ScenarioRunRecord,
  TranscriptEntry,
  TranscriptEvent,
  UserSession,
} from '~/lib/types'
import {
  authenticateWithPassword,
  registerWithPassword,
  SESSION_COOKIE_NAME,
  signSessionToken,
  upsertGoogleUser,
  verifySessionToken,
} from './auth'
import {
  emptyExtractedData,
  finalizeCallAnalysis,
  generateAgentTurn,
  runAgentTool,
} from './agentEngine'
import {
  findCustomerByPhoneOrName,
  getAgentConfig,
  getCallById,
  getCustomerById,
  getScenarioById,
  listCalls,
  listCustomers,
  listScenarioRuns,
  listScenarios,
  saveAgentConfig,
  saveCall,
  saveCustomer,
  saveScenarioRun,
} from './db'
import { evaluateScenarioChecks, qualifyLead } from './qualification'
import { createSignedRecordingUrl, savePrivateAudioSample } from './recordings'

function requireSession(): UserSession {
  const token = getCookie(SESSION_COOKIE_NAME)
  const user = verifySessionToken(token)
  if (!user) {
    throw new Error('Unauthorized: please sign in.')
  }
  return user
}

function setAuthCookie(user: UserSession) {
  const token = signSessionToken(user)
  setCookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  })
}

export const getSessionFn = createServerFn({ method: 'GET' }).handler(async () => {
  const token = getCookie(SESSION_COOKIE_NAME)
  return verifySessionToken(token)
})

export const loginPasswordFn = createServerFn({ method: 'POST' })
  .validator((d: { email: string; password: string }) => d)
  .handler(async ({ data }) => {
    const user = authenticateWithPassword(data.email, data.password)
    if (!user) {
      throw new Error('Invalid email or password.')
    }
    setAuthCookie(user)
    return user
  })

export const registerPasswordFn = createServerFn({ method: 'POST' })
  .validator((d: { email: string; password: string; name: string }) => d)
  .handler(async ({ data }) => {
    if (!data.email || data.password.length < 6) {
      throw new Error('Provide a valid email and a password of at least 6 characters.')
    }
    const user = registerWithPassword(data.email, data.password, data.name)
    setAuthCookie(user)
    return user
  })

export const loginGoogleFn = createServerFn({ method: 'POST' })
  .validator((d: { email: string; name: string }) => d)
  .handler(async ({ data }) => {
    if (!data.email) throw new Error('Google account email is required.')
    const user = upsertGoogleUser(data.email, data.name)
    setAuthCookie(user)
    return user
  })

export const logoutFn = createServerFn({ method: 'POST' }).handler(async () => {
  deleteCookie(SESSION_COOKIE_NAME, { path: '/' })
  return { ok: true }
})

export const getAgentConfigFn = createServerFn({ method: 'GET' }).handler(async () => {
  requireSession()
  return getAgentConfig()
})

export const saveAgentConfigFn = createServerFn({ method: 'POST' })
  .validator((d: AgentConfig) => d)
  .handler(async ({ data }) => {
    const user = requireSession()
    if (user.role !== 'admin') {
      throw new Error('Forbidden: only admins can modify AgentConfig.')
    }
    return saveAgentConfig(data)
  })

export const getDashboardDataFn = createServerFn({ method: 'GET' }).handler(async () => {
  const user = requireSession()
  const calls = listCalls(user.id, user.role)
  const customers = listCustomers(user.id, user.role)

  const totalCalls = calls.length
  const qualifiedLeads = customers.filter((c) => c.status === 'qualified').length
  const qualifiedCalls = calls.filter((c) => c.qualification?.status === 'qualified').length
  const qualificationRate = totalCalls > 0 ? Math.round((qualifiedCalls / totalCalls) * 100) : 0
  const avgDuration =
    totalCalls > 0
      ? Math.round(calls.reduce((sum, c) => sum + (c.duration_seconds || 0), 0) / totalCalls)
      : 0

  // Last 7 days volume
  const weeklyVolume: Array<{ day: string; total: number; qualified: number }> = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    const key = d.toISOString().slice(0, 10)
    const label = d.toLocaleDateString('en-IN', { weekday: 'short' })
    const dayCalls = calls.filter((c) => c.started_at.startsWith(key))
    weeklyVolume.push({
      day: label,
      total: dayCalls.length,
      qualified: dayCalls.filter((c) => c.qualification?.status === 'qualified').length,
    })
  }

  const outcomeCounts: Record<string, number> = {}
  const languageCounts: Record<string, number> = {}
  const failureMap: Record<string, number> = {}

  for (const c of calls) {
    const out = c.outcome || 'needs_follow_up'
    outcomeCounts[out] = (outcomeCounts[out] || 0) + 1
    for (const l of c.languages_used || [c.language]) {
      languageCounts[l] = (languageCounts[l] || 0) + 1
    }
    if (c.failure_reason) {
      failureMap[c.failure_reason] = (failureMap[c.failure_reason] || 0) + 1
    }
  }

  const topFailures = Object.entries(failureMap)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([reason, count]) => ({ reason, count }))

  return {
    kpis: {
      totalCalls,
      qualifiedLeads,
      qualificationRate,
      avgDuration,
    },
    weeklyVolume,
    outcomeCounts,
    languageCounts,
    topFailures,
    recentCalls: calls.slice(0, 6),
  }
})

export const listCallsFn = createServerFn({ method: 'GET' }).handler(async () => {
  const user = requireSession()
  return listCalls(user.id, user.role)
})

export const getCallDetailFn = createServerFn({ method: 'GET' })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }) => {
    const user = requireSession()
    const call = getCallById(data.id)
    if (!call) throw new Error('Call not found.')
    if (user.role !== 'admin' && call.created_by !== user.id) {
      throw new Error('Forbidden: you do not have access to this call.')
    }
    const signedAudioUrl = call.audio_uri ? createSignedRecordingUrl(call.audio_uri) : ''
    const customer = call.customer_id ? getCustomerById(call.customer_id) : null
    return { call, signedAudioUrl, customer }
  })

export const listCustomersFn = createServerFn({ method: 'GET' }).handler(async () => {
  const user = requireSession()
  return listCustomers(user.id, user.role)
})

export const getCustomerDetailFn = createServerFn({ method: 'GET' })
  .validator((d: { id: string }) => d)
  .handler(async ({ data }) => {
    const user = requireSession()
    const customer = getCustomerById(data.id)
    if (!customer) throw new Error('Customer not found.')
    if (user.role !== 'admin' && customer.created_by !== user.id) {
      throw new Error('Forbidden.')
    }
    const calls = listCalls(user.id, user.role).filter((c) => c.customer_id === customer.id)
    return { customer, calls }
  })

export const startCallFn = createServerFn({ method: 'POST' })
  .validator(
    (d: {
      customerName?: string
      phone: string
      direction: CallDirection
      mode?: CallMode
      language?: LanguageCode
      customerId?: string
    }) => d,
  )
  .handler(async ({ data }) => {
    const user = requireSession()
    const config = getAgentConfig()
    const now = new Date().toISOString()

    let customer = data.customerId
      ? getCustomerById(data.customerId)
      : findCustomerByPhoneOrName(data.phone, user.id, user.role)

    if (!customer) {
      customer = saveCustomer({
        id: `cust-${crypto.randomUUID()}`,
        created_by: user.id,
        name: data.customerName?.trim() || 'New Caller',
        phone: data.phone.trim(),
        language_preference: data.language || config.default_language,
        requirement: '',
        budget_amount: null,
        budget_text: '',
        interest_level: 'unknown',
        preferred_callback_time: '',
        status: 'new',
        source: data.direction,
        last_outcome: '',
        call_count: 0,
        memory_summary: '',
        open_questions: [],
        last_contact: now,
      })
    }

    const lang: LanguageCode = data.language || customer.language_preference || config.default_language
    const greetingText =
      customer.call_count > 0 && customer.name !== 'New Caller'
        ? data.direction === 'outbound'
          ? `Hello ${customer.name}, this is ${config.agent_name} from ${config.business_name} following up on your ${customer.requirement || 'property'} search. Is now a good time?`
          : `Welcome back ${customer.name}, this is ${config.agent_name} from ${config.business_name}. How can I help with your search today?`
        : data.direction === 'outbound'
          ? config.outbound_opening
          : config.greeting

    const extracted = emptyExtractedData(customer)
    const qualification = qualifyLead(extracted, config)

    const call: CallRecord = {
      id: `call-${crypto.randomUUID()}`,
      created_by: user.id,
      customer_id: customer.id,
      customer_name: customer.name,
      phone: customer.phone,
      direction: data.direction,
      mode: data.mode || 'voice',
      status: 'in_progress',
      language: lang,
      languages_used: [lang],
      started_at: now,
      ended_at: null,
      duration_seconds: 0,
      turn_count: 1,
      interruption_count: 0,
      retry_count: 0,
      silence_count: 0,
      transcript: [
        {
          role: 'agent',
          text: greetingText,
          language: lang,
          event: 'speech',
          at: now,
        },
      ],
      events: [
        {
          type: 'call_started',
          detail: `${data.direction} ${data.mode || 'voice'} call started in ${lang.toUpperCase()}`,
          at: now,
        },
      ],
      extracted,
      qualification,
      outcome: '',
      failure_reason: '',
      summary: '',
      next_action: '',
      sentiment: 'neutral',
      audio_uri: '',
      scenario_id: null,
      scenario_title: null,
    }

    saveCall(call)
    return { call, customer, config }
  })

export const processCallTurnFn = createServerFn({ method: 'POST' })
  .validator(
    (d: {
      callId: string
      text: string
      event?: TranscriptEvent
      language?: LanguageCode
    }) => d,
  )
  .handler(async ({ data }) => {
    const user = requireSession()
    const call = getCallById(data.callId)
    if (!call) throw new Error('Call not found.')
    if (user.role !== 'admin' && call.created_by !== user.id) throw new Error('Forbidden.')

    const config = getAgentConfig()
    const now = new Date().toISOString()
    const eventType: TranscriptEvent = data.event || 'speech'

    const customer = call.customer_id ? getCustomerById(call.customer_id) : null
    const turn = await generateAgentTurn({
      callerText: data.text,
      event: eventType,
      requestedLanguage: data.language,
      currentLanguage: call.language,
      extracted: call.extracted,
      config,
      transcript: call.transcript,
      knownCustomer: customer,
    })

    const nextTranscript: TranscriptEntry[] = [...call.transcript]
    const nextEvents: CallEvent[] = [...call.events]

    if (eventType === 'silence') {
      call.silence_count += 1
      call.retry_count += 1
      nextTranscript.push({
        role: 'system',
        text: `Silence detected (${config.silence_timeout_seconds}s) — retry #${call.retry_count}`,
        language: turn.language,
        event: 'silence',
        at: now,
      })
      nextEvents.push({
        type: 'silence_retry',
        detail: `Silence timeout triggered retry #${call.retry_count}`,
        at: now,
      })
    } else {
      nextTranscript.push({
        role: 'caller',
        text: data.text,
        language: turn.language,
        event: eventType,
        at: now,
      })
    }

    if (eventType === 'interruption') {
      call.interruption_count += 1
      nextEvents.push({
        type: 'interruption',
        detail: 'Caller interrupted agent — agent stopped and adapted',
        at: now,
      })
    }

    if (turn.languageSwitched) {
      nextEvents.push({
        type: 'language_switch',
        detail: `Switched language from ${call.language.toUpperCase()} to ${turn.language.toUpperCase()}`,
        at: now,
      })
    }

    if (turn.meta.isRequirementChange) {
      nextEvents.push({
        type: 'requirement_change',
        detail: turn.extracted.change_note || 'Caller changed property requirement mid-call',
        at: now,
      })
    }

    if (turn.meta.contradictionDetected) {
      nextEvents.push({
        type: 'contradiction',
        detail: `Budget contradiction: ${turn.meta.previousBudgetText} vs ${turn.meta.newBudgetText}`,
        at: now,
      })
    }

    if (turn.meta.isUnrelated) {
      nextEvents.push({
        type: 'unrelated_question',
        detail: 'Caller asked an unrelated question; agent redirected to search',
        at: now,
      })
    }

    nextTranscript.push({
      role: 'agent',
      text: turn.replyText,
      language: turn.language,
      event: eventType === 'silence' ? 'retry' : 'speech',
      at: new Date().toISOString(),
    })

    const langs = Array.from(new Set([...call.languages_used, turn.language])) as LanguageCode[]
    const qualification = qualifyLead(turn.extracted, config)

    const updated: CallRecord = {
      ...call,
      customer_name: turn.extracted.customer_name || call.customer_name,
      language: turn.language,
      languages_used: langs,
      turn_count: call.turn_count + 1,
      transcript: nextTranscript,
      events: nextEvents,
      extracted: turn.extracted,
      qualification,
    }

    saveCall(updated)
    return { call: updated, agentReply: turn.replyText, language: turn.language }
  })

export const endCallFn = createServerFn({ method: 'POST' })
  .validator(
    (d: {
      callId: string
      durationSeconds: number
      audioBase64?: string
      status?: 'completed' | 'failed' | 'abandoned'
    }) => d,
  )
  .handler(async ({ data }) => {
    const user = requireSession()
    const call = getCallById(data.callId)
    if (!call) throw new Error('Call not found.')
    if (user.role !== 'admin' && call.created_by !== user.id) throw new Error('Forbidden.')

    const config = getAgentConfig()
    const now = new Date().toISOString()
    const finalStatus = data.status || 'completed'

    let audioUri = call.audio_uri
    if (data.audioBase64 && data.audioBase64.length > 50) {
      audioUri = savePrivateAudioSample(call.id, data.audioBase64)
    }

    const analysis = finalizeCallAnalysis({
      extracted: call.extracted,
      transcript: call.transcript,
      events: call.events,
      config,
      status: finalStatus,
      languagesUsed: call.languages_used,
    })

    const completedCall: CallRecord = {
      ...call,
      status: finalStatus,
      ended_at: now,
      duration_seconds: Math.max(1, Math.round(data.durationSeconds)),
      audio_uri: audioUri,
      qualification: analysis.qualification,
      outcome: analysis.outcome,
      failure_reason: analysis.failure_reason,
      summary: analysis.summary,
      next_action: analysis.next_action,
      sentiment: analysis.sentiment,
      events: [
        ...call.events,
        {
          type: 'call_ended',
          detail: `Outcome: ${analysis.outcome} (${analysis.qualification.status}, ${analysis.qualification.score}%)`,
          at: now,
        },
      ],
    }

    saveCall(completedCall)

    // Update or create Customer with carried-over memory
    if (completedCall.customer_id) {
      const existing = getCustomerById(completedCall.customer_id)
      if (existing) {
        const openQuestions: string[] = []
        if (!completedCall.extracted.location) openQuestions.push('Preferred locality not yet confirmed')
        if (!completedCall.extracted.budget_amount) openQuestions.push('Budget range not yet confirmed')
        if (!completedCall.extracted.preferred_callback_time) openQuestions.push('Callback or site visit time pending')

        saveCustomer({
          ...existing,
          name: completedCall.extracted.customer_name || existing.name,
          language_preference: completedCall.language,
          requirement: completedCall.extracted.requirement || existing.requirement,
          budget_amount: completedCall.extracted.budget_amount ?? existing.budget_amount,
          budget_text: completedCall.extracted.budget_text || existing.budget_text,
          interest_level: completedCall.extracted.interest_level,
          preferred_callback_time:
            completedCall.extracted.preferred_callback_time || existing.preferred_callback_time,
          status: completedCall.qualification.status,
          last_outcome: completedCall.outcome,
          call_count: existing.call_count + 1,
          memory_summary: completedCall.summary,
          open_questions: openQuestions,
          last_contact: now,
        })
      }
    }

    return {
      call: completedCall,
      signedAudioUrl: audioUri ? createSignedRecordingUrl(audioUri) : '',
    }
  })

export const listScenariosFn = createServerFn({ method: 'GET' }).handler(async () => {
  requireSession()
  return listScenarios()
})

export const listScenarioRunsFn = createServerFn({ method: 'GET' }).handler(async () => {
  const user = requireSession()
  return listScenarioRuns(user.id, user.role)
})

async function executeSingleScenario(scenarioId: string, user: UserSession): Promise<ScenarioRunRecord> {
  const scenario = getScenarioById(scenarioId)
  if (!scenario) throw new Error('Scenario not found.')

  const config = getAgentConfig()
  const startedAt = new Date().toISOString()

  let extracted = emptyExtractedData(null)
  extracted.customer_name = scenario.persona_name

  const transcript: TranscriptEntry[] = [
    {
      role: 'agent',
      text:
        scenario.direction === 'outbound'
          ? config.outbound_opening
          : config.greeting,
      language: scenario.language,
      event: 'speech',
      at: startedAt,
    },
  ]
  const events: CallEvent[] = [
    {
      type: 'scenario_started',
      detail: `Running scenario "${scenario.title}"`,
      at: startedAt,
    },
  ]

  let currentLang: LanguageCode = scenario.language
  const languagesUsed = new Set<LanguageCode>([scenario.language])
  let interruptionCount = 0
  let silenceCount = 0
  let retryCount = 0

  for (const t of scenario.turns) {
    const turnAt = new Date().toISOString()
    const res = await generateAgentTurn({
      callerText: t.text,
      event: t.event,
      requestedLanguage: t.language,
      currentLanguage: currentLang,
      extracted,
      config,
      transcript,
    })

    if (t.event === 'silence') {
      silenceCount += 1
      retryCount += 1
      transcript.push({
        role: 'system',
        text: `Silence detected — retry #${retryCount}`,
        language: res.language,
        event: 'silence',
        at: turnAt,
      })
    } else {
      transcript.push({
        role: 'caller',
        text: t.text,
        language: res.language,
        event: t.event,
        at: turnAt,
      })
    }

    if (t.event === 'interruption') {
      interruptionCount += 1
      events.push({ type: 'interruption', detail: 'Caller barged in', at: turnAt })
    }
    if (res.languageSwitched) {
      events.push({
        type: 'language_switch',
        detail: `${currentLang.toUpperCase()} -> ${res.language.toUpperCase()}`,
        at: turnAt,
      })
    }
    if (res.meta.isRequirementChange) {
      events.push({ type: 'requirement_change', detail: res.extracted.change_note, at: turnAt })
    }
    if (res.meta.contradictionDetected) {
      events.push({
        type: 'contradiction',
        detail: `Contradictory budget ${res.meta.previousBudgetText} vs ${res.meta.newBudgetText}`,
        at: turnAt,
      })
    }

    currentLang = res.language
    languagesUsed.add(res.language)
    extracted = res.extracted

    transcript.push({
      role: 'agent',
      text: res.replyText,
      language: res.language,
      event: t.event === 'silence' ? 'retry' : 'speech',
      at: new Date().toISOString(),
    })
  }

  const finishedAt = new Date().toISOString()
  const analysis = finalizeCallAnalysis({
    extracted,
    transcript,
    events,
    config,
    status: 'completed',
    languagesUsed: Array.from(languagesUsed),
  })

  const callId = `call-${crypto.randomUUID()}`
  const call: CallRecord = {
    id: callId,
    created_by: user.id,
    customer_id: null,
    customer_name: extracted.customer_name || scenario.persona_name,
    phone: scenario.persona_phone,
    direction: scenario.direction,
    mode: 'simulation',
    status: 'completed',
    language: currentLang,
    languages_used: Array.from(languagesUsed),
    started_at: startedAt,
    ended_at: finishedAt,
    duration_seconds: Math.max(18, scenario.turns.length * 14),
    turn_count: scenario.turns.length + 1,
    interruption_count: interruptionCount,
    retry_count: retryCount,
    silence_count: silenceCount,
    transcript,
    events,
    extracted,
    qualification: analysis.qualification,
    outcome: analysis.outcome,
    failure_reason: analysis.failure_reason,
    summary: analysis.summary,
    next_action: analysis.next_action,
    sentiment: analysis.sentiment,
    audio_uri: '',
    scenario_id: scenario.id,
    scenario_title: scenario.title,
  }

  saveCall(call)

  const checkEval = evaluateScenarioChecks(scenario.checks, call)
  const run: ScenarioRunRecord = {
    id: `run-${crypto.randomUUID()}`,
    created_by: user.id,
    scenario_id: scenario.id,
    scenario_title: scenario.title,
    call_id: call.id,
    status: checkEval.status,
    score: checkEval.score,
    checks: checkEval.results,
    notes: `Evaluated ${checkEval.results.filter((c) => c.passed).length}/${checkEval.results.length} checks against real agent loop.`,
    started_at: startedAt,
    finished_at: finishedAt,
  }

  return saveScenarioRun(run)
}

export const runScenarioFn = createServerFn({ method: 'POST' })
  .validator((d: { scenarioId: string }) => d)
  .handler(async ({ data }) => {
    const user = requireSession()
    return executeSingleScenario(data.scenarioId, user)
  })

export const runAllScenariosFn = createServerFn({ method: 'POST' }).handler(async () => {
  const user = requireSession()
  const scenarios = listScenarios()
  const runs: ScenarioRunRecord[] = []
  for (const s of scenarios) {
    runs.push(await executeSingleScenario(s.id, user))
  }
  return runs
})

export const askAgentToolFn = createServerFn({ method: 'POST' })
  .validator((d: { tool: 'lookup_customer' | 'read_agent_config'; query: string }) => d)
  .handler(async ({ data }) => {
    const user = requireSession()
    return {
      answer: runAgentTool(data.tool, data.query, user.id, user.role),
    }
  })
