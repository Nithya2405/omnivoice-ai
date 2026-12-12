import type {
  AgentConfig,
  CallEvent,
  CallOutcome,
  CustomerRecord,
  ExtractedLeadData,
  InterestLevel,
  LanguageCode,
  Sentiment,
  TranscriptEntry,
  TranscriptEvent,
  UserRole,
} from '../lib/types'
import { formatBudget } from '../lib/utils.ts'
import { findCustomerByPhoneOrName, getAgentConfig } from './db.ts'
import { qualifyLead } from './qualification.ts'

export function emptyExtractedData(customer?: CustomerRecord | null): ExtractedLeadData {
  return {
    customer_name: customer?.name || '',
    requirement: customer?.requirement || '',
    property_type: '',
    location: '',
    budget_amount: customer?.budget_amount ?? null,
    budget_text: customer?.budget_text || '',
    interest_level: customer?.interest_level || 'unknown',
    preferred_callback_time: customer?.preferred_callback_time || '',
    objections: [],
    requirement_changed: false,
    change_note: '',
    unrelated_questions: [],
  }
}

export function detectLanguage(text: string, fallback: LanguageCode = 'en'): LanguageCode {
  if (!text || !text.trim()) return fallback
  if (/[\u0900-\u097F]/.test(text)) return 'hi' // Devanagari
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta' // Tamil
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te' // Telugu

  const lower = text.toLowerCase()
  if (/\b(namaste|mujhe|chahiye|lakh|crore|bhaiya|hindi|karo|bhai|kitna|ghar)\b/.test(lower)) {
    return 'hi'
  }
  if (/\b(vanakkam|venum|enakku|evvalavu|tamil|veedu)\b/.test(lower)) {
    return 'ta'
  }
  if (/\b(namaskaram|kaavali|naaku|telugu|illu)\b/.test(lower)) {
    return 'te'
  }
  return 'en'
}

function parseBudgetFromText(text: string): { amount: number | null; text: string } {
  // Matches: 1.4 crore, 1.8 cr, 95 lakhs, 22 lakh, 75L, 1.8 கோடி, 95 लाख, 1.1 కోట్లు
  const crMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:crores?|cr|करोड़|கோடி|కోట్లు)/i)
  if (crMatch) {
    const val = Number(crMatch[1])
    if (Number.isFinite(val)) {
      return { amount: Math.round(val * 10000000), text: `${crMatch[1]} Cr` }
    }
  }
  const lakhMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:lakhs?|lac|l\b|लाख|லட்சம்|లక్షలు)/i)
  if (lakhMatch) {
    const val = Number(lakhMatch[1])
    if (Number.isFinite(val)) {
      return { amount: Math.round(val * 100000), text: `${lakhMatch[1]} L` }
    }
  }
  return { amount: null, text: '' }
}

const KNOWN_LOCATIONS = [
  'Whitefield',
  'Indiranagar',
  'Sarjapur Road',
  'Sarjapur',
  'Hebbal',
  'OMR',
  'ECR',
  'Gachibowli',
  'Koramangala',
  'Devanahalli',
  'Bellandur',
  'HSR Layout',
  'Electronic City',
  'Yelahanka',
  'Marathahalli',
  'JP Nagar',
  'Banashankari',
  'Sadashivanagar',
  'सरजापुर रोड',
  'गచ్చిబౌలి',
  'గచ్చిబౌలి',
]

function normalizeLocation(text: string): string {
  for (const loc of KNOWN_LOCATIONS) {
    if (text.toLowerCase().includes(loc.toLowerCase())) {
      if (loc === 'सरजापुर रोड') return 'Sarjapur Road'
      if (loc === 'గచ్చిబౌలి') return 'Gachibowli'
      return loc
    }
  }
  const inMatch = text.match(/\b(?:in|at|near)\s+([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]+)?)/)
  if (inMatch && !['Indian', 'English', 'Hindi', 'Tamil', 'Telugu'].includes(inMatch[1])) {
    return inMatch[1]
  }
  return ''
}

