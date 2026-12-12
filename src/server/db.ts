import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import type {
  AgentConfig,
  CallRecord,
  CustomerRecord,
  ScenarioRecord,
  ScenarioRunRecord,
  UserRole,
} from '../lib/types'
import { DEFAULT_AGENT_CONFIG, SEEDED_SCENARIOS } from './defaults.ts'
import { syncEntityToBase44 } from './base44.ts'

const DATA_DIR = path.resolve(process.cwd(), 'data')
const DB_PATH = path.join(DATA_DIR, 'omnivoice.db')

let dbInstance: DatabaseSync | null = null

export function hashPassword(password: string, salt?: string): string {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex')
  return `${actualSalt}:${derived}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(derived, 'hex'))
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance
  fs.mkdirSync(DATA_DIR, { recursive: true })
  const db = new DatabaseSync(DB_PATH)
  db.exec(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'agent',
      provider TEXT NOT NULL DEFAULT 'password',
      password_hash TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS agent_config (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS customers (
      id TEXT PRIMARY KEY,
      created_by TEXT NOT NULL,
      phone TEXT NOT NULL,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS calls (
      id TEXT PRIMARY KEY,
      created_by TEXT NOT NULL,
      customer_id TEXT,
      started_at TEXT NOT NULL,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scenarios (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS scenario_runs (
      id TEXT PRIMARY KEY,
      created_by TEXT NOT NULL,
      scenario_id TEXT NOT NULL,
      started_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
  `)

  seedInitialData(db)
  dbInstance = db
  return db
}

function seedInitialData(db: DatabaseSync) {
  const userCount = db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }
  if (userCount.c === 0) {
    const now = new Date().toISOString()
    const insertUser = db.prepare(
      'INSERT INTO users (id, email, name, role, provider, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    insertUser.run(
      'usr-admin-1',
      'admin@skylinerealty.ai',
      'Priya Nair (Admin)',
      'admin',
      'password',
      hashPassword('admin123'),
      now,
    )
    insertUser.run(
      'usr-agent-1',
      'agent@skylinerealty.ai',
      'Rahul Verma (Advisor)',
      'agent',
      'password',
      hashPassword('agent123'),
      now,
    )
  }

  const cfgRow = db.prepare('SELECT id FROM agent_config WHERE id = ?').get(DEFAULT_AGENT_CONFIG.id)
  if (!cfgRow) {
    const now = new Date().toISOString()
    db.prepare('INSERT INTO agent_config (id, data, updated_at) VALUES (?, ?, ?)').run(
      DEFAULT_AGENT_CONFIG.id,
      JSON.stringify({ ...DEFAULT_AGENT_CONFIG, updated_at: now }),
      now,
    )
  }

  const upsertScenario = db.prepare(
    'INSERT INTO scenarios (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
  )
  for (const scenario of SEEDED_SCENARIOS) {
    upsertScenario.run(scenario.id, JSON.stringify(scenario))
  }
}

export function getAgentConfig(): AgentConfig {
  const db = getDb()
  const row = db
    .prepare('SELECT data FROM agent_config WHERE id = ?')
    .get(DEFAULT_AGENT_CONFIG.id) as { data: string } | undefined
  if (!row) return DEFAULT_AGENT_CONFIG
  return JSON.parse(row.data) as AgentConfig
}

export function saveAgentConfig(config: AgentConfig): AgentConfig {
  const db = getDb()
  const now = new Date().toISOString()
  const updated: AgentConfig = { ...config, id: DEFAULT_AGENT_CONFIG.id, updated_at: now }
  db.prepare(
    'INSERT INTO agent_config (id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at',
  ).run(updated.id, JSON.stringify(updated), now)
  void syncEntityToBase44('AgentConfig', updated as unknown as Record<string, unknown>)
  return updated
}

export function listCustomers(userId: string, role: UserRole): CustomerRecord[] {
  const db = getDb()
  const rows =
    role === 'admin'
      ? (db.prepare('SELECT data FROM customers ORDER BY updated_at DESC').all() as { data: string }[])
      : (db
          .prepare('SELECT data FROM customers WHERE created_by = ? ORDER BY updated_at DESC')
          .all(userId) as { data: string }[])
  return rows.map((r) => JSON.parse(r.data) as CustomerRecord)
}

