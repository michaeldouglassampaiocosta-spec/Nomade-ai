const CACHE = 'nomade-shell-v2'
const BASE_URL = new URL('./', self.registration.scope)
const APP_SHELL = [
  BASE_URL.href,
  new URL('manifest.webmanifest', BASE_URL).href,
  new URL('nomade.svg', BASE_URL).href,
  new URL('wllama.wasm', BASE_URL).href,
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(APP_SHELL)))
  self.skipWaiting()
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
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached
      return fetch(request).then((response) => {
        if (response.ok && request.destination !== 'document') {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      }).catch(() => caches.match(BASE_URL.href))
    }),
  )
})
