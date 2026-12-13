const editableExtensions = /\.(?:ts|tsx|js|jsx|css|html?|py|json|ya?ml|md)$/i
const skippedDirectories = new Set(['.git', '.nomade-backups', 'build', 'coverage', 'dist', 'node_modules', 'vendor'])
const MAX_PROJECT_FILES = 1000
const MAX_EDITABLE_FILE_BYTES = 128 * 1024

export interface ProjectFile {
  path: string
  handle: FileSystemFileHandle
}

export interface ProjectDirectory {
  name: string
  handle: FileSystemDirectoryHandle
  files: ProjectFile[]
}

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: 'readwrite' }) => Promise<FileSystemDirectoryHandle>
}

interface WritableProjectDirectoryHandle extends FileSystemDirectoryHandle {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
  requestPermission(options: { mode: 'readwrite' }): Promise<PermissionState>
}

export async function chooseProjectDirectory(): Promise<ProjectDirectory> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker
  if (!picker) {
    throw new Error('A escolha de pastas não é compatível com este navegador. Use Chrome ou Edge atualizados em HTTPS.')
  }

  const handle = await picker.call(window, { mode: 'readwrite' })
  const projectHandle = handle as WritableProjectDirectoryHandle
  const files: ProjectFile[] = []

  const scan = async (directory: WritableProjectDirectoryHandle, prefix = '', depth = 0): Promise<void> => {
    if (depth > 12) return
    for await (const [name, entry] of directory.entries()) {
      if (files.length >= MAX_PROJECT_FILES) return
      if (name.startsWith('.')) continue
      const path = prefix ? `${prefix}/${name}` : name
      if (entry.kind === 'directory') {
        if (!skippedDirectories.has(name)) await scan(entry as WritableProjectDirectoryHandle, path, depth + 1)
      } else if (editableExtensions.test(name)) {
        const fileHandle = entry as FileSystemFileHandle
        const file = await fileHandle.getFile()
        if (file.size <= MAX_EDITABLE_FILE_BYTES) {
          files.push({ path, handle: fileHandle })
          if (files.length >= MAX_PROJECT_FILES) return
        }
      }
    }
  }

  await scan(projectHandle)
  files.sort((a, b) => a.path.localeCompare(b.path))
  return { name: handle.name, handle, files }
}

export async function readProjectFile(file: ProjectFile): Promise<string> {
  const current = await file.handle.getFile()
  if (current.size > MAX_EDITABLE_FILE_BYTES) {
    throw new Error('O arquivo ultrapassa 128 KB e não será enviado ao modelo.')
  }
  return current.text()
}

export async function saveApprovedProjectEdit(
  root: FileSystemDirectoryHandle,
  file: ProjectFile,
  original: string,
  replacement: string,
): Promise<string> {
  if (new TextEncoder().encode(replacement).byteLength > MAX_EDITABLE_FILE_BYTES) {
    throw new Error('A proposta ficou maior que 128 KB e não será gravada.')
  }

  const writableRoot = root as WritableProjectDirectoryHandle
  const permission = await writableRoot.queryPermission({ mode: 'readwrite' })
  const granted = permission === 'granted'
    ? permission
    : await writableRoot.requestPermission({ mode: 'readwrite' })
  if (granted !== 'granted') throw new Error('Permissão de gravação não concedida; o arquivo original não foi alterado.')

  const current = await readProjectFile(file)
  if (current !== original) {
    throw new Error('O arquivo mudou desde que a proposta foi criada. Gere uma nova proposta para evitar sobrescrever alterações.')
  }

  const backupDirectory = await root.getDirectoryHandle('.nomade-backups', { create: true })
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupName = `${timestamp}-${crypto.randomUUID()}.bak`
  const backupHandle = await backupDirectory.getFileHandle(backupName, { create: true })
  const backupWritable = await backupHandle.createWritable()
  try {
    await backupWritable.write(original)
    await backupWritable.close()
  } catch (cause) {
    await backupWritable.abort().catch((abortCause: unknown) => {
      console.error('Não foi possível fechar a gravação do backup:', abortCause)
    })
    throw cause
  }

  const writable = await file.handle.createWritable()
  try {
    await writable.write(replacement)
    await writable.close()
  } catch (cause) {
    await writable.abort().catch((abortCause: unknown) => {
      console.error('Não foi possível fechar a gravação do arquivo editado:', abortCause)
    })
    const reason = cause instanceof Error ? ` ${cause.message}` : ''
    throw new Error(`A gravação falhou.${reason} O backup original foi preservado em .nomade-backups/${backupName}.`)
  }

  return `.nomade-backups/${backupName}`
}

