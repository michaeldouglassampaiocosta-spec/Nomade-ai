import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const outputDirectory = resolve('dist')
const workerPath = join(outputDirectory, 'sw.js')
const precacheFiles = [
  'index.html',
  'manifest.webmanifest',
  'nomade.svg',
  'nomade-source.json',
  'wllama.wasm',
  'pdf.worker.min.mjs',
]

const collectAssets = (directory, prefix = '') => {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(prefix, entry.name)
    if (entry.isDirectory()) collectAssets(join(directory, entry.name), path)
    else precacheFiles.push(path.split(sep).join('/'))
  }
}
collectAssets(join(outputDirectory, 'assets'), 'assets')
collectAssets(join(outputDirectory, 'face-detection'), 'face-detection')

const contentHash = createHash('sha256')
for (const file of precacheFiles) {
  contentHash.update(file).update(readFileSync(join(outputDirectory, file)))
}

const worker = readFileSync(workerPath, 'utf8')
const marker = 'const BUILD_ASSETS = []'
if (!worker.includes(marker)) throw new Error('O marcador de pré-cache não foi encontrado em public/sw.js.')
const cacheMarker = "const CACHE = 'nomade-shell-v3'"
if (!worker.includes(cacheMarker)) throw new Error('O marcador da versão do cache não foi encontrado em public/sw.js.')
contentHash.update(worker)
const cacheVersion = contentHash.digest('hex').slice(0, 12)
writeFileSync(
  workerPath,
  worker
    .replace(marker, `const BUILD_ASSETS = ${JSON.stringify(precacheFiles)}`)
    .replace(cacheMarker, `const CACHE = 'nomade-shell-${cacheVersion}'`),
)
