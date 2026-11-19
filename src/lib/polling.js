// src/lib/polling.js
//
// Polling que pausa com a aba oculta. Poupa requisicoes, logs e egress do Supabase.
// Ao voltar para a aba, dispara uma busca imediata se passou pelo menos `ms` desde a ultima.

export function startVisiblePolling(fn, ms) {
  let timer = null
  let lastRun = Date.now()

  const run = () => {
    lastRun = Date.now()
    fn()
  }
  const start = () => {
    if (timer) return
    timer = setInterval(run, ms)
  }
  const stop = () => {
    if (!timer) return
    clearInterval(timer)
    timer = null
  }
  const onVisibility = () => {
    if (document.hidden) {
      stop()
    } else {
      if (Date.now() - lastRun >= ms) run()
      start()
    }
  }

  if (!document.hidden) start()
  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    stop()
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

// Cache de signed URLs (memoria + localStorage).
//
// IMPORTANTE para o egress do Supabase: cada createSignedUrl gera um token novo,
// e URL nova = o navegador nao acha no cache = download novo. Reaproveitando a
// MESMA URL por varios dias, o arquivo (enviado com cacheControl longo) vem do
// cache do navegador e nao conta egress de novo.
export const SIGNED_URL_TTL = 7 * 24 * 3600 // 7 dias
const signedUrlCache = new Map()
const SIGNED_URL_SAFETY_MS = 10 * 60 * 1000

const STORAGE_KEY = 'zonechat_signed_urls_v2'
const STORAGE_MAX_ENTRIES = 1500
let persistLoaded = false

function loadPersisted() {
  if (persistLoaded) return
  persistLoaded = true
  try {
    window.localStorage.removeItem('zonechat_signed_urls_v1')
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}')
    const now = Date.now()
    for (const [key, entry] of Object.entries(raw)) {
      if (entry?.url && entry.expiresAt - SIGNED_URL_SAFETY_MS > now) signedUrlCache.set(key, entry)
    }
  } catch { /* storage indisponivel */ }
}

let persistTimer = null
function schedulePersist() {
  if (persistTimer) return
  persistTimer = setTimeout(() => {
    persistTimer = null
    try {
      const now = Date.now()
      const entries = [...signedUrlCache.entries()]
        .filter(([, entry]) => entry.expiresAt > now)
        .slice(-STORAGE_MAX_ENTRIES)
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)))
    } catch { /* cheio ou indisponivel */ }
  }, 2000)
}

// Converte URL publica/assinada antiga salva no banco para o path relativo do bucket.
export function toStoragePath(value, bucket = 'media') {
  if (!value) return null
  const marker = '/storage/v1/object/'
  const idx = value.indexOf(marker)
  if (idx < 0) return value
  const rest = value.slice(idx + marker.length).split('?')[0]
  const bucketMarker = `/${bucket}/`
  const bIdx = rest.indexOf(bucketMarker)
  if (bIdx < 0) return value
  const tail = rest.slice(bIdx + bucketMarker.length)
  try {
    return decodeURIComponent(tail) || null
  } catch {
    return tail || null
  }
}

// Remove do cache (use apos sobrescrever um arquivo no mesmo path, ex: avatar).
export function invalidateSignedUrl(bucket, path) {
  if (!path) return
  loadPersisted()
  signedUrlCache.delete(`${bucket}:${toStoragePath(path, bucket)}`)
  schedulePersist()
}

// Pedidos simultaneos do mesmo arquivo compartilham a mesma promise.
const inflight = new Map()

export async function getCachedSignedUrl(supabase, bucket, path, ttlSeconds = SIGNED_URL_TTL) {
  if (!path) return null
  path = toStoragePath(path, bucket)
  if (!path) return null
  if (/^(https?:|blob:|data:)/.test(path)) return null
  loadPersisted()
  const key = `${bucket}:${path}`
  const hit = signedUrlCache.get(key)
  if (hit && hit.expiresAt - SIGNED_URL_SAFETY_MS > Date.now()) return hit.url
  if (inflight.has(key)) return inflight.get(key)
  // TTL longo sempre: URL estavel = cache do navegador funciona.
  const ttl = Math.max(ttlSeconds || 0, SIGNED_URL_TTL)
  const promise = (async () => {
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, ttl)
      if (error || !data?.signedUrl) return null
      signedUrlCache.set(key, { url: data.signedUrl, expiresAt: Date.now() + ttl * 1000 })
      schedulePersist()
      return data.signedUrl
    } catch {
      return null
    } finally {
      inflight.delete(key)
    }
  })()
  inflight.set(key, promise)
  return promise
}