export function unwrapGeneratedFile(content: string): string {
  const fenced = content.match(/^```[^\n]*\n([\s\S]*?)\n```(?:\s*)$/)
  return fenced ? fenced[1] : content
}

export interface SourceContextFile {
  path: string
  content: string
}

const stopWords = new Set(['alterar', 'altere', 'codigo', 'código', 'para', 'com', 'uma', 'que', 'the', 'and', 'from', 'this', 'that'])

function queryTerms(query: string): string[] {
  return [...new Set(
    (query.toLocaleLowerCase().match(/[\p{L}\p{N}_-]{3,}/gu) ?? [])
      .filter((term) => !stopWords.has(term)),
  )]
}

function lineScore(line: string, terms: string[]): number {
  const normalized = line.toLocaleLowerCase()
  return terms.reduce((score, term) => score + (normalized.includes(term) ? 1 : 0), 0)
}

function excerpt(content: string, query: string, maxCharacters: number): string {
  if (content.length <= maxCharacters) return content
  const terms = queryTerms(query)
  const lines = content.split(/\r?\n/)
  const matchingLines = lines
    .map((line, index) => ({ index, score: lineScore(line, terms) }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
  const selected = new Set<number>()
  const fallbackLines = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /\b(?:export|import|function|const|class|return|view ===|nav-item)\b/.test(line))
  const anchors = matchingLines.length
    ? matchingLines.slice(0, 20).map(({ index }) => index)
    : fallbackLines.slice(0, 20).map(({ index }) => index)
  if (!anchors.length) anchors.push(0)
  for (const anchor of anchors) {
    for (let index = Math.max(0, anchor - 2); index <= Math.min(lines.length - 1, anchor + 2); index += 1) {
      selected.add(index)
    }
  }
  const chosen = [...selected].sort((a, b) => a - b)
  const result: string[] = []
  let length = 0
  let previous = -2
  for (const index of chosen) {
    if (length >= maxCharacters) break
    if (index > previous + 1) {
      result.push('...')
      length += 4
    }
    const line = lines[index]
    result.push(line)
    length += line.length + 1
    previous = index
  }
  return result.join('\n').slice(0, maxCharacters)
}

export function extractRelevantSourceContext(
  files: SourceContextFile[],
  query: string,
  maxCharacters: number,
  excludedPath = '',
): string {
  if (maxCharacters <= 0) return ''
  const terms = queryTerms(query)
  const ranked = files
    .filter(({ path }) => path !== excludedPath)
    .map((file) => {
      const path = file.path.toLocaleLowerCase()
      const content = file.content.toLocaleLowerCase()
      const score = terms.reduce((total, term) => {
        const pathScore = path.includes(term) ? 4 : 0
        const contentScore = Math.min(4, content.split(term).length - 1)
        return total + pathScore + contentScore
      }, 0)
      return { file, score }
    })
    .sort((a, b) => b.score - a.score || a.file.path.localeCompare(b.file.path))
    .slice(0, 6)

  const sections: string[] = []
  let remaining = maxCharacters
  for (const { file, score } of ranked) {
    if (remaining < 120 || score === 0) break
    const body = excerpt(file.content, query, Math.max(80, remaining - file.path.length - 14))
    const section = `### ${file.path}\n${body}`
    sections.push(section)
    remaining -= section.length + 2
  }
  return sections.join('\n\n')
}

function normalizeProjectPath(path: string): string {
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue
    if (segment === '..') segments.pop()
    else segments.push(segment)
  }
  return segments.join('/')
}

