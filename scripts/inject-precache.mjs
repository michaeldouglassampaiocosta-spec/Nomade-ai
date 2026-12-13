import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'

const outputDirectory = resolve('dist')
const workerPath = join(outputDirectory, 'sw.js')
const precacheFiles = [
  'index.html',
  'manifest.webmanifest',
  'nomade.svg',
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

for (const file of precacheFiles) {
  readFileSync(join(outputDirectory, file))
}

const worker = readFileSync(workerPath, 'utf8')
const marker = 'const BUILD_ASSETS = []'
if (!worker.includes(marker)) throw new Error('O marcador de pré-cache não foi encontrado em public/sw.js.')
writeFileSync(workerPath, worker.replace(marker, `const BUILD_ASSETS = ${JSON.stringify(precacheFiles)}`))