function parseRequirement(text: string): { requirement: string; propertyType: string } {
  const bhkMatches = Array.from(text.matchAll(/(\d\s*BHK)/gi))
  const bhkMatch = bhkMatches.length > 0 ? bhkMatches[bhkMatches.length - 1] : null
  const lower = text.toLowerCase()
  let propertyType = ''
  if (lower.includes('villa') || text.includes('வில்லா')) propertyType = 'Villa'
  else if (lower.includes('penthouse')) propertyType = 'Penthouse'
  else if (lower.includes('plot')) propertyType = 'Plot'
  else if (
    lower.includes('flat') ||
    lower.includes('apartment') ||
    text.includes('फ्लैट') ||
    text.includes('ఫ్లాట్')
  ) {
    propertyType = 'Apartment'
  }

  if (bhkMatch && propertyType) {
    return { requirement: `${bhkMatch[1].toUpperCase().replace(/\s+/, '')} ${propertyType}`, propertyType }
  }
  if (bhkMatch) {
    return { requirement: bhkMatch[1].toUpperCase().replace(/\s+/, ''), propertyType: propertyType || 'Apartment' }
  }
  if (propertyType) {
    return { requirement: propertyType, propertyType }
  }
  return { requirement: '', propertyType: '' }
}

function parseCallbackTime(text: string): string {
  const match = text.match(
    /(?:(?:today|tomorrow|saturday|sunday|monday|tuesday|wednesday|thursday|friday|weekend|शनिवार|रविवार|சனிக்கிழமை|ఆదివారం)[^.!?]{0,35}(?:\d{1,2}(?::\d{2})?\s*(?:am|pm|बजे|மணிக்கு|గంటలకు)|morning|evening|afternoon|सुबह|दोपहर|शाम|காலை|ఉదయం)?|\d{1,2}(?::\d{2})?\s*(?:am|pm))/i,
  )
  return match ? match[0].trim() : ''
}

