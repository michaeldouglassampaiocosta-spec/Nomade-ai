export interface LocalDocument {
  id: string
  name: string
  type: string
  size: number
  content: string
  createdAt: number
  readAs: 'texto' | 'PDF' | 'OCR'
}

const DATABASE = 'nomade-knowledge'
const STORE = 'documents'
const textExtensions = new Set([
  'txt', 'md', 'csv', 'json', 'py', 'js', 'jsx', 'ts', 'tsx', 'html', 'css', 'xml',
  'yaml', 'yml', 'toml', 'ini', 'log', 'sql', 'sh', 'java', 'c', 'cpp', 'h', 'hpp',
  'go', 'rs', 'rb', 'php', 'ipynb',
])
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/bmp'])
const ignoredTerms = new Set(['com', 'como', 'para', 'por', 'uma', 'uns', 'que', 'the', 'and', 'for', 'with'])
interface DocumentIndex {
  tokens: string[]
  counts: Map<string, number>
  nameTerms: Set<string>
}
const documentIndexes = new WeakMap<LocalDocument, DocumentIndex>()

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' })
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Não foi possível abrir a biblioteca local.'))
  })
}

export async function listLocalDocuments(): Promise<LocalDocument[]> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll()
    request.onsuccess = () => {
      resolve((request.result as LocalDocument[]).sort((a, b) => b.createdAt - a.createdAt))
      db.close()
    }
    request.onerror = () => {
      reject(request.error ?? new Error('Não foi possível carregar a biblioteca local.'))
      db.close()
    }
  })
}

export async function saveLocalDocument(document: LocalDocument): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).put(document)
    transaction.oncomplete = () => {
      resolve()
      db.close()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Não foi possível salvar o documento local.'))
      db.close()
    }
  })
}

export async function replaceLocalDocuments(documents: LocalDocument[]): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    store.clear()
    documents.forEach((item) => store.put(item))
    transaction.oncomplete = () => {
      resolve()
      db.close()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Não foi possível restaurar a biblioteca local.'))
      db.close()
    }
  })
}

export async function deleteLocalDocument(id: string): Promise<void> {
  const db = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite')
    transaction.objectStore(STORE).delete(id)
    transaction.oncomplete = () => {
      resolve()
      db.close()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('Não foi possível remover o documento local.'))
      db.close()
    }
  })
}

export async function readLocalDocument(file: File): Promise<LocalDocument> {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  let content: string
  let readAs: LocalDocument['readAs']

  if (textExtensions.has(extension) || file.type.startsWith('text/')) {
    content = await file.text()
    readAs = 'texto'
  } else if (file.type === 'application/pdf' || extension === 'pdf') {
    const pdfjs = await import('pdfjs-dist')
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', document.baseURI).href
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    const pages: string[] = []
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      const text = await page.getTextContent()
      pages.push(text.items.map((item) => 'str' in item ? item.str : '').join(' '))
    }
    content = pages.join('\n')
    readAs = 'PDF'
  } else if (imageTypes.has(file.type)) {
    const { createWorker } = await import('tesseract.js')
    const base = new URL('tesseract/', document.baseURI)
    const worker = await createWorker('por', 1, {
      workerPath: new URL('worker.min.js', base).href,
      corePath: new URL('core/', base).href,
      langPath: new URL('lang', base).href,
      gzip: true,
    })
    try {
      const result = await worker.recognize(file)
      content = result.data.text
      readAs = 'OCR'
    } finally {
      await worker.terminate()
    }
  } else {
    throw new Error(`Formato não suportado: ${file.name}. Use texto/código, PDF ou imagem PNG, JPG, WEBP ou BMP.`)
  }

  if (!content.trim()) throw new Error(`Não foi encontrado texto legível em ${file.name}.`)
  return {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type || extension || 'arquivo',
    size: file.size,
    content,
    createdAt: Date.now(),
    readAs,
  }
}

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase()
}

export function findRelevantDocuments(documents: LocalDocument[], query: string): LocalDocument[] {
  const terms = [...new Set(normalizeText(query).split(/[^\p{L}\p{N}_]+/u)
    .filter((term) => term.length > 2 && !ignoredTerms.has(term)))]
  if (terms.length === 0) return []

  const scored = documents.map((item) => {
    let index = documentIndexes.get(item)
    if (!index) {
      const tokens = normalizeText(item.content).split(/[^\p{L}\p{N}_]+/u).filter(Boolean)
      const counts = new Map<string, number>()
      tokens.forEach((token) => counts.set(token, (counts.get(token) ?? 0) + 1))
      index = { tokens, counts, nameTerms: new Set(normalizeText(item.name).split(/[^\p{L}\p{N}_]+/u)) }
      documentIndexes.set(item, index)
    }
    return { item, ...index }
  })
  const averageLength = scored.reduce((sum, document) => sum + document.tokens.length, 0) / Math.max(scored.length, 1)
  const k1 = 1.2
  const b = 0.75
  const documentFrequencies = new Map<string, number>()
  for (const term of terms) {
    documentFrequencies.set(term, scored.filter((candidate) => candidate.counts.has(term)).length)
  }

  return scored.map((document) => {
    const score = terms.reduce((total, term) => {
      const frequency = document.counts.get(term) ?? 0
      const documentFrequency = documentFrequencies.get(term) ?? 0
      const inverseFrequency = Math.log(1 + (scored.length - documentFrequency + 0.5) / (documentFrequency + 0.5))
      const normalizedFrequency = frequency * (k1 + 1)
        / (frequency + k1 * (1 - b + b * document.tokens.length / Math.max(averageLength, 1)))
      return total + (document.nameTerms.has(term) ? 3 : 0) + inverseFrequency * normalizedFrequency
    }, 0)
    return { item: document.item, score }
  })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ item }) => item)
}

export function buildDocumentContext(documents: LocalDocument[], maxCharacters = 10500): string {
  if (documents.length === 0 || maxCharacters <= 0) return ''
  let remaining = maxCharacters
  const sources: string[] = []
  for (const { name, content } of documents) {
    const heading = `### ${name}\n`
    if (remaining <= heading.length) break
    const excerpt = content.slice(0, remaining - heading.length)
    sources.push(`${heading}${excerpt}`)
    remaining -= heading.length + excerpt.length + 2
    if (remaining <= 0) break
  }
  if (sources.length === 0) return ''
  return `Use os trechos de arquivos locais a seguir como contexto. Cite o nome do arquivo quando usar uma informação e avise se o trecho não for suficiente.\n\n${sources.join('\n\n')}`
}