function importedProjectPaths(path: string, content: string): string[] {
  const imports = [...content.matchAll(/\b(?:from\s*|import\s*)['"](\.{1,2}\/[^'"]+)['"]/g)]
  return [...new Set(imports.map((match) => normalizeProjectPath(`${path.slice(0, path.lastIndexOf('/') + 1)}${match[1]}`)))]
}

function findProjectImport(paths: Set<string>, importPath: string): string | undefined {
  const candidates = [
    importPath,
    ...['.ts', '.tsx', '.js', '.jsx', '.css', '.json'].map((extension) => `${importPath}${extension}`),
    ...['.ts', '.tsx', '.js', '.jsx'].map((extension) => `${importPath}/index${extension}`),
  ]
  return candidates.find((candidate) => paths.has(candidate))
}

export async function buildProjectSourceContext(
  directory: ProjectDirectory,
  target: ProjectFile,
  original: string,
  instruction: string,
  bundledFiles: SourceContextFile[],
  maxCharacters: number,
): Promise<string> {
  if (maxCharacters <= 0) return ''
  const byPath = new Map(directory.files.map((file) => [file.path, file]))
  const paths = new Set(byPath.keys())
  const related: SourceContextFile[] = []
  for (const importPath of importedProjectPaths(target.path, original)) {
    const relatedPath = findProjectImport(paths, importPath)
    if (!relatedPath || relatedPath === target.path || related.length >= 5) continue
    const relatedFile = byPath.get(relatedPath)
    if (relatedFile) related.push({ path: relatedPath, content: await readProjectFile(relatedFile) })
  }

  const query = `${instruction} ${target.path}`
  const relatedBudget = Math.floor(maxCharacters * 0.55)
  let context = extractRelevantSourceContext(related, query, relatedBudget)
  const bundledBudget = maxCharacters - context.length
  if (bundledBudget > 120 && bundledFiles.length) {
    const bundledContext = extractRelevantSourceContext(bundledFiles, query, bundledBudget, target.path)
    context = [context, bundledContext].filter(Boolean).join('\n\n')
  }
  return context
}

export function extractRelevantFileExcerpt(
  path: string,
  content: string,
  instruction: string,
  maxCharacters: number,
): string {
  return `### ${path}\n${excerpt(content, instruction, maxCharacters)}`
}

export function applySearchReplacePatches(original: string, generated: string): string {
  const patchPattern = /<<<SEARCH>>>\r?\n([\s\S]*?)\r?\n<<<REPLACE>>>\r?\n([\s\S]*?)\r?\n<<<END>>>/g
  const patches = [...generated.matchAll(patchPattern)]
  const remainder = generated.replace(patchPattern, '').trim()
  if (!patches.length || remainder) {
    throw new Error('O motor não retornou blocos SEARCH/REPLACE válidos; nenhum arquivo foi alterado.')
  }

  let result = original
  for (const [, search, replacement] of patches) {
    if (!search) throw new Error('A proposta contém um bloco SEARCH vazio.')
    const lineEnding = original.includes('\r\n') ? '\r\n' : '\n'
    const searchText = result.includes(search) ? search : search.replace(/\r?\n/g, lineEnding)
    const first = result.indexOf(searchText)
    if (first < 0 || result.indexOf(searchText, first + 1) >= 0) {
      throw new Error('Um trecho SEARCH não foi encontrado de forma única no arquivo original; gere outra proposta.')
    }
    const replacementText = replacement.replace(/\r?\n/g, lineEnding)
    result = `${result.slice(0, first)}${replacementText}${result.slice(first + searchText.length)}`
  }
  if (new TextEncoder().encode(result).byteLength > MAX_EDITABLE_FILE_BYTES) {
    throw new Error('A proposta completa ultrapassa 128 KB e não será gravada.')
  }
  return result
}

export function isUnexpectedlyShortProposal(original: string, proposal: string, instruction: string): boolean {
  const permitsReduction = /\b(remov|exclu|apag|reduz|simplific|encurt|reescrev|substitu|refator)\w*/i.test(instruction)
  return !permitsReduction && original.trim().length > 800 && proposal.trim().length < original.trim().length * 0.45
}