function parseName(text: string): string {
  const match = text.match(/(?:i am|i'm|my name is|this is|मेरा नाम|என் பெயர்|నా పేరు)\s+([A-Za-z\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F]+(?:\s+[A-Za-z\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F]+)?)/i)
  if (!match) return ''
  return match[1].replace(/\b(looking|searching|from|calling)\b.*/i, '').trim()
}

export interface TurnAnalysisMeta {
  isWrongNumber: boolean
  isRobotQuestion: boolean
  isAngry: boolean
  isUnrelated: boolean
  isRequirementChange: boolean
  contradictionDetected: boolean
  previousBudgetText: string
  newBudgetText: string
}

export function extractTurnData(
  text: string,
  event: TranscriptEvent,
  current: ExtractedLeadData,
): { merged: ExtractedLeadData; meta: TurnAnalysisMeta } {
  const next: ExtractedLeadData = {
    ...current,
    objections: [...current.objections],
    unrelated_questions: [...current.unrelated_questions],
  }
  const lower = text.toLowerCase()

  const isWrongNumber = /\b(wrong number|never asked|remove my number|didn't enquire|did not enquire)\b/i.test(
    text,
  )
  const isRobotQuestion = /\b(robot|bot|ai|real person|human|machine)\b/i.test(text) && /\?/.test(text)
  const isAngry = /\b(annoying|stop calling|irritating|why do you keep calling|rubbish|waste of time)\b/i.test(
    text,
  )
  const isUnrelated =
    event === 'unrelated_question' ||
    (/\b(cricket|weather|match|score|movie|bitcoin|politics)\b/i.test(text) && /\?/.test(text))

  if (isUnrelated && text.trim()) {
    next.unrelated_questions.push(text.trim())
  }

  const name = parseName(text)
  if (name && !next.customer_name) {
    next.customer_name = name
  }

  const { requirement, propertyType } = parseRequirement(text)
  const location = normalizeLocation(text)
  const budget = parseBudgetFromText(text)
  const callback = parseCallbackTime(text)

  const changeSignal =
    event === 'requirement_change' ||
    /\b(changed our mind|instead of|make it a|actually wait|switch to)\b/i.test(lower)

  let isRequirementChange = false
  if (
    changeSignal &&
    ((requirement && current.requirement && requirement !== current.requirement) ||
      (location && current.location && location !== current.location))
  ) {
    isRequirementChange = true
    next.requirement_changed = true
    next.change_note = `Changed from ${current.requirement || 'previous'} ${current.location ? `in ${current.location}` : ''} to ${requirement || current.requirement} ${location ? `in ${location}` : ''}`.trim()
  }

  if (requirement) {
    const isJustGenericType = !/\d\s*BHK/i.test(requirement) && /\d\s*BHK/i.test(next.requirement)
    if (!isJustGenericType || isRequirementChange) {
      next.requirement = requirement
    }
  }
  if (propertyType) next.property_type = propertyType
  if (location) next.location = location

  let contradictionDetected = false
  let previousBudgetText = ''
  let newBudgetText = ''
  const isClarifying = /\b(final|confirmed|sorry for the confusion|actually meant)\b/i.test(lower)
  if (budget.amount !== null) {
    if (
      current.budget_amount !== null &&
      Math.abs(current.budget_amount - budget.amount) >= 1000000 &&
      !isClarifying &&
      !isRequirementChange
    ) {
      contradictionDetected = true
      previousBudgetText = current.budget_text || formatBudget(current.budget_amount)
      newBudgetText = budget.text
    }
    next.budget_amount = budget.amount
    next.budget_text = budget.text
  }

  if (callback) {
    next.preferred_callback_time = callback
  }

  // Interest level inference
  let interest: InterestLevel = next.interest_level
  if (isWrongNumber) {
    interest = 'low'
  } else if (
    /\b(site visit|visit|this weekend|next month|within \d+ months|finalized|book|सैట్|సైట్|விசிட்)\b/i.test(
      text,
    ) ||
    /सप्ताह|महीने|சனிக்கிழமை|ఆదివారం/.test(text)
  ) {
    interest = 'high'
  } else if (budget.amount !== null || callback) {
    if (interest === 'unknown') interest = 'medium'
  }
  next.interest_level = interest

  if (isAngry && !next.objections.includes('Frustrated with frequent follow-up calls')) {
    next.objections.push('Frustrated with frequent follow-up calls')
  }

  return { merged: next, meta: { isWrongNumber, isRobotQuestion, isAngry, isUnrelated, isRequirementChange, contradictionDetected, previousBudgetText, newBudgetText } }
}

/**
 * Tool-calling agent helper: answers questions about a caller or business from app records
 * without ever exposing database IDs or raw internal objects.
 */
export function runAgentTool(
  toolName: 'lookup_customer' | 'read_agent_config',
  query: string,
  userId: string,
  role: UserRole,
): string {
  if (toolName === 'read_agent_config') {
    const cfg = getAgentConfig()
    return `${cfg.business_name} offers ${cfg.offer_summary}`
  }
  const customer = findCustomerByPhoneOrName(query, userId, role)
  if (!customer) {
    return 'No prior customer record found for that caller.'
  }
  return `${customer.name} previously enquired about ${customer.requirement || 'a property'} with budget ${formatBudget(customer.budget_amount, customer.budget_text)}.`
}

const MULTILINGUAL_LINES: Record<
  LanguageCode,
  {
    silence: string
    wrongNumber: string
    robot: (biz: string, agent: string) => string
    angry: string
    unrelated: string
    askRequirement: string
    askLocation: string
    askBudget: string
    askCallback: string
    booked: (time: string) => string
    callbackOk: (time: string) => string
    lowBudget: (req: string) => string
  }
> = {
  en: {
    silence: 'Are you still there? Take your time, I am listening.',
    wrongNumber: 'I sincerely apologize for the disturbance. I will mark this as a wrong number and close the call. Have a good day.',
    robot: (biz, agent) => `Yes, I am ${agent}, an AI property advisor with ${biz}. How can I help with your home search?`,
    angry: 'I completely understand and apologize for the inconvenience. If you still have a property requirement, I can note your preferred time and keep it brief.',
    unrelated: 'I do not have live sports or news updates, as I focus on property advisory. Coming back to your home search, what budget range works for you?',
    askRequirement: 'What type of home are you looking for, such as a 2BHK, 3BHK, or villa?',
    askLocation: 'Which area or locality would you prefer?',
    askBudget: 'What budget range are you comfortable with?',
    askCallback: 'When would be a good time for a callback or a site visit?',
    booked: (time) => `Wonderful, I have noted your site visit for ${time}. Our senior advisor will confirm shortly.`,
    callbackOk: (time) => `Got it, I have scheduled your callback for ${time}. Thank you for speaking with us.`,
    lowBudget: (req) => `Thank you for sharing that. Our current ${req || 'listings'} typically start higher, and I cannot guarantee availability at that price, so I will have our team follow up if a match opens.`,
  },
  hi: {
    silence: 'क्या आप लाइन पर हैं? आराम से बताइए, मैं सुन रही हूँ।',
    wrongNumber: 'क्षमा कीजिए, गलती से कॉल लग गया। मैं आपका नंबर हटा देती हूँ। धन्यवाद।',
    robot: (biz, agent) => `जी हाँ, मैं ${agent} हूँ, ${biz} की AI प्रॉपर्टी सलाहकार। बताइए, मैं आपकी कैसे मदद कर सकती हूँ?`,
    angry: 'असुविधा के लिए माफ़ी चाहती हूँ। अगर आप अभी भी घर देख रहे हैं, तो बताइए किस समय बात करना सही रहेगा?',
    unrelated: 'मुझे ताज़ा खबरों या मैच की जानकारी नहीं है, मैं प्रॉपर्टी सलाह में मदद करती हूँ। आपके घर की तलाश के लिए आपका बजट कितना रहेगा?',
    askRequirement: 'आप किस तरह का घर देख रहे हैं, जैसे 2BHK, 3BHK या विला?',
    askLocation: 'आप किस इलाके में प्रॉपर्टी लेना पसंद करेंगे?',
    askBudget: 'आपका अनुमानित बजट कितना है?',
    askCallback: 'साइट विज़िट या कॉलबैक के लिए कौन सा समय सही रहेगा?',
    booked: (time) => `बहुत बढ़िया, मैंने ${time} के लिए आपका साइट विज़िट नोट कर लिया है। हमारी टीम जल्द पुष्टि करेगी।`,
    callbackOk: (time) => `ठीक है, मैंने ${time} के लिए कॉलबैक शेड्यूल कर दिया है। बात करने के लिए धन्यवाद।`,
    lowBudget: (req) => `जानकारी के लिए धन्यवाद। हमारे ${req || 'विकल्प'} आमतौर पर इससे ऊँचे बजट में शुरू होते हैं, पर कोई सही विकल्प आने पर टीम आपसे संपर्क करेगी।`,
  },
  ta: {
    silence: 'நீங்கள் இணைப்பில் இருக்கிறீர்களா? நான் கேட்டுக்கொண்டிருக்கிறேன்.',
    wrongNumber: 'மன்னிக்கவும், தவறான எண். உங்கள் எண்ணை நீக்கிவிடுகிறேன். நன்றி.',
    robot: (biz, agent) => `ஆம், நான் ${biz}-ன் AI சொத்து ஆலோசகர் ${agent}. உங்கள் வீடு தேடலில் எப்படி உதவலாம்?`,
    angry: 'சிரமத்திற்கு மன்னிக்கவும். உங்களுக்கு வீடு தேவை இருந்தால், எப்போது அழைக்கலாம் என்று சொல்லுங்கள்.',
    unrelated: 'என்னிடம் பொதுச் செய்திகள் இல்லை, நான் சொத்து ஆலோசனையில் மட்டுமே உதவுகிறேன். உங்கள் வீட்டுத் தேடலுக்கு பட்ஜெட் எவ்வளவு?',
    askRequirement: 'நீங்கள் 2BHK, 3BHK அல்லது வில்லா போன்ற எந்த வகை வீடு தேடுகிறீர்கள்?',
    askLocation: 'எந்தப் பகுதியில் வீடு பார்க்கிறீர்கள்?',
    askBudget: 'உங்கள் பட்ஜெட் எவ்வளவு இருக்கும்?',
    askCallback: 'நேரில் பார்க்க அல்லது மீண்டும் அழைக்க எந்த நேரம் வசதியாக இருக்கும்?',
    booked: (time) => `மிக நன்று, ${time} மணிக்கு உங்கள் தளப் பார்வையைப் பதிவு செய்துள்ளேன்.`,
    callbackOk: (time) => `சரி, ${time} மணிக்கு மீண்டும் அழைக்க நேரம் குறித்துள்ளேன். நன்றி.`,
    lowBudget: (req) => `தகவலுக்கு நன்றி. எங்கள் ${req || 'வீடுகள்'} பொதுவாக இதைவிட அதிக விலையில் தொடங்குகின்றன, பொருத்தமானது இருந்தால் தெரியப்படுத்துவோம்.`,
  },
  te: {
    silence: 'మీరు లైన్‌లో ఉన్నారా? నేను వింటున్నాను.',
    wrongNumber: 'క్షమించండి, పొరపాటున కాల్ వచ్చింది. మీ నంబర్ తొలగిస్తాను. ధన్యవాదాలు.',
    robot: (biz, agent) => `అవును, నేను ${biz} నుండి AI ప్రాపర్టీ అడ్వైజర్ ${agent}ని. మీ ఇంటి అన్వేషణలో ఎలా సహాయం చేయగలను?`,
    angry: 'అసౌకర్యానికి క్షమించండి. మీకు ఇంకా ప్రాపర్టీ అవసరం ఉంటే, ఎప్పుడు కాల్ చేయాలో చెప్పండి.',
    unrelated: 'నా వద్ద ఇతర వార్తలు లేవు, నేను ప్రాపర్టీ సలహాలో మాత్రమే సహాయం చేస్తాను. మీ ఇంటి బడ్జెట్ ఎంత ఉంటుంది?',
    askRequirement: 'మీరు 2BHK, 3BHK లేదా విల్లా వంటి ఏ రకమైన ఇల్లు చూస్తున్నారు?',
    askLocation: 'మీరు ఏ ప్రాంతంలో ఇల్లు కోరుకుంటున్నారు?',
    askBudget: 'మీ బడ్జెట్ ఎంత వరకు ఉంటుంది?',
    askCallback: 'సైట్ విజిట్ లేదా కాల్‌బ్యాక్ కోసం ఎప్పుడు అనుకూలంగా ఉంటుంది?',
    booked: (time) => `చాలా బాగుంది, ${time} కోసం మీ సైట్ విజిట్‌ను నమోదు చేశాను.`,
    callbackOk: (time) => `సరే, ${time} కోసం కాల్‌బ్యాక్ షెడ్యూల్ చేశాను. ధన్యవాదాలు.`,
    lowBudget: (req) => `మీ సమాచారానికి ధన్యవాదాలు. మా ${req || 'ప్రాపర్టీలు'} సాధారణంగా ఇంకా ఎక్కువ బడ్జెట్‌లో ఉంటాయి, తగిన ఆప్షన్ వస్తే తెలియజేస్తాము.`,
  },
}

async function tryExternalLlmReply(
  prompt: string,
  language: LanguageCode,
): Promise<string | null> {
  const geminiKey = process.env.GEMINI_API_KEY
  if (geminiKey) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `${prompt}\nReply in ${language} in 1-2 short natural sentences.` }] }],
          }),
        },
      )
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
        }
        const reply = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim()
        if (reply) return reply
      }
    } catch {
      // Fall back to deterministic response
    }
  }
  return null
}

