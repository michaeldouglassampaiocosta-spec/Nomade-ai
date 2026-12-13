import type { ChatMessage, MemoryGraph } from './types'
import type { LocalDocument } from './documentMemory'

export interface BackupPayload {
  graph: MemoryGraph
  messages: ChatMessage[]
  documents: LocalDocument[]
}

interface EncryptedBackup {
  version: 1
  salt: string
  iv: string
  ciphertext: string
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
  return new Blob([JSON.stringify(backup)], { type: 'application/vnd.nomade.backup+json' })
}

export async function decryptBackup(file: File, password: string): Promise<BackupPayload> {
  if (!crypto.subtle) throw new Error('A criptografia segura exige HTTPS ou localhost.')
  const raw = JSON.parse(await file.text()) as Partial<EncryptedBackup>
  if (raw.version !== 1 || typeof raw.salt !== 'string' || typeof raw.iv !== 'string' || typeof raw.ciphertext !== 'string') {
    throw new Error('O arquivo não é um backup NÔMADE reconhecido.')
  }
  if (!password) throw new Error('Informe a senha do backup.')

  try {
    const key = await deriveKey(password, fromBase64(raw.salt))
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(raw.iv) },
      key,
      fromBase64(raw.ciphertext),
    )
    const payload = JSON.parse(new TextDecoder().decode(plaintext)) as Partial<BackupPayload>
    if (!payload.graph || !Array.isArray(payload.graph.nodes) || !Array.isArray(payload.graph.edges) ||
      !Array.isArray(payload.messages) || !Array.isArray(payload.documents)) {
      throw new Error('O conteúdo do backup está incompleto.')
    }
    return payload as BackupPayload
  } catch (cause) {
    if (cause instanceof Error && cause.message === 'O conteúdo do backup está incompleto.') throw cause
    throw new Error('Senha incorreta ou backup danificado.')
  }
}
