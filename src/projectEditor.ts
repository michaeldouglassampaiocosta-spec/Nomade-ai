const editableExtensions = /\.(?:ts|tsx|js|jsx|css|html?|py|json|ya?ml|md)$/i
const skippedDirectories = new Set(['.git', '.nomade-backups', 'build', 'coverage', 'dist', 'node_modules', 'vendor'])
const MAX_PROJECT_FILES = 1000
const MAX_EDITABLE_FILE_BYTES = 64 * 1024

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
    throw new Error('O arquivo ultrapassa 64 KB e não será enviado ao modelo.')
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
    throw new Error('A proposta ficou maior que 64 KB e não será gravada.')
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

export function isUnexpectedlyShortProposal(original: string, proposal: string, instruction: string): boolean {
  const permitsReduction = /\b(remov|exclu|apag|reduz|simplific|encurt|reescrev|substitu|refator)\w*/i.test(instruction)
  return !permitsReduction && original.trim().length > 800 && proposal.trim().length < original.trim().length * 0.45
}
