import * as React from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react'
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
} from '~/components/ui'
import type {
  CallDirection,
  CallRecord,
  CustomerRecord,
  LanguageCode,
  TranscriptEvent,
} from '~/lib/types'
import { formatBudget, formatDuration, LANGUAGE_BCP47, LANGUAGE_LABELS } from '~/lib/utils'
import {
  askAgentToolFn,
  endCallFn,
  getAgentConfigFn,
  listCustomersFn,
  processCallTurnFn,
  startCallFn,
} from '~/server/functions'

export const Route = createFileRoute('/live')({
  loader: async ({ context }) => {
    const [customers, config] = await Promise.all([listCustomersFn(), getAgentConfigFn()])
    return { customers, config, user: context.user! }
  },
  component: LiveConsolePage,
})

function LiveConsolePage() {
  const { customers, config, user } = Route.useLoaderData()
  const navigate = useNavigate()

  // Setup state
  const [selectedCustomerId, setSelectedCustomerId] = React.useState<string>('')
  const [callerName, setCallerName] = React.useState('')
  const [callerPhone, setCallerPhone] = React.useState('+91-9845000111')
  const [direction, setDirection] = React.useState<CallDirection>('inbound')
  const [language, setLanguage] = React.useState<LanguageCode>(config.default_language)

  // Active call state
  const [activeCall, setActiveCall] = React.useState<CallRecord | null>(null)
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0)
  const [muted, setMuted] = React.useState(false)
  const [speakerOn, setSpeakerOn] = React.useState(true)
  const [listening, setListening] = React.useState(false)
  const [manualText, setManualText] = React.useState('')
  const [sending, setSending] = React.useState(false)
  const [webrtcStatus, setWebrtcStatus] = React.useState<'idle' | 'connecting' | 'connected'>('idle')
  const [errorMsg, setErrorMsg] = React.useState('')

  // Tool lookup state
  const [toolQuery, setToolQuery] = React.useState('')
  const [toolAnswer, setToolAnswer] = React.useState('')

  // Refs for WebRTC, MediaRecorder, SpeechRecognition, and Silence Timer
  const pcRef = React.useRef<RTCPeerConnection | null>(null)
  const mediaStreamRef = React.useRef<MediaStream | null>(null)
  const recorderRef = React.useRef<MediaRecorder | null>(null)
  const audioChunksRef = React.useRef<Blob[]>([])
  const recognitionRef = React.useRef<any>(null)
  const silenceTimerRef = React.useRef<number | null>(null)
  const activeCallRef = React.useRef<CallRecord | null>(null)

  React.useEffect(() => {
    activeCallRef.current = activeCall
  }, [activeCall])

  // Call duration timer
  React.useEffect(() => {
    if (!activeCall) return
    const id = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1)
    }, 1000)
    return () => window.clearInterval(id)
  }, [activeCall?.id])

  const speakText = React.useCallback(
    (text: string, lang: LanguageCode) => {
      if (!speakerOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      utter.lang = LANGUAGE_BCP47[lang] || 'en-IN'
      utter.rate = 1.0
      window.speechSynthesis.speak(utter)
    },
    [speakerOn],
  )

  const resetSilenceTimer = React.useCallback(() => {
    if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current)
    if (!activeCallRef.current) return
    silenceTimerRef.current = window.setTimeout(() => {
      if (activeCallRef.current) {
        void handleTurn('', 'silence')
      }
    }, config.silence_timeout_seconds * 1000)
  }, [config.silence_timeout_seconds])

  const stopMediaAndWebRTC = () => {
    if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current)
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {}
      recognitionRef.current = null
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop()
      } catch {}
    }
    if (pcRef.current) {
      pcRef.current.close()
      pcRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      mediaStreamRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setListening(false)
    setWebrtcStatus('idle')
  }

  const startWebRTCAndSpeech = async (lang: LanguageCode) => {
    setWebrtcStatus('connecting')
    try {
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        mediaStreamRef.current = stream

        // Real WebRTC PeerConnection session for local audio transport
        const pc1 = new RTCPeerConnection()
        const pc2 = new RTCPeerConnection()
        pcRef.current = pc1
        pc1.onicecandidate = (e) => e.candidate && pc2.addIceCandidate(e.candidate)
        pc2.onicecandidate = (e) => e.candidate && pc1.addIceCandidate(e.candidate)
        stream.getTracks().forEach((track) => pc1.addTrack(track, stream))
        const offer = await pc1.createOffer()
        await pc1.setLocalDescription(offer)
        await pc2.setRemoteDescription(offer)
        const answer = await pc2.createAnswer()
        await pc2.setLocalDescription(answer)
        await pc1.setRemoteDescription(answer)

        // Private audio sample recorder
        audioChunksRef.current = []
        const recorder = new MediaRecorder(stream)
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) audioChunksRef.current.push(e.data)
        }
        recorder.start(500)
        recorderRef.current = recorder
        setWebrtcStatus('connected')
      }
    } catch {
      // Microphone permission denied or unavailable; text/manual turn still works seamlessly
      setWebrtcStatus('idle')
    }

    // Browser Web Speech API STT
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (SpeechRec) {
      const rec = new SpeechRec()
      rec.continuous = true
      rec.interimResults = false
      rec.lang = LANGUAGE_BCP47[lang] || 'en-IN'
      rec.onresult = (event: any) => {
        const last = event.results[event.results.length - 1]
        if (last?.isFinal) {
          const transcript = String(last[0]?.transcript || '').trim()
          if (transcript) {
            const isSpeaking = window.speechSynthesis?.speaking
            if (isSpeaking) window.speechSynthesis.cancel()
            void handleTurn(transcript, isSpeaking ? 'interruption' : 'speech')
          }
        }
      }
      rec.onend = () => {
        if (activeCallRef.current && !muted) {
          try {
            rec.start()
          } catch {}
        }
      }
      try {
        rec.start()
        recognitionRef.current = rec
        setListening(true)
      } catch {
        setListening(false)
      }
    }
  }

  const handleStartCall = async () => {
    setErrorMsg('')
    try {
      const selected = customers.find((c: CustomerRecord) => c.id === selectedCustomerId)
      const res = await startCallFn({
        data: {
          customerId: selected?.id || undefined,
          customerName: selected?.name || callerName || 'New Caller',
          phone: selected?.phone || callerPhone,
          direction,
          mode: 'voice',
          language,
        },
      })
      setActiveCall(res.call)
      setElapsedSeconds(0)
      const firstLine = res.call.transcript[0]?.text || config.greeting
      speakText(firstLine, res.call.language)
      await startWebRTCAndSpeech(res.call.language)
      resetSilenceTimer()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start call')
    }
  }

  const handleTurn = async (text: string, event: TranscriptEvent = 'speech') => {
    const current = activeCallRef.current
    if (!current || sending) return
    if (event === 'interruption' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSending(true)
    try {
      const res = await processCallTurnFn({
        data: {
          callId: current.id,
          text,
          event,
          language,
        },
      })
      setActiveCall(res.call)
      setLanguage(res.language)
      if (recognitionRef.current) {
        recognitionRef.current.lang = LANGUAGE_BCP47[res.language] || 'en-IN'
      }
      speakText(res.agentReply, res.language)
      resetSilenceTimer()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to process turn')
    } finally {
      setSending(false)
    }
  }

  const handleManualSend = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualText.trim()) return
    const text = manualText.trim()
    setManualText('')
    await handleTurn(text, 'speech')
  }

  const handleEndCall = async () => {
    if (!activeCall) return
    setSending(true)
    let audioBase64 = ''
    try {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        await new Promise<void>((resolve) => {
          recorderRef.current!.onstop = () => resolve()
          recorderRef.current!.stop()
        })
      }
      if (audioChunksRef.current.length > 0) {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' })
        audioBase64 = await new Promise<string>((resolve) => {
          const reader = new FileReader()
          reader.onloadend = () => resolve(String(reader.result || ''))
          reader.readAsDataURL(blob)
        })
      }
    } catch {
      // Proceed even if audio capture wasn't active
    }

    stopMediaAndWebRTC()
    try {
      const res = await endCallFn({
        data: {
          callId: activeCall.id,
          durationSeconds: Math.max(1, elapsedSeconds),
          audioBase64,
          status: 'completed',
        },
      })
      setActiveCall(null)
      await navigate({ to: '/calls/$id', params: { id: res.call.id } })
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save call')
    } finally {
      setSending(false)
    }
  }

  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !next
      })
    }
  }

  const handleToolAsk = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!toolQuery.trim()) return
    const res = await askAgentToolFn({ data: { tool: 'lookup_customer', query: toolQuery } })
    setToolAnswer(res.answer)
  }

  return (
    <AppShell user={user} businessName={config.business_name}>
      <div className="space-y-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SectionLabel>WebRTC Voice Session</SectionLabel>
            <h1 className="font-heading text-2xl font-bold tracking-tight">Live Voice Console</h1>
          </div>
          {activeCall && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="teal">
                <Radio className="h-3 w-3 animate-pulse" />
                Live · {formatDuration(elapsedSeconds)}
              </Badge>
              <Badge variant={webrtcStatus === 'connected' ? 'success' : 'outline'}>
                WebRTC: {webrtcStatus}
              </Badge>
              <Badge variant={listening ? 'success' : 'warning'}>
                STT: {listening ? LANGUAGE_LABELS[language] : 'Manual / Ready'}
              </Badge>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs font-medium text-rose-800">
            {errorMsg}
          </div>
        )}

        {!activeCall ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <SectionLabel>Call Setup</SectionLabel>
                <CardTitle>Start an Inbound or Outbound Call</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Existing Lead (Optional)</label>
                    <Select
                      value={selectedCustomerId}
                      onChange={(e) => {
                        setSelectedCustomerId(e.target.value)
                        const c = customers.find((x) => x.id === e.target.value)
                        if (c) {
                          setCallerName(c.name)
                          setCallerPhone(c.phone)
                          setLanguage(c.language_preference)
                        }
                      }}
                    >
                      <option value="">Create new caller...</option>
                      {customers.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.phone})
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Direction</label>
                    <Select
                      value={direction}
                      onChange={(e) => setDirection(e.target.value as CallDirection)}
                    >
                      <option value="inbound">Inbound Call</option>
                      <option value="outbound">Outbound Follow-Up</option>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Caller Name</label>
                    <Input
                      value={callerName}
                      onChange={(e) => setCallerName(e.target.value)}
                      placeholder="e.g., Rohan Mehta"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Phone Number</label>
                    <Input
                      value={callerPhone}
                      onChange={(e) => setCallerPhone(e.target.value)}
                      placeholder="+91-98450..."
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-medium">Initial Language</label>
                    <Select
                      value={language}
                      onChange={(e) => setLanguage(e.target.value as LanguageCode)}
                    >
                      {config.supported_languages.map((l) => (
                        <option key={l} value={l}>
                          {LANGUAGE_LABELS[l]}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <Button size="lg" onClick={handleStartCall}>
                  <Radio className="h-4 w-4" />
                  Start Voice Session
                </Button>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <SectionLabel>Agent Tool Lookup</SectionLabel>
                <CardTitle>Query Customer Memory</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  Uses the agent&apos;s internal lookup tool to check prior enquiries by name or phone.
                </p>
                <form onSubmit={handleToolAsk} className="flex gap-2">
                  <Input
                    value={toolQuery}
                    onChange={(e) => setToolQuery(e.target.value)}
                    placeholder="Phone or name..."
                  />
                  <Button type="submit" variant="secondary">
                    Check
                  </Button>
                </form>
                {toolAnswer && (
                  <div className="rounded-xl bg-[var(--color-muted)] p-3 text-xs">
                    {toolAnswer}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Transcript & Controls */}
            <Card className="lg:col-span-2 flex flex-col">
              <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--color-border)]">
                <div>
                  <SectionLabel>
                    {activeCall.direction} · {activeCall.customer_name}
                  </SectionLabel>
                  <CardTitle>{activeCall.phone}</CardTitle>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={toggleMute}>
                    {muted ? <MicOff className="h-4 w-4 text-rose-500" /> : <Mic className="h-4 w-4" />}
                    {muted ? 'Muted' : 'Mic On'}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setSpeakerOn((s) => !s)}>
                    {speakerOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
                    {speakerOn ? 'Speaker' : 'Silent'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleTurn('Wait, hold on — let me clarify.', 'interruption')}
                    disabled={sending}
                  >
                    <Zap className="h-3.5 w-3.5" />
                    Interrupt
                  </Button>
                  <Button size="sm" variant="danger" onClick={handleEndCall} disabled={sending}>
                    <PhoneOff className="h-4 w-4" />
                    End Call
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="flex-1 flex flex-col justify-between gap-4 pt-4">
                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                  {activeCall.transcript.map((t, i) => (
                    <div
                      key={i}
                      className={`flex flex-col ${
                        t.role === 'caller'
                          ? 'items-end'
                          : t.role === 'system'
                            ? 'items-center'
                            : 'items-start'
                      }`}
                    >
                      {t.role === 'system' ? (
                        <Badge variant="warning" className="text-[11px]">
                          {t.text}
                        </Badge>
                      ) : (
                        <div
                          className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
                            t.role === 'caller'
                              ? 'bg-[#06B6D4] text-white'
                              : 'bg-[var(--color-muted)] text-[var(--color-foreground)] border border-[var(--color-border)]'
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-1.5 text-[10px] uppercase tracking-wider opacity-80">
                            <span>{t.role === 'agent' ? config.agent_name : activeCall.customer_name}</span>
                            <span>·</span>
                            <span>{t.language}</span>
                            {t.event !== 'speech' && <span>· {t.event.replace(/_/g, ' ')}</span>}
                          </div>
                          <div>{t.text}</div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleManualSend} className="flex flex-col gap-2 sm:flex-row border-t border-[var(--color-border)] pt-3">
                  <Input
                    value={manualText}
                    onChange={(e) => setManualText(e.target.value)}
                    placeholder="Speak into mic or type a caller turn (English, हिंदी, தமிழ், తెలుగు)..."
                    disabled={sending}
                  />
                  <div className="flex gap-2">
                    <Button type="submit" disabled={sending || !manualText.trim()}>
                      <Send className="h-4 w-4" />
                      Send
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => handleTurn('', 'silence')}
                      disabled={sending}
                    >
                      Silence
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Live "Analyse So Far" Panel */}
            <Card>
              <CardHeader>
                <SectionLabel className="flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-[#06B6D4]" /> Real-Time Intelligence
                </SectionLabel>
                <CardTitle>Analyse So Far</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl bg-[var(--color-muted)] p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium">Qualification Score</span>
                    <Badge
                      variant={
                        activeCall.qualification.status === 'qualified'
                          ? 'success'
                          : activeCall.qualification.status === 'borderline'
                            ? 'warning'
                            : 'danger'
                      }
                    >
                      {activeCall.qualification.status.replace(/_/g, ' ')} · {activeCall.qualification.score}%
                    </Badge>
                  </div>
                  <div className="mt-2 h-2 rounded-full bg-white/60 dark:bg-black/20 overflow-hidden">
                    <div
                      className="h-full bg-[#06B6D4] transition-all"
                      style={{ width: `${activeCall.qualification.score}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-muted-foreground)]">Name</span>
                    <span className="font-medium">{activeCall.extracted.customer_name || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-muted-foreground)]">Requirement</span>
                    <span className="font-medium">{activeCall.extracted.requirement || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-muted-foreground)]">Location</span>
                    <span className="font-medium">{activeCall.extracted.location || '—'}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-muted-foreground)]">Budget</span>
                    <span className="font-medium">
                      {formatBudget(activeCall.extracted.budget_amount, activeCall.extracted.budget_text)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-muted-foreground)]">Interest</span>
                    <span className="font-medium capitalize">{activeCall.extracted.interest_level}</span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-[var(--color-border)]">
                    <span className="text-[var(--color-muted-foreground)]">Callback / Visit</span>
                    <span className="font-medium">{activeCall.extracted.preferred_callback_time || '—'}</span>
                  </div>
                </div>

                {activeCall.extracted.requirement_changed && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <strong>Requirement Updated:</strong> {activeCall.extracted.change_note}
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                    Rule Checks
                  </div>
                  {activeCall.qualification.passed.map((p) => (
                    <div key={p} className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {p}
                    </div>
                  ))}
                  {activeCall.qualification.failed.map((f) => (
                    <div key={f} className="flex items-center gap-1.5 text-xs text-rose-700 dark:text-rose-300">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {f}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  )
}
