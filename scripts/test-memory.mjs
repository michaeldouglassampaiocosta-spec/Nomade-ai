import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { IDBFactory } from 'fake-indexeddb'

async function loadModule(entryPoint, plugins = []) {
  const { outputFiles } = await build({
    entryPoints: [entryPoint], bundle: true, write: false, format: 'esm', platform: 'node', packages: 'external', plugins,
  })
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`)
}

const { buildGraphContext, indexGraph } = await loadModule('src/graphMemory.ts')
const { encryptBackup, decryptBackup } = await loadModule('src/backup.ts')
const { BACKUP_TYPE, MAX_CLOUD_BACKUP_BYTES, parseEncryptedBackup } = await loadModule('src/backupFormat.ts')
const storage = await loadModule('src/storage.ts')
const library = await loadModule('src/documentMemory.ts')

const payload = {
  graph: {
    nodes: [
      { id: 'astronomia', label: 'Astronomia amadora', kind: 'conceito', weight: 0.8, createdAt: 10 },
      { id: 'céu', label: 'Observar o céu', kind: 'memória', weight: 0.7, createdAt: 20 },
      { id: 'jardim', label: 'Jardim de inverno', kind: 'memória', weight: 0.9, createdAt: 30 },
    ],
    edges: [{ id: 'ligacao', source: 'astronomia', target: 'céu', weight: 0.5 }],
  },
  messages: [{ id: 'chat', role: 'user', content: 'Conteúdo de teste', timestamp: 40 }],
  documents: [{ id: 'doc', name: 'notas.txt', type: 'text/plain', size: 12, content: 'Texto privado', createdAt: 50, readAs: 'texto' }],
}

const indexedGraph = indexGraph(payload.graph)
const context = buildGraphContext(indexedGraph, 'como estudar astronomía?', 200)
assert.match(context, /Astronomia amadora/)
assert.match(context, /Observar o céu/)
assert.doesNotMatch(context, /Jardim de inverno/)
assert.ok(context.length <= 200)
assert.equal(buildGraphContext(indexedGraph, 'astron', 200), '')
assert.equal(buildGraphContext(indexedGraph, 'astronomia', 40), '')

globalThis.indexedDB = new IDBFactory()
globalThis.window = { indexedDB: globalThis.indexedDB }
const legacy = new Map([['nomade-chat', JSON.stringify(payload.messages)]])
globalThis.localStorage = { getItem: (key) => legacy.get(key), removeItem: (key) => legacy.delete(key) }
assert.deepEqual(await storage.loadChat(), payload.messages)
assert.equal(legacy.has('nomade-chat'), false)
await storage.saveMemorySnapshot(payload.graph, payload.messages)
await library.saveLocalDocument(payload.documents[0])
assert.deepEqual(await storage.loadGraph(), payload.graph)
assert.deepEqual(await storage.loadChat(), payload.messages)
assert.deepEqual(await library.listLocalDocuments(), payload.documents)
await assert.rejects(library.replaceLocalDocuments([{ ...payload.documents[0], id: undefined }]))
assert.deepEqual(await library.listLocalDocuments(), payload.documents)

const password = 'frase de teste offline'
const encrypted = await encryptBackup(payload, password)
const ciphertext = await encrypted.text()
assert.equal(encrypted.type, BACKUP_TYPE)
assert.doesNotMatch(ciphertext, /Texto privado|Astronomia amadora|Conteúdo de teste/)
assert.deepEqual(await decryptBackup(encrypted, password), payload)
assert.notEqual(await (await encryptBackup(payload, password)).text(), ciphertext)
await assert.rejects(decryptBackup(encrypted, 'senha diferente'), /Senha incorreta/)
const invalid = await encryptBackup({ ...payload, documents: [null] }, password)
await assert.rejects(decryptBackup(invalid, password), /incompleto ou inválido/)
const { salt, iv } = parseEncryptedBackup(ciphertext)
assert.throws(() => parseEncryptedBackup(JSON.stringify({ version: 1, salt, iv, ciphertext: 'texto plano' })), /não é um backup/)

let account = null
let databaseCalls = 0
const rows = new Map()
globalThis.backupDependencies = {
  getUser: () => account,
  verifyRequestOrigin: (request) => {
    if (request.headers.get('origin') !== new URL(request.url).origin) throw new Error('Forbidden')
  },
  db: {
    select: () => ({ from: () => ({ where: (ownerId) => ({ limit: async () => {
      databaseCalls += 1
      return rows.has(ownerId) ? [{ encryptedBackup: rows.get(ownerId) }] : []
    } }) }) }),
    insert: () => ({ values: ({ ownerId, encryptedBackup }) => ({ onConflictDoUpdate: async () => {
      databaseCalls += 1
      rows.set(ownerId, encryptedBackup)
    } }) }),
    delete: () => ({ where: async (ownerId) => { databaseCalls += 1; rows.delete(ownerId) } }),
  },
}

const { default: handleBackup } = await loadModule('netlify/functions/memory-backup.mts', [{
  name: 'mock-cloud-dependencies',
  setup(plugin) {
    const mocks = {
      '@netlify/identity': 'export const { getUser, verifyRequestOrigin } = globalThis.backupDependencies',
      'drizzle-orm': 'export const eq = (_owner, id) => id',
      '../../db/index': 'export const { db } = globalThis.backupDependencies',
      '../../db/schema': 'export const memoryBackups = {}',
    }
    plugin.onResolve({ filter: /^(?:@netlify\/identity|drizzle-orm|\.\.\/\.\.\/db\/(?:index|schema))$/ }, ({ path }) => ({ path, namespace: 'mock' }))
    plugin.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: mocks[path] }))
  },
}])

const origin = 'https://nomade.example'
const makeRequest = (method, body, headers = {}) => new Request(`${origin}/api/memory-backup`, {
  method, body, headers: { Origin: origin, ...(body ? { 'Content-Type': BACKUP_TYPE } : {}), ...headers },
})
assert.equal((await handleBackup(makeRequest('GET'))).status, 401)
account = { id: 'primeira-conta' }
assert.equal((await handleBackup(makeRequest('PUT', encrypted))).status, 401)
account.confirmedAt = '2026-01-01'
assert.equal((await handleBackup(makeRequest('PUT', encrypted, { Origin: 'https://different.example' }))).status, 403)
assert.equal((await handleBackup(makeRequest('PUT', ciphertext, { 'Content-Length': String(MAX_CLOUD_BACKUP_BYTES + 1) }))).status, 413)
assert.equal((await handleBackup(makeRequest('PUT', JSON.stringify(payload)))).status, 400)
assert.equal(databaseCalls, 0)
assert.equal((await handleBackup(makeRequest('PUT', encrypted))).status, 204)
const downloaded = await handleBackup(makeRequest('GET'))
assert.equal(downloaded.status, 200)
assert.equal(downloaded.headers.get('Content-Type'), BACKUP_TYPE)
assert.match(downloaded.headers.get('Cache-Control'), /no-store/)
assert.deepEqual(await decryptBackup(await downloaded.blob(), password), payload)
account = { id: 'segunda-conta', confirmedAt: '2026-01-01' }
assert.equal((await handleBackup(makeRequest('GET'))).status, 404)
assert.equal((await handleBackup(makeRequest('DELETE'))).status, 204)
assert.ok(rows.has('primeira-conta'))
account = { id: 'primeira-conta', confirmedAt: '2026-01-01' }
assert.equal((await handleBackup(makeRequest('DELETE'))).status, 204)
assert.equal((await handleBackup(makeRequest('GET'))).status, 404)
delete globalThis.backupDependencies

console.log('Local memory, encrypted backup and cloud endpoint tests passed.')
