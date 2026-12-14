export const BACKUP_TYPE = 'application/vnd.nomade.backup+json'
export const MAX_CLOUD_BACKUP_BYTES = 4 * 1024 * 1024

export interface EncryptedBackup {
  version: 1
  salt: string
  iv: string
  ciphertext: string
}

export function parseEncryptedBackup(text: string): EncryptedBackup {
  try {
    const { version, salt, iv, ciphertext } = JSON.parse(text) as Partial<EncryptedBackup>
    if (version === 1 && typeof salt === 'string' && /^[A-Za-z0-9+/]{22}==$/.test(salt)
      && typeof iv === 'string' && /^[A-Za-z0-9+/]{16}$/.test(iv)
      && typeof ciphertext === 'string' && ciphertext.length >= 24 && ciphertext.length % 4 === 0
      && /^[A-Za-z0-9+/]+={0,2}$/.test(ciphertext)) {
      return { version, salt, iv, ciphertext }
    }
  } catch {
    throw new Error('O arquivo não é um backup NÔMADE reconhecido.')
  }
  throw new Error('O arquivo não é um backup NÔMADE reconhecido.')
}
