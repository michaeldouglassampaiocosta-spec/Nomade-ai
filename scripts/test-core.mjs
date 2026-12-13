import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

async function loadTypeScriptModule(path) {
  const source = readFileSync(path, 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}

const { routeTask } = await loadTypeScriptModule('src/taskRouter.ts')
const candidates = [
  { source: 'compatible', model: 'remote-api' },
  { source: 'gguf', id: 'local-coder', model: 'qwen2.5-coder' },
]

assert.equal(routeTask('escreva código', candidates, true, false).candidate?.id, 'local-coder')
assert.equal(routeTask('escreva código', candidates, true, true).candidate?.source, 'compatible')
assert.match(routeTask('oi', [], true, false).reason, /Sem conexão/)

const editor = await loadTypeScriptModule('src/projectEditor.ts')
const original = 'const value = 1\nconsole.log(value)\n'
const patched = editor.applySearchReplacePatches(
  original,
  '<<<SEARCH>>>\nconst value = 1\n<<<REPLACE>>>\nconst value = 2\n<<<END>>>',
)
assert.equal(patched, 'const value = 2\nconsole.log(value)\n')
assert.equal(
  editor.applySearchReplacePatches(
    'const value = 1\r\nconsole.log(value)\r\n',
    '<<<SEARCH>>>\nconst value = 1\n<<<REPLACE>>>\nconst value = 2\n<<<END>>>',
  ),
  'const value = 2\r\nconsole.log(value)\r\n',
)
assert.throws(
  () => editor.applySearchReplacePatches('x = 1\nx = 1\n', '<<<SEARCH>>>\nx = 1\n<<<REPLACE>>>\nx = 2\n<<<END>>>'),
  /não foi encontrado de forma única/,
)

const createMockFileHandle = (name, initialContent, events, store = {}) => {
  let content = initialContent
  const handle = {
    name,
    getFile: async () => ({ size: Buffer.byteLength(content), text: async () => content }),
    createWritable: async () => ({
      write: async (value) => { store[name] = value },
      close: async () => {
        content = store[name]
        events.push(`${name}:closed`)
      },
      abort: async () => {},
    }),
  }
  return { handle, getContent: () => content }
}
const saveEvents = []
const backups = {}
const target = createMockFileHandle('sample.ts', 'before', saveEvents)
const backupDirectory = {
  getFileHandle: async (name) => createMockFileHandle(name, '', saveEvents, backups).handle,
}
const root = {
  queryPermission: async () => 'granted',
  getDirectoryHandle: async () => backupDirectory,
}
const backupPath = await editor.saveApprovedProjectEdit(
  root,
  { path: 'sample.ts', handle: target.handle },
  'before',
  'after',
)
assert.equal(target.getContent(), 'after')
assert.equal(Object.values(backups)[0], 'before')
assert.equal(saveEvents[0], Object.keys(backups)[0] + ':closed')
assert.equal(saveEvents[1], 'sample.ts:closed')
assert.match(backupPath, /^\.nomade-backups\//)

let concurrentBackupCreated = false
const changedFile = createMockFileHandle('changed.ts', 'newer content', [], {})
await assert.rejects(
  () => editor.saveApprovedProjectEdit(
    {
      queryPermission: async () => 'granted',
      getDirectoryHandle: async () => { concurrentBackupCreated = true; return backupDirectory },
    },
    { path: 'changed.ts', handle: changedFile.handle },
    'older content',
    'replacement',
  ),
  /mudou desde que a proposta foi criada/,
)
assert.equal(concurrentBackupCreated, false)

const context = editor.extractRelevantSourceContext([
  { path: 'src/unused.ts', content: 'export const unrelated = true' },
  { path: 'src/localGguf.ts', content: 'offline runtime loads local model with WebAssembly' },
], 'offline GGUF model', 500)
assert.match(context, /src\/localGguf\.ts/)
assert.doesNotMatch(context, /src\/unused\.ts/)

const projectFile = (path, content) => ({
  path,
  handle: {
    getFile: async () => ({ size: Buffer.byteLength(content), text: async () => content }),
  },
})
const projectContext = await editor.buildProjectSourceContext(
  {
    name: 'Nomade-ai',
    handle: {},
    files: [
      projectFile('src/App.tsx', "import { routeTask } from './taskRouter'\n"),
      projectFile('src/taskRouter.ts', 'export function routeTask() { return "offline GGUF" }\n'),
    ],
  },
  projectFile('src/App.tsx', "import { routeTask } from './taskRouter'\n"),
  "import { routeTask } from './taskRouter'\n",
  'use roteamento offline',
  [],
  1200,
)
assert.match(projectContext, /src\/taskRouter\.ts/)
assert.match(projectContext, /offline GGUF/)

const sandbox = await loadTypeScriptModule('src/projectSandbox.ts')
const sandboxHtml = sandbox.createSandboxDocument(
  'preview.html',
  '<html><head><script src="remote.js">no</script></head><body onload="bad()"><a href="https://example.invalid">ok</a></body></html>',
)
assert.match(sandboxHtml, /default-src 'none'/)
assert.match(sandboxHtml, /connect-src 'none'/)
assert.match(sandboxHtml, /<meta http-equiv="Content-Security-Policy"/)
assert.doesNotMatch(sandboxHtml, /remote\.js|onload=|href=/)
assert.match(sandboxHtml, /<a>ok<\/a>/)
const sandboxJs = sandbox.createSandboxDocument('preview.js', 'console.log("ready")\n</script>')
assert.ok(sandboxJs.includes('<\\\\/script'))
assert.match(sandboxJs, /worker-src blob:/)
assert.match(sandboxJs, /10 segundos/)

const serviceWorker = readFileSync('public/sw.js', 'utf8')
assert.match(serviceWorker, /self\.skipWaiting\(\)/)
assert.match(serviceWorker, /self\.clients\.claim\(\)/)
assert.match(serviceWorker, /client\.navigate\(client\.url\)/)
const appEntry = readFileSync('src/main.tsx', 'utf8')
assert.match(appEntry, /window\.location\.protocol !== 'file:'/)

console.log('Core routing and project-edit tests passed.')
