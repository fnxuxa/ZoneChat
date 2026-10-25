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

// Cache simples em memoria para signed URLs (evita regerar a mesma URL a cada render/poll).
const signedUrlCache = new Map()
const SIGNED_URL_SAFETY_MS = 60 * 1000

// Persistido em localStorage: a mesma URL assinada reaproveita o cache do navegador entre
// recargas (URL nova = download novo = egress novo).
const STORAGE_KEY = 'zonechat_signed_urls_v1'
const STORAGE_MAX_ENTRIES = 300
let persistLoaded = false

function loadPersisted() {
  if (persistLoaded) return
  persistLoaded = true
  try {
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

export async function getCachedSignedUrl(supabase, bucket, path, ttlSeconds = 3600) {
  if (!path) return null
  loadPersisted()
  const key = `${bucket}:${path}`
  const hit = signedUrlCache.get(key)
  if (hit && hit.expiresAt - SIGNED_URL_SAFETY_MS > Date.now()) return hit.url
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, ttlSeconds)
  if (error || !data?.signedUrl) return null
  signedUrlCache.set(key, { url: data.signedUrl, expiresAt: Date.now() + ttlSeconds * 1000 })
  schedulePersist()
  return data.signedUrl
}
