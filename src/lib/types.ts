export type LanguageCode = 'en' | 'hi' | 'ta' | 'te'
export type CallDirection = 'inbound' | 'outbound'
export type CallMode = 'voice' | 'simulation'
export type CallStatus = 'in_progress' | 'completed' | 'failed' | 'abandoned'
export type InterestLevel = 'high' | 'medium' | 'low' | 'unknown'
export type LeadStatus = 'new' | 'qualified' | 'borderline' | 'not_qualified'
export type CallOutcome =
  | 'site_visit_booked'
  | 'callback_scheduled'
  | 'needs_follow_up'
  | 'wrong_number'
export type Sentiment = 'positive' | 'neutral' | 'negative'
export type UserRole = 'admin' | 'agent'

export interface UserSession {
  id: string
  email: string
  name: string
  role: UserRole
  provider: 'password' | 'google' | 'base44'
}

export type RuleOperator =
  | 'is_not_empty'
  | 'is_at_least'
  | 'is_at_most'
  | 'equals'
  | 'is_one_of'
  | 'contains'

export interface QualificationRule {
  id: string
  label: string
  field: string
  operator: RuleOperator
  value: string
  weight: number
  required: boolean
}

export interface AgentConfig {
  id: string
  business_name: string
  agent_name: string
  offer_summary: string
  persona: string
  default_language: LanguageCode
  supported_languages: LanguageCode[]
  greeting: string
  outbound_opening: string
  qualified_threshold: number
  borderline_threshold: number
  silence_timeout_seconds: number
  max_retries: number
  rules: QualificationRule[]
  updated_at?: string
}

export type TranscriptEvent =
  | 'speech'
  | 'interruption'
  | 'silence'
  | 'retry'
  | 'language_switch'
  | 'requirement_change'
  | 'contradiction'
  | 'unrelated_question'
  | 'system'

export interface TranscriptEntry {
  role: 'agent' | 'caller' | 'system'
  text: string
  language: LanguageCode
  event: TranscriptEvent
  at: string
}

export interface CallEvent {
  type: string
  detail: string
  at: string
}

export interface ExtractedLeadData {
  customer_name: string
  requirement: string
  property_type: string
  location: string
  budget_amount: number | null
  budget_text: string
  interest_level: InterestLevel
  preferred_callback_time: string
  objections: string[]
  requirement_changed: boolean
  change_note: string
  unrelated_questions: string[]
}

export interface QualificationResult {
  status: 'qualified' | 'borderline' | 'not_qualified'
  score: number
  passed: string[]
  failed: string[]
  reasons: string[]
}

export interface CallRecord {
  id: string
  created_by: string
  customer_id: string | null
  customer_name: string
  phone: string
  direction: CallDirection
  mode: CallMode
  status: CallStatus
  language: LanguageCode
  languages_used: LanguageCode[]
  started_at: string
  ended_at: string | null
  duration_seconds: number
  turn_count: number
  interruption_count: number
  retry_count: number
  silence_count: number
  transcript: TranscriptEntry[]
  events: CallEvent[]
  extracted: ExtractedLeadData
  qualification: QualificationResult
  outcome: CallOutcome | ''
  failure_reason: string
  summary: string
  next_action: string
  sentiment: Sentiment
  audio_uri: string
  scenario_id: string | null
  scenario_title: string | null
}

export interface CustomerRecord {
  id: string
  created_by: string
  name: string
  phone: string
  language_preference: LanguageCode
  requirement: string
  budget_amount: number | null
  budget_text: string
  interest_level: InterestLevel
  preferred_callback_time: string
  status: LeadStatus
  source: string
  last_outcome: string
  call_count: number
  memory_summary: string
  open_questions: string[]
  last_contact: string
}

export interface ScenarioTurn {
  text: string
  language: LanguageCode
  event: TranscriptEvent
}

export interface ScenarioCheck {
  label: string
  kind:
    | 'outcome_equals'
    | 'qualification_equals'
    | 'field_not_empty'
    | 'field_contains'
    | 'language_used'
    | 'languages_min_count'
    | 'min_interruptions'
    | 'min_silence'
    | 'min_retries'
    | 'flag_true'
    | 'agent_mentions'
  target: string
  expected: string
}

export interface ScenarioRecord {
  id: string
  title: string
  description: string
  category: string
  difficulty: 'easy' | 'medium' | 'hard'
  language: LanguageCode
  direction: CallDirection
  persona_name: string
  persona_phone: string
  opening_line: string
  turns: ScenarioTurn[]
  expected_outcome: CallOutcome
  must_capture: string[]
  checks: ScenarioCheck[]
}

export interface ScenarioRunCheck {
  label: string
  passed: boolean
  detail: string
}

export interface ScenarioRunRecord {
  id: string
  created_by: string
  scenario_id: string
  scenario_title: string
  call_id: string
  status: 'running' | 'passed' | 'failed'
  score: number
  checks: ScenarioRunCheck[]
  notes: string
  started_at: string
  finished_at: string | null
}
