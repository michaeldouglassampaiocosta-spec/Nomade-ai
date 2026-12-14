import type { ChatMessage, MemoryGraph } from './types'
import type { LocalDocument } from './documentMemory'
import { BACKUP_TYPE, parseEncryptedBackup, type EncryptedBackup } from './backupFormat'

export interface BackupPayload {
  graph: MemoryGraph
  messages: ChatMessage[]
  documents: LocalDocument[]
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
  }
  return btoa(binary)
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 310_000, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

function validPayload(value: unknown): value is BackupPayload {
  if (!value || typeof value !== 'object') return false
  const { graph, messages, documents } = value as Partial<BackupPayload>
  if (!Array.isArray(graph?.nodes) || !Array.isArray(graph?.edges) || !Array.isArray(messages) || !Array.isArray(documents)) return false
  const kinds = ['conceito', 'memória', 'raciocínio', 'ferramenta', 'interação']
  const uniqueIds = (items: { id: string }[]) => items.every((item) => item && typeof item.id === 'string' && item.id)
    && new Set(items.map((item) => item.id)).size === items.length
  if (!uniqueIds(graph.nodes) || !uniqueIds(graph.edges) || !uniqueIds(messages) || !uniqueIds(documents)) return false
  const nodeIds = new Set(graph.nodes.map((node) => node.id))
  const validWeight = (weight: number) => Number.isFinite(weight) && weight >= 0 && weight <= 1
  return graph.nodes.every((node) => typeof node.label === 'string' && kinds.includes(node.kind) && validWeight(node.weight) && Number.isFinite(node.createdAt))
    && graph.edges.every((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target) && validWeight(edge.weight))
    && messages.every((message) => (message.role === 'user' || message.role === 'assistant') && typeof message.content === 'string' && Number.isFinite(message.timestamp))
    && documents.every((document) => typeof document.name === 'string' && typeof document.type === 'string'
      && typeof document.content === 'string' && Number.isFinite(document.size) && Number.isFinite(document.createdAt)
      && ['texto', 'PDF', 'OCR'].includes(document.readAs))
}

export async function encryptBackup(payload: BackupPayload, password: string): Promise<Blob> {
  if (!crypto.subtle) throw new Error('A criptografia segura exige HTTPS ou localhost.')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(JSON.stringify(payload)),
  )
  const backup: EncryptedBackup = {
    version: 1,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(ciphertext)),
  }
  return new Blob([JSON.stringify(backup)], { type: BACKUP_TYPE })
}

export async function decryptBackup(file: Blob, password: string): Promise<BackupPayload> {
  if (!crypto.subtle) throw new Error('A criptografia segura exige HTTPS ou localhost.')
  const raw = parseEncryptedBackup(await file.text())
  if (!password) throw new Error('Informe a senha do backup.')

  let payload: unknown
  try {
    const key = await deriveKey(password, fromBase64(raw.salt))
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(raw.iv) },
      key,
      fromBase64(raw.ciphertext),
    )
    payload = JSON.parse(new TextDecoder().decode(plaintext))
  } catch {
    throw new Error('Senha incorreta ou backup danificado.')
  }
  if (!validPayload(payload)) throw new Error('O conteúdo do backup está incompleto ou inválido.')
  return payload
}