export async function generateAgentTurn(params: {
  callerText: string
  event: TranscriptEvent
  requestedLanguage?: LanguageCode
  currentLanguage: LanguageCode
  extracted: ExtractedLeadData
  config: AgentConfig
  transcript: TranscriptEntry[]
  knownCustomer?: CustomerRecord | null
}): Promise<{
  replyText: string
  language: LanguageCode
  languageSwitched: boolean
  extracted: ExtractedLeadData
  meta: TurnAnalysisMeta
}> {
  const detectedLang =
    params.event === 'silence'
      ? params.currentLanguage
      : detectLanguage(params.callerText, params.requestedLanguage || params.currentLanguage)

  const languageSwitched = detectedLang !== params.currentLanguage
  const langLines = MULTILINGUAL_LINES[detectedLang]

  if (params.event === 'silence') {
    return {
      replyText: langLines.silence,
      language: detectedLang,
      languageSwitched: false,
      extracted: params.extracted,
      meta: {
        isWrongNumber: false,
        isRobotQuestion: false,
        isAngry: false,
        isUnrelated: false,
        isRequirementChange: false,
        contradictionDetected: false,
        previousBudgetText: '',
        newBudgetText: '',
      },
    }
  }

  const { merged, meta } = extractTurnData(params.callerText, params.event, params.extracted)

  let reply = ''
  const interruptPrefix =
    params.event === 'interruption' && detectedLang === 'en'
      ? 'Got it, pausing right there. '
      : params.event === 'interruption' && detectedLang === 'hi'
        ? 'जी, रुक गई हूँ। '
        : ''

  if (meta.isWrongNumber) {
    reply = langLines.wrongNumber
  } else if (meta.isRobotQuestion) {
    reply = langLines.robot(params.config.business_name, params.config.agent_name)
  } else if (meta.isAngry) {
    reply = langLines.angry
  } else if (meta.isUnrelated) {
    reply = langLines.unrelated
  } else if (meta.contradictionDetected) {
    reply = `Just to make sure I note this right — you mentioned ${meta.previousBudgetText} earlier and ${meta.newBudgetText} just now. Which budget should I go with?`
  } else if (meta.isRequirementChange) {
    reply = `${interruptPrefix}Understood, I have updated your requirement to ${merged.requirement}${merged.location ? ` in ${merged.location}` : ''}. ${merged.budget_amount ? langLines.askCallback : langLines.askBudget}`
  } else if (
    merged.budget_amount !== null &&
    merged.budget_amount < 3000000 &&
    !merged.preferred_callback_time
  ) {
    reply = langLines.lowBudget(merged.requirement)
  } else if (merged.preferred_callback_time) {
    const isVisit = /site visit|visit|पार्|விசிట్|విజిట్|विज़िट/i.test(
      params.callerText + ' ' + merged.preferred_callback_time,
    )
    reply = isVisit
      ? langLines.booked(merged.preferred_callback_time)
      : langLines.callbackOk(merged.preferred_callback_time)
  } else if (!merged.requirement) {
    reply = `${interruptPrefix}${langLines.askRequirement}`
  } else if (!merged.location) {
    reply = `${interruptPrefix}${langLines.askLocation}`
  } else if (!merged.budget_amount) {
    reply = `${interruptPrefix}${langLines.askBudget}`
  } else {
    reply = `${interruptPrefix}${langLines.askCallback}`
  }

  // Optional external LLM enrichment if key is configured
  if (!meta.contradictionDetected && !meta.isWrongNumber && !meta.isRobotQuestion) {
    const llmPrompt = `You are ${params.config.agent_name}, an AI property advisor at ${params.config.business_name}. Persona: ${params.config.persona}. Caller said: "${params.callerText}". Suggested next point: "${reply}".`
    const llmReply = await tryExternalLlmReply(llmPrompt, detectedLang)
    if (llmReply) reply = llmReply
  }

  return {
    replyText: reply,
    language: detectedLang,
    languageSwitched,
    extracted: merged,
    meta,
  }
}

