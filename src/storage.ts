import type { ChatMessage, MemoryGraph } from './types'

const DB_NAME = 'nomade-memory'
const STORE = 'graph'
const CHAT_STORE = 'chat'
const GRAPH_KEY = 'main'
const CHAT_KEY = 'messages'

const initialGraph: MemoryGraph = {
  nodes: [
    { id: 'nomade', label: 'NÔMADE', kind: 'conceito', weight: 1, createdAt: Date.now() },
    { id: 'privacidade', label: 'Privacidade', kind: 'conceito', weight: 0.9, createdAt: Date.now() },
    { id: 'memoria-local', label: 'Memória local', kind: 'memória', weight: 0.85, createdAt: Date.now() },
    { id: 'offline', label: 'Offline', kind: 'conceito', weight: 0.75, createdAt: Date.now() },
    { id: 'motores', label: 'Motores locais', kind: 'ferramenta', weight: 0.68, createdAt: Date.now() },
    { id: 'ideias', label: 'Ideias que importam', kind: 'memória', weight: 0.58, createdAt: Date.now() },
  ],
  edges: [
    { id: 'e1', source: 'nomade', target: 'privacidade', weight: 0.8 },
    { id: 'e2', source: 'nomade', target: 'memoria-local', weight: 0.8 },
    { id: 'e3', source: 'nomade', target: 'offline', weight: 0.7 },
    { id: 'e4', source: 'offline', target: 'motores', weight: 0.65 },
    { id: 'e5', source: 'memoria-local', target: 'ideias', weight: 0.6 },
  ],
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
      if (!request.result.objectStoreNames.contains(CHAT_STORE)) request.result.createObjectStore(CHAT_STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Falha ao abrir a memória local.'))
  })
}

export async function loadChat(): Promise<ChatMessage[] | null> {
  if (!('indexedDB' in window)) throw new Error('Este navegador não oferece armazenamento local compatível.')
  const db = await openDatabase()
  const stored = await new Promise<ChatMessage[] | undefined>((resolve, reject) => {
    const request = db.transaction(CHAT_STORE, 'readonly').objectStore(CHAT_STORE).get(CHAT_KEY)
    request.onsuccess = () => resolve(request.result as ChatMessage[] | undefined)
    request.onerror = () => reject(request.error ?? new Error('Falha ao carregar o histórico local.'))
  }).finally(() => db.close())
  if (stored) return stored

  const legacy = localStorage.getItem('nomade-chat')
  if (!legacy) return null
  let messages: ChatMessage[]
  try {
    const parsed: unknown = JSON.parse(legacy)
    if (!Array.isArray(parsed)) throw new Error('Formato inválido.')
    messages = parsed as ChatMessage[]
  } catch (cause) {
    console.warn('O histórico antigo não pôde ser migrado e foi ignorado.', cause)
    localStorage.removeItem('nomade-chat')
    return null
  }
  await saveChat(messages)
  localStorage.removeItem('nomade-chat')
  return messages
}

export async function saveChat(messages: ChatMessage[]): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CHAT_STORE, 'readwrite')
    transaction.objectStore(CHAT_STORE).put(messages, CHAT_KEY)
    transaction.oncomplete = () => {
      resolve()
      db.close()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Falha ao salvar o histórico local.'))
      db.close()
    }
    transaction.onabort = () => {
      reject(transaction.error ?? new Error('O salvamento do histórico local foi cancelado.'))
      db.close()
    }
  })
}

export async function loadGraph(): Promise<MemoryGraph> {
  if (!('indexedDB' in window)) throw new Error('Este navegador não oferece armazenamento local compatível.')
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(GRAPH_KEY)
    request.onsuccess = () => {
      const graph = request.result as MemoryGraph | undefined
      resolve(graph ?? initialGraph)
      db.close()
    }
    request.onerror = () => {
      reject(request.error ?? new Error('Falha ao carregar a memória local.'))
      db.close()
    }
  })
}

export async function saveGraph(graph: MemoryGraph): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).put(graph, GRAPH_KEY)
    transaction.oncomplete = () => {
      resolve()
      db.close()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Falha ao salvar a memória local.'))
      db.close()
    }
  })
}
