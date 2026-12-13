import { copyFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'esbuild'

const publicDirectory = resolve('public')
const tesseractDirectory = resolve(publicDirectory, 'tesseract')
const coreDirectory = resolve(tesseractDirectory, 'core')
const languageDirectory = resolve(tesseractDirectory, 'lang')
const faceDirectory = resolve(publicDirectory, 'face-detection')

mkdirSync(coreDirectory, { recursive: true })
mkdirSync(languageDirectory, { recursive: true })
mkdirSync(faceDirectory, { recursive: true })

copyFileSync(
  resolve('node_modules/@wllama/wllama/esm/wasm/wllama.wasm'),
  resolve(publicDirectory, 'wllama.wasm'),
)
copyFileSync(
  resolve('node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
  resolve(publicDirectory, 'pdf.worker.min.mjs'),
)
copyFileSync(
  resolve('node_modules/@tesseract.js-data/por/4.0.0/por.traineddata.gz'),
  resolve(languageDirectory, 'por.traineddata.gz'),
)
for (const filename of [
  'face_detection_short.binarypb',
  'face_detection_short_range.tflite',
  'face_detection_solution_simd_wasm_bin.data',
  'face_detection_solution_simd_wasm_bin.js',
  'face_detection_solution_simd_wasm_bin.wasm',
  'face_detection_solution_wasm_bin.js',
  'face_detection_solution_wasm_bin.wasm',
]) {
  copyFileSync(
    resolve(`node_modules/@mediapipe/face_detection/${filename}`),
    resolve(faceDirectory, filename),
  )
}

for (const core of ['tesseract-core', 'tesseract-core-simd', 'tesseract-core-lstm', 'tesseract-core-simd-lstm']) {
  for (const extension of ['js', 'wasm']) {
    const filename = `${core}.${extension}`
    copyFileSync(
      resolve(`node_modules/tesseract.js-core/${filename}`),
      resolve(coreDirectory, filename),
    )
  }
}

await build({
  entryPoints: [resolve('node_modules/tesseract.js/src/worker-script/browser/index.js')],
  outfile: resolve(tesseractDirectory, 'worker.min.js'),
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'iife',
  define: { global: 'self' },
})
