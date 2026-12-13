import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

const root = resolve('.')
const output = resolve('public/nomade-source.json')
const sourceExtensions = /\.(?:ts|tsx|js|jsx|css|html?|json|mjs|md|ya?ml)$/i
const explicitFiles = ['README.md', 'package.json', 'vite.config.ts', 'public/sw.js']
const files = new Set(explicitFiles)

const collect = (directory) => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const path = join(directory, entry.name)
    if (entry.isDirectory()) collect(path)
    else if (sourceExtensions.test(entry.name)) files.add(relative(root, path).split(sep).join('/'))
  }
}

collect(resolve('src'))
collect(resolve('scripts'))

const catalog = [...files]
  .sort()
  .map((path) => {
    const absolutePath = resolve(root, path)
    if (!absolutePath.startsWith(`${root}${sep}`) || statSync(absolutePath).size > 128 * 1024) return null
    return { path, content: readFileSync(absolutePath, 'utf8') }
  })
  .filter(Boolean)

writeFileSync(output, JSON.stringify(catalog))
