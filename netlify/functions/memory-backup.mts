import type { Config } from '@netlify/functions'
import { getUser, verifyRequestOrigin } from '@netlify/identity'
import { eq } from 'drizzle-orm'
import { db } from '../../db/index'
import { memoryBackups } from '../../db/schema'
import { BACKUP_TYPE, MAX_CLOUD_BACKUP_BYTES, parseEncryptedBackup } from '../../src/backupFormat'

export const config: Config = { path: '/api/memory-backup' }

function reply(status: number, body: string | null = null, type = 'text/plain; charset=utf-8') {
  return new Response(body, { status, headers: {
    'Cache-Control': 'private, no-store',
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    ...(status === 405 ? { Allow: 'GET, PUT, DELETE' } : {}),
  } })
}

export default async function handleBackup(request: Request) {
  const { method } = request
  if (method !== 'GET' && method !== 'PUT' && method !== 'DELETE') return reply(405)
  if (method !== 'GET') {
    try {
      verifyRequestOrigin(request)
    } catch {
      return reply(403)
    }
  }

  const user = await getUser()
  if (!user?.id || !user.confirmedAt) return reply(401)

  const owner = eq(memoryBackups.ownerId, user.id)
  try {
    if (method === 'GET') {
      const [record] = await db.select({ encryptedBackup: memoryBackups.encryptedBackup })
        .from(memoryBackups).where(owner).limit(1)
      return record ? reply(200, record.encryptedBackup, BACKUP_TYPE) : reply(404)
    }

    if (method === 'DELETE') {
      await db.delete(memoryBackups).where(owner)
      return reply(204)
    }

    if (request.headers.get('Content-Type') !== BACKUP_TYPE) return reply(415)
    if (Number(request.headers.get('Content-Length')) > MAX_CLOUD_BACKUP_BYTES) return reply(413)
    const bytes = await request.arrayBuffer()
    if (bytes.byteLength > MAX_CLOUD_BACKUP_BYTES) return reply(413)

    let encryptedBackup: string
    try {
      encryptedBackup = JSON.stringify(parseEncryptedBackup(new TextDecoder().decode(bytes)))
    } catch {
      return reply(400)
    }
    const updatedAt = new Date()
    await db.insert(memoryBackups).values({ ownerId: user.id, encryptedBackup, updatedAt })
      .onConflictDoUpdate({ target: memoryBackups.ownerId, set: { encryptedBackup, updatedAt } })
    return reply(204)
  } catch {
    return reply(503)
  }
}
