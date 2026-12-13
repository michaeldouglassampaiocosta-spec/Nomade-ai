export interface LocalGgufInfo {
  files: Array<{ name: string; size: number }>
  totalBytes: number
  importedAt: number
}

interface StoredFile extends Blob {
  readonly name: string
  readonly lastModified: number
}

interface StoredModel extends LocalGgufInfo {
  files: StoredFile[]
}

const DB_NAME = 'nomade-local-models'
const STORE_NAME = 'models'
const ACTIVE_MODEL_KEY = 'active'

function openModelDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Não foi possível abrir o armazenamento de modelos.'))
  })
}

export function sortAndValidateGgufFiles(files: File[]): File[] {
  if (files.length === 0) throw new Error('Selecione pelo menos um arquivo GGUF.')
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
  if (sorted.some((file) => !file.name.toLowerCase().endsWith('.gguf'))) {
    throw new Error('Selecione somente arquivos com extensão .gguf.')
  }

  const shardPattern = /-(\d{5})-of-(\d{5})\.gguf$/i
  const shards = sorted.map((file) => ({ file, match: file.name.match(shardPattern) }))
  const splitFiles = shards.filter(({ match }) => match)
  if (splitFiles.length > 0) {
    const expected = Number(splitFiles[0].match?.[2])
    if (splitFiles.length !== expected || splitFiles.some(({ match }) => Number(match?.[2]) !== expected)) {
      throw new Error(`Este modelo é dividido em ${expected} partes. Selecione todos os arquivos .gguf do conjunto.`)
    }
    const indexes = new Set(splitFiles.map(({ match }) => Number(match?.[1])))
    for (let index = 1; index <= expected; index += 1) {
      if (!indexes.has(index)) throw new Error(`Falta a parte ${index} de ${expected} do modelo GGUF.`)
    }
    if (splitFiles.length !== sorted.length) throw new Error('Não misture arquivos de modelos diferentes na mesma importação.')
  } else if (sorted.length > 1) {
    throw new Error('Selecione um único GGUF ou todas as partes numeradas de um modelo dividido.')
  }
  return sorted
}

export async function verifyGgufHeader(files: File[]): Promise<void> {
  const header = await files[0].slice(0, 4).arrayBuffer()
  const magic = new TextDecoder().decode(header)
  if (magic !== 'GGUF') throw new Error('O arquivo selecionado não tem um cabeçalho GGUF válido.')
}

export async function saveLocalGguf(files: File[]): Promise<LocalGgufInfo> {
  const sorted = sortAndValidateGgufFiles(files)
  await verifyGgufHeader(sorted)

  if (navigator.storage?.persist) await navigator.storage.persist()
  const totalBytes = sorted.reduce((sum, file) => sum + file.size, 0)
  const estimate = await navigator.storage?.estimate()
  if (estimate?.quota !== undefined) {
    const available = estimate.quota - (estimate.usage ?? 0)
    if (available < totalBytes * 1.05) {
      throw new Error(`Espaço local insuficiente. O modelo ocupa ${formatBytes(totalBytes)}; libere armazenamento no navegador e tente novamente.`)
    }
  }

  const db = await openModelDatabase()
  const info: LocalGgufInfo = {
    files: sorted.map(({ name, size }) => ({ name, size })),
    totalBytes,
    importedAt: Date.now(),
  }
  const record: StoredModel = { ...info, files: sorted }
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put(record, ACTIVE_MODEL_KEY)
    transaction.oncomplete = () => {
      resolve(info)
      db.close()
    }
    transaction.onerror = () => {
      const cause = transaction.error
      reject(cause?.name === 'QuotaExceededError'
        ? new Error('O navegador não tem espaço suficiente para guardar este modelo neste aparelho.')
        : cause ?? new Error('Não foi possível guardar o modelo localmente.'))
      db.close()
    }
  })
}

export async function loadLocalGgufInfo(): Promise<LocalGgufInfo | null> {
  const db = await openModelDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(ACTIVE_MODEL_KEY)
    request.onsuccess = () => {
      const stored = request.result as StoredModel | undefined
      resolve(stored ? {
        files: stored.files.map(({ name, size }) => ({ name, size })),
        totalBytes: stored.totalBytes,
        importedAt: stored.importedAt,
      } : null)
      db.close()
    }
    request.onerror = () => {
      reject(request.error ?? new Error('Não foi possível consultar os modelos locais.'))
      db.close()
    }
  })
}

export async function loadLocalGgufFiles(): Promise<File[]> {
  const db = await openModelDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(ACTIVE_MODEL_KEY)
    request.onsuccess = () => {
      const stored = request.result as StoredModel | undefined
      if (!stored) {
        reject(new Error('Nenhum GGUF foi importado neste dispositivo ainda.'))
      } else {
        resolve(stored.files.map((file) => new File([file], file.name, { lastModified: file.lastModified })))
      }
      db.close()
    }
    request.onerror = () => {
      reject(request.error ?? new Error('Não foi possível ler o modelo do armazenamento local.'))
      db.close()
    }
  })
}

export async function deleteLocalGguf(): Promise<void> {
  const db = await openModelDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(ACTIVE_MODEL_KEY)
    transaction.oncomplete = () => {
      resolve()
      db.close()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Não foi possível remover o modelo local.'))
      db.close()
    }
  })
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`
}