export function getCustomerById(id: string): CustomerRecord | null {
  const db = getDb()
  const row = db.prepare('SELECT data FROM customers WHERE id = ?').get(id) as { data: string } | undefined
  return row ? (JSON.parse(row.data) as CustomerRecord) : null
}

export function findCustomerByPhoneOrName(
  query: string,
  userId: string,
  role: UserRole,
): CustomerRecord | null {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return null
  const customers = listCustomers(userId, role)
  return (
    customers.find(
      (c) =>
        c.phone.replace(/\D/g, '') === normalized.replace(/\D/g, '') &&
        normalized.replace(/\D/g, '').length >= 6,
    ) ??
    customers.find((c) => c.name.toLowerCase().includes(normalized)) ??
    null
  )
}

export function saveCustomer(customer: CustomerRecord): CustomerRecord {
  const db = getDb()
  const now = new Date().toISOString()
  db.prepare(
    'INSERT INTO customers (id, created_by, phone, data, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET phone = excluded.phone, data = excluded.data, updated_at = excluded.updated_at',
  ).run(customer.id, customer.created_by, customer.phone, JSON.stringify(customer), now)
  void syncEntityToBase44('Customer', customer as unknown as Record<string, unknown>)
  return customer
}

export function listCalls(userId: string, role: UserRole): CallRecord[] {
  const db = getDb()
  const rows =
    role === 'admin'
      ? (db.prepare('SELECT data FROM calls ORDER BY started_at DESC').all() as { data: string }[])
      : (db
          .prepare('SELECT data FROM calls WHERE created_by = ? ORDER BY started_at DESC')
          .all(userId) as { data: string }[])
  return rows.map((r) => JSON.parse(r.data) as CallRecord)
}

export function getCallById(id: string): CallRecord | null {
  const db = getDb()
  const row = db.prepare('SELECT data FROM calls WHERE id = ?').get(id) as { data: string } | undefined
  return row ? (JSON.parse(row.data) as CallRecord) : null
}

export function saveCall(call: CallRecord): CallRecord {
  const db = getDb()
  db.prepare(
    'INSERT INTO calls (id, created_by, customer_id, started_at, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET customer_id = excluded.customer_id, data = excluded.data',
  ).run(call.id, call.created_by, call.customer_id, call.started_at, JSON.stringify(call))
  void syncEntityToBase44('Call', call as unknown as Record<string, unknown>)
  return call
}

export function listScenarios(): ScenarioRecord[] {
  const db = getDb()
  const rows = db.prepare('SELECT data FROM scenarios ORDER BY id ASC').all() as { data: string }[]
  return rows.map((r) => JSON.parse(r.data) as ScenarioRecord)
}

export function getScenarioById(id: string): ScenarioRecord | null {
  const db = getDb()
  const row = db.prepare('SELECT data FROM scenarios WHERE id = ?').get(id) as { data: string } | undefined
  return row ? (JSON.parse(row.data) as ScenarioRecord) : null
}

export function listScenarioRuns(userId: string, role: UserRole): ScenarioRunRecord[] {
  const db = getDb()
  const rows =
    role === 'admin'
      ? (db.prepare('SELECT data FROM scenario_runs ORDER BY started_at DESC').all() as { data: string }[])
      : (db
          .prepare('SELECT data FROM scenario_runs WHERE created_by = ? ORDER BY started_at DESC')
          .all(userId) as { data: string }[])
  return rows.map((r) => JSON.parse(r.data) as ScenarioRunRecord)
}

export function saveScenarioRun(run: ScenarioRunRecord): ScenarioRunRecord {
  const db = getDb()
  db.prepare(
    'INSERT INTO scenario_runs (id, created_by, scenario_id, started_at, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data',
  ).run(run.id, run.created_by, run.scenario_id, run.started_at, JSON.stringify(run))
  void syncEntityToBase44('ScenarioRun', run as unknown as Record<string, unknown>)
  return run
}
