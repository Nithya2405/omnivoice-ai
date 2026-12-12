import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'

const RECORDINGS_DIR = path.resolve(process.cwd(), 'data', 'recordings')

function getSigningSecret(): string {
  return process.env.OMNIVOICE_SESSION_SECRET || 'omnivoice-dev-local-secret-change-in-prod'
}

export function savePrivateAudioSample(callId: string, base64Audio: string): string {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true })
  const clean = base64Audio.replace(/^data:[^;]+;base64,/, '')
  const buffer = Buffer.from(clean, 'base64')
  const ext = base64Audio.includes('audio/wav') ? 'wav' : 'webm'
  const filename = `${callId}.${ext}`
  const filePath = path.join(RECORDINGS_DIR, filename)
  fs.writeFileSync(filePath, buffer)
  return filename
}

/**
 * Generates a short-lived (default 5-minute) HMAC-signed URL path for private recording playback.
 */
export function createSignedRecordingUrl(audioUri: string, ttlSeconds = 300): string {
  if (!audioUri) return ''
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${audioUri}:${expires}`)
    .digest('base64url')
  return `/api/recordings/${encodeURIComponent(audioUri)}?expires=${expires}&sig=${sig}`
}

export function verifySignedRecordingRequest(
  filename: string,
  expiresStr: string | null,
  sig: string | null,
): string | null {
  if (!filename || !expiresStr || !sig) return null
  const expires = Number(expiresStr)
  if (!Number.isFinite(expires) || Math.floor(Date.now() / 1000) > expires) return null
  const expected = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${filename}:${expires}`)
    .digest('base64url')
  if (sig.length !== expected.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null

  const safeName = path.basename(filename)
  const fullPath = path.join(RECORDINGS_DIR, safeName)
  if (!fs.existsSync(fullPath)) return null
  return fullPath
}
