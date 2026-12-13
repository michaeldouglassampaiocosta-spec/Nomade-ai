const CACHE = 'nomade-shell-v3'
const BASE_URL = new URL('./', self.registration.scope)
const BUILD_ASSETS = []
const APP_SHELL = [
  BASE_URL.href,
  ...BUILD_ASSETS.map((file) => new URL(file, BASE_URL).href),
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
    ),
  )
  self.clients.claim()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (
    request.method !== 'GET'
    || url.origin !== self.location.origin
    || !url.href.startsWith(BASE_URL.href)
  ) return

  event.respondWith((async () => {
    const cached = await caches.match(request)
    if (cached) return cached

    try {
      const response = await fetch(request)
      const isRuntimeAsset = request.destination !== ''
        || url.pathname.includes('/tesseract/')
        || url.pathname.endsWith('/wllama.wasm')
        || url.pathname.endsWith('/pdf.worker.min.mjs')
      if (response.ok && isRuntimeAsset) {
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, response.clone())))
      }
      return response
    } catch (error) {
      if (request.mode === 'navigate') {
        const shell = await caches.match(new URL('index.html', BASE_URL).href)
          ?? await caches.match(BASE_URL.href)
        if (shell) return shell
      }
      throw error
    }
  })())
})
