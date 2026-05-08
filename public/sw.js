const CACHE_NAME = 'zonechat-app-shell-v3'
const APP_SHELL = [
  '/',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/pwa-icon.svg',
  '/pwa-maskable.svg',
]

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', event => {
  const { request } = event
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone()
          caches.open(CACHE_NAME).then(cache => cache.put('/', copy))
          return response
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy))
          }
          return response
        })
        .catch(() => caches.match(request)),
    )
    return
  }

  event.respondWith(
    caches.match(request).then(cached => {
      const network = fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy))
          }
          return response
        })
        .catch(() => cached)

      return cached || network
    }),
  )
})

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    const payload = event.data?.json?.() || {}
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    const visibleClients = clients.filter((client) => client.visibilityState === 'visible')

    if (visibleClients.length) {
      visibleClients.forEach((client) => {
        client.postMessage({ type: 'zonechat-push', payload })
      })
      return
    }

    await self.registration.showNotification(payload.title || 'ZoneChat', {
      body: payload.body || 'Nova mensagem recebida',
      tag: payload.tag || 'zonechat-message',
      icon: '/pwa-icon.svg',
      badge: '/pwa-maskable.svg',
      vibrate: Array.isArray(payload.vibrate) ? payload.vibrate : [200, 100, 220],
      renotify: true,
      data: {
        url: payload.url || '/',
      },
    })
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const targetUrl = event.notification?.data?.url || '/'
    const allClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    for (const client of allClients) {
      if ('focus' in client) {
        client.postMessage({ type: 'zonechat-notification-click', url: targetUrl })
        await client.focus()
        if ('navigate' in client) await client.navigate(targetUrl)
        return
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl)
  })())
})
