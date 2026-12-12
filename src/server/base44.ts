import { createClient } from '@base44/sdk'

let cachedClient: ReturnType<typeof createClient> | null = null

export function isBase44Configured(): boolean {
  return Boolean(process.env.BASE44_APP_ID && process.env.BASE44_SERVICE_TOKEN)
}

export function getBase44Client() {
  if (!isBase44Configured()) return null
  if (!cachedClient) {
    cachedClient = createClient({
      appId: process.env.BASE44_APP_ID!,
      serviceToken: process.env.BASE44_SERVICE_TOKEN!,
    })
  }
  return cachedClient
}

export async function syncEntityToBase44(
  entityName: 'AgentConfig' | 'Call' | 'Customer' | 'Scenario' | 'ScenarioRun',
  record: Record<string, unknown>,
) {
  const client = getBase44Client()
  if (!client) return
  try {
    const entities = (client as unknown as { entities: Record<string, any> }).entities
    const repo = entities?.[entityName]
    if (!repo) return
    if (typeof repo.update === 'function' && record.id) {
      await repo.update(String(record.id), record).catch(async () => {
        if (typeof repo.create === 'function') {
          await repo.create(record)
        }
      })
    }
  } catch {
    // Non-fatal: local SQLite remains authoritative when Base44 is unreachable
  }
}
