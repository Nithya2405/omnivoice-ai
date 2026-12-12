import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_AGENT_CONFIG, SEEDED_SCENARIOS } from '../src/server/defaults.ts'
import {
  detectLanguage,
  emptyExtractedData,
  extractTurnData,
  finalizeCallAnalysis,
  generateAgentTurn,
} from '../src/server/agentEngine.ts'
import { evaluateScenarioChecks, qualifyLead } from '../src/server/qualification.ts'
import type { CallEvent, CallRecord, LanguageCode, TranscriptEntry } from '../src/lib/types.ts'

test('detectLanguage identifies en, hi, ta, and te', () => {
  assert.equal(detectLanguage('I want a 3BHK in Whitefield'), 'en')
  assert.equal(detectLanguage('मुझे सरजापुर रोड पर फ्लैट चाहिए'), 'hi')
  assert.equal(detectLanguage('எனக்கு OMR பக்கத்தில் வில்லா வேண்டும்'), 'ta')
  assert.equal(detectLanguage('నాకు గచ్చిబౌలిలో ఫ్లాట్ కావాలి'), 'te')
})

test('qualifyLead enforces required rules and thresholds deterministically', () => {
  const lowBudget = emptyExtractedData(null)
  lowBudget.requirement = '2BHK Apartment'
  lowBudget.location = 'Indiranagar'
  lowBudget.budget_amount = 2200000 // 22L < 40L required
  const resLow = qualifyLead(lowBudget, DEFAULT_AGENT_CONFIG)
  assert.equal(resLow.status, 'not_qualified')
  assert.ok(resLow.reasons.some((r) => r.includes('Required rule failed')))

  const hotLead = emptyExtractedData(null)
  hotLead.requirement = '3BHK Apartment'
  hotLead.location = 'Whitefield'
  hotLead.budget_amount = 14000000
  hotLead.interest_level = 'high'
  hotLead.preferred_callback_time = 'Saturday at 11 AM'
  const resHot = qualifyLead(hotLead, DEFAULT_AGENT_CONFIG)
  assert.equal(resHot.status, 'qualified')
  assert.equal(resHot.score, 100)
})

test('extractTurnData handles requirement changes and budget contradictions', () => {
  let state = emptyExtractedData(null)
  state = extractTurnData('I want a 2BHK in Koramangala with 1.2 crore budget.', 'speech', state).merged
  const changeRes = extractTurnData(
    'Actually wait, we changed our mind. Instead of a 2BHK, we want a 4BHK villa in Devanahalli.',
    'requirement_change',
    state,
  )
  assert.equal(changeRes.merged.requirement_changed, true)
  assert.equal(changeRes.merged.requirement, '4BHK Villa')
  assert.equal(changeRes.merged.location, 'Devanahalli')

  const contraRes = extractTurnData('Wait, I can only spend 45 lakhs total.', 'contradiction', state)
  assert.equal(contraRes.meta.contradictionDetected, true)
})

test('all 16 seeded scenarios replay and pass all checks', async () => {
  assert.equal(SEEDED_SCENARIOS.length, 16)

  for (const scenario of SEEDED_SCENARIOS) {
    let extracted = emptyExtractedData(null)
    extracted.customer_name = scenario.persona_name
    let currentLang: LanguageCode = scenario.language
    const langs = new Set<LanguageCode>([scenario.language])
    const transcript: TranscriptEntry[] = []
    const events: CallEvent[] = []
    let interruptions = 0
    let silences = 0
    let retries = 0

    for (const t of scenario.turns) {
      const res = await generateAgentTurn({
        callerText: t.text,
        event: t.event,
        requestedLanguage: t.language,
        currentLanguage: currentLang,
        extracted,
        config: DEFAULT_AGENT_CONFIG,
        transcript,
      })
      if (t.event === 'silence') {
        silences += 1
        retries += 1
      } else {
        transcript.push({ role: 'caller', text: t.text, language: res.language, event: t.event, at: '' })
      }
      if (t.event === 'interruption') interruptions += 1
      currentLang = res.language
      langs.add(res.language)
      extracted = res.extracted
      transcript.push({ role: 'agent', text: res.replyText, language: res.language, event: 'speech', at: '' })
    }

    const analysis = finalizeCallAnalysis({
      extracted,
      transcript,
      events,
      config: DEFAULT_AGENT_CONFIG,
      status: 'completed',
      languagesUsed: Array.from(langs),
    })

    const call: CallRecord = {
      id: 'test-call',
      created_by: 'test',
      customer_id: null,
      customer_name: scenario.persona_name,
      phone: scenario.persona_phone,
      direction: scenario.direction,
      mode: 'simulation',
      status: 'completed',
      language: currentLang,
      languages_used: Array.from(langs),
      started_at: new Date().toISOString(),
      ended_at: new Date().toISOString(),
      duration_seconds: 60,
      turn_count: scenario.turns.length,
      interruption_count: interruptions,
      retry_count: retries,
      silence_count: silences,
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

    const checkEval = evaluateScenarioChecks(scenario.checks, call)
    assert.equal(
      checkEval.status,
      'passed',
      `Scenario "${scenario.title}" failed checks: ${JSON.stringify(checkEval.results)}`,
    )
  }
})
