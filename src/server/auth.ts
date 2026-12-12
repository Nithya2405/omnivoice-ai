import crypto from 'node:crypto'
import type { UserRole, UserSession } from '../lib/types'
import { getDb, hashPassword, verifyPassword } from './db.ts'

export const SESSION_COOKIE_NAME = 'omnivoice_session'
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7 // 7 days

function getSecret(): string {
  return process.env.OMNIVOICE_SESSION_SECRET || 'omnivoice-dev-local-secret-change-in-prod'
}

export function signSessionToken(user: UserSession): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...user,
      exp: Date.now() + SESSION_TTL_MS,
    }),
  ).toString('base64url')
  const sig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

export function verifySessionToken(token: string | undefined | null): UserSession | null {
  if (!token) return null
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(payload).digest('base64url')
  if (sig.length !== expectedSig.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as UserSession & {
      exp: number
    }
    if (!parsed.exp || Date.now() > parsed.exp) return null
    return {
      id: parsed.id,
      email: parsed.email,
      name: parsed.name,
      role: parsed.role,
      provider: parsed.provider,
    }
  } catch {
    return null
  }
}

export function parseCookieHeader(cookieHeader: string | null | undefined): Record<string, string> {
  if (!cookieHeader) return {}
  const out: Record<string, string> = {}
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=')
    if (idx === -1) continue
    const k = part.slice(0, idx).trim()
    const v = decodeURIComponent(part.slice(idx + 1).trim())
    out[k] = v
  }
  return out
}

export function authenticateWithPassword(email: string, password: string): UserSession | null {
  const db = getDb()
  const row = db
    .prepare('SELECT id, email, name, role, provider, password_hash FROM users WHERE lower(email) = lower(?)')
    .get(email.trim()) as
    | {
        id: string
        email: string
        name: string
        role: UserRole
        provider: 'password' | 'google' | 'base44'
        password_hash: string | null
      }
    | undefined
  if (!row || !row.password_hash) return null
  if (!verifyPassword(password, row.password_hash)) return null
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    provider: row.provider,
  }
}

export function registerWithPassword(email: string, password: string, name: string): UserSession {
  const db = getDb()
  const existing = db
    .prepare('SELECT id FROM users WHERE lower(email) = lower(?)')
    .get(email.trim()) as { id: string } | undefined
  if (existing) {
    throw new Error('An account with this email already exists.')
  }
  const id = `usr-${crypto.randomUUID()}`
  const now = new Date().toISOString()
  db.prepare(
    'INSERT INTO users (id, email, name, role, provider, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, email.trim().toLowerCase(), name.trim() || email.split('@')[0], 'agent', 'password', hashPassword(password), now)

  return {
    id,
    email: email.trim().toLowerCase(),
    name: name.trim() || email.split('@')[0],
    role: 'agent',
    provider: 'password',
  }
}

export function upsertGoogleUser(email: string, name: string): UserSession {
  const db = getDb()
  const existing = db
    .prepare('SELECT id, email, name, role FROM users WHERE lower(email) = lower(?)')
    .get(email.trim()) as { id: string; email: string; name: string; role: UserRole } | undefined
  if (existing) {
    return {
      id: existing.id,
      email: existing.email,
      name: existing.name,
      role: existing.role,
      provider: 'google',
    }
  }
  const id = `usr-${crypto.randomUUID()}`
  const now = new Date().toISOString()
  db.prepare(
    'INSERT INTO users (id, email, name, role, provider, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, email.trim().toLowerCase(), name.trim() || email.split('@')[0], 'agent', 'google', null, now)
  return {
    id,
    email: email.trim().toLowerCase(),
    name: name.trim() || email.split('@')[0],
    role: 'agent',
    provider: 'google',
  }
}