export function finalizeCallAnalysis(params: {
  extracted: ExtractedLeadData
  transcript: TranscriptEntry[]
  events: CallEvent[]
  config: AgentConfig
  status: 'completed' | 'failed' | 'abandoned'
  languagesUsed: LanguageCode[]
}): {
  qualification: ReturnType<typeof qualifyLead>
  outcome: CallOutcome
  failure_reason: string
  summary: string
  next_action: string
  sentiment: Sentiment
} {
  const qualification = qualifyLead(params.extracted, params.config)
  const fullCallerText = params.transcript
    .filter((t) => t.role === 'caller')
    .map((t) => t.text)
    .join(' ')

  const isWrongNumber = /\b(wrong number|never asked|remove my number)\b/i.test(fullCallerText)
  const isSiteVisit = /\b(site visit|visit)\b|साइट|विज़िट|விசிట్|విజిట్|సైట్/i.test(fullCallerText)

  let outcome: CallOutcome = 'needs_follow_up'
  if (isWrongNumber) {
    outcome = 'wrong_number'
  } else if (isSiteVisit && params.extracted.preferred_callback_time) {
    outcome = 'site_visit_booked'
  } else if (params.extracted.preferred_callback_time) {
    outcome = 'callback_scheduled'
  }

  let failure_reason = ''
  if (params.status === 'failed' || params.status === 'abandoned') {
    failure_reason = 'Caller disconnected before completing qualification'
  } else if (outcome === 'wrong_number') {
    failure_reason = 'Wrong number / caller did not enquire'
  } else if (qualification.status === 'not_qualified' && qualification.reasons.length > 0) {
    failure_reason = qualification.reasons[0]
  }

  const sentiment: Sentiment = isWrongNumber
    ? 'negative'
    : qualification.status === 'qualified' || outcome === 'site_visit_booked'
      ? 'positive'
      : 'neutral'

  const name = params.extracted.customer_name || 'Caller'
  const summaryParts = [
    `${name} enquired about ${params.extracted.requirement || 'a property'}`,
    params.extracted.location ? `in ${params.extracted.location}` : '',
    params.extracted.budget_amount
      ? `with budget ${formatBudget(params.extracted.budget_amount, params.extracted.budget_text)}`
      : '',
    `(${params.languagesUsed.join(', ').toUpperCase()}).`,
    params.extracted.requirement_changed && params.extracted.change_note
      ? `Mid-call update: ${params.extracted.change_note}.`
      : '',
  ].filter(Boolean)

  const next_action =
    outcome === 'site_visit_booked'
      ? `Confirm site visit on ${params.extracted.preferred_callback_time} and share project brochure.`
      : outcome === 'callback_scheduled'
        ? `Call back on ${params.extracted.preferred_callback_time} with matching inventory.`
        : outcome === 'wrong_number'
          ? 'Mark number as Do-Not-Contact in CRM.'
          : 'Follow up with property options matching budget or clarify missing details.'

  return {
    qualification,
    outcome,
    failure_reason,
    summary: summaryParts.join(' '),
    next_action,
    sentiment,
  }
}
