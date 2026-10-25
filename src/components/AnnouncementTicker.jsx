import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { startVisiblePolling } from '../lib/polling'

const REFRESH_MS = 10 * 60 * 1000
const MAX_SESSION_LOOPS = 3
const DISPLAY_MS = 8000

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h}h`
  return `há ${Math.floor(h / 24)} dia(s)`
}

export default function AnnouncementTicker({ compact = false }) {
  const [items, setItems] = useState([])
  const [zoneItems, setZoneItems] = useState([])
  const [loopCount, setLoopCount] = useState(0)
  const [currentIndex, setCurrentIndex] = useState(0)
  const geoCache = useRef({})

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const nowIso = new Date().toISOString()
        const cutoffIso = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
        const [announcementsResult, zonesResult] = await Promise.all([
          supabase
            .from('announcements')
            .select('id, message, expires_at')
            .eq('is_active', true)
            .gt('expires_at', nowIso)
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('zones')
            .select('id, center_lat, center_lng, created_at')
            .gt('created_at', cutoffIso)
            .order('created_at', { ascending: false })
            .limit(5),
        ])

        if (announcementsResult.error) throw announcementsResult.error
        if (zonesResult.error) throw zonesResult.error
        if (cancelled) return

        setItems(announcementsResult.data || [])

        // Reverse geocode passa por uma Edge Function (reverse-geocode) em vez
        // de bater direto no Nominatim do navegador — evita CORS/429 (o
        // Nominatim exige um User-Agent próprio que o browser não deixa
        // setar, e limita ~1 req/s) e usa um cache compartilhado no banco
        // (geocode_cache) entre todos os usuários, não só o cache local desse
        // componente.
        async function getPlaceLabel(lat, lng) {
          const key = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`
          if (Object.prototype.hasOwnProperty.call(geoCache.current, key)) return geoCache.current[key]

          try {
            const { data, error } = await supabase.functions.invoke('reverse-geocode', {
              body: { lat: Number(lat), lng: Number(lng) },
            })
            if (error) throw error
            const place = data?.place || null
            geoCache.current[key] = place
            return place
          } catch (err) {
            console.error('announcement ticker geocode:', err)
            geoCache.current[key] = null
            return null
          }
        }

        const zones = zonesResult.data || []
        // Sequencial, não Promise.all — mesmo com cache no servidor, evita
        // rajadas desnecessárias quando o cache ainda tá frio pra várias
        // zonas novas ao mesmo tempo.
        const nextZoneItems = []
        for (const zone of zones) {
          if (cancelled) break
          // eslint-disable-next-line no-await-in-loop
          const place = await getPlaceLabel(zone.center_lat, zone.center_lng)
          if (place) {
            nextZoneItems.push({
              id: zone.id,
              message: `Alguém marcou uma área em ${place} ${timeAgo(zone.created_at)}`,
            })
          }
        }

        if (!cancelled) setZoneItems(nextZoneItems)
      } catch (err) {
        console.error('announcement ticker:', err)
        if (!cancelled) {
          setItems([])
          setZoneItems([])
        }
      }
    }

    load()
    const stopPolling = startVisiblePolling(load, REFRESH_MS)

    return () => {
      cancelled = true
      stopPolling()
    }
  }, [])

  const combinedItems = useMemo(() => {
    const announcements = items.map((item) => ({ id: `announcement:${item.id}`, message: item.message }))
    const zones = zoneItems.map((item) => ({ id: `zone:${item.id}`, message: item.message }))
    if (!announcements.length) return zones
    if (!zones.length) return announcements

    const merged = []
    const max = Math.max(announcements.length, zones.length)
    for (let index = 0; index < max; index += 1) {
      if (announcements[index]) merged.push(announcements[index])
      if (zones[index]) merged.push(zones[index])
    }
    return merged
  }, [items, zoneItems])

  const sessionKey = useMemo(() => {
    if (!combinedItems.length) return null
    return `zonechat-announcement-loops:${combinedItems.map((item) => item.id).join('|')}`
  }, [combinedItems])

  useEffect(() => {
    if (!sessionKey || typeof window === 'undefined' || typeof window.sessionStorage === 'undefined') {
      setLoopCount(0)
      setCurrentIndex(0)
      return
    }

    const stored = Number(window.sessionStorage.getItem(sessionKey) || 0)
    setLoopCount(Number.isFinite(stored) ? stored : 0)
    setCurrentIndex(0)
  }, [sessionKey])

  useEffect(() => {
    if (!combinedItems.length || loopCount >= MAX_SESSION_LOOPS) return undefined

    const interval = setInterval(() => {
      setCurrentIndex((current) => {
        const nextIndex = current + 1
        if (nextIndex >= combinedItems.length) {
          setLoopCount((loopCurrent) => {
            const nextLoop = loopCurrent + 1
            if (sessionKey && typeof window !== 'undefined' && typeof window.sessionStorage !== 'undefined') {
              window.sessionStorage.setItem(sessionKey, String(nextLoop))
            }
            return nextLoop
          })
          return 0
        }
        return nextIndex
      })
    }, DISPLAY_MS)

    return () => {
      clearInterval(interval)
    }
  }, [combinedItems.length, currentIndex, loopCount, sessionKey])

  const currentItem = combinedItems[currentIndex] || null

  if (!currentItem?.message || loopCount >= MAX_SESSION_LOOPS) return null

  return (
    <div
      style={{
        position: 'absolute',
        top: compact ? 58 : 68,
        left: compact ? 12 : 14,
        right: compact ? 12 : 14,
        zIndex: 950,
        overflow: 'hidden',
        background: 'rgba(10, 10, 15, 0.88)',
        border: '1px solid rgba(117, 99, 255, 0.24)',
        borderRadius: compact ? 12 : 14,
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.28)',
        pointerEvents: 'none',
      }}
      aria-label="Avisos do sistema"
    >
      <style>{`
        @keyframes zonechat-single-announcement {
          from { transform: translateX(0); }
          to { transform: translateX(-100%); }
        }
      `}</style>
      <div
        key={currentItem.id}
        style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          minWidth: 'max-content',
          paddingLeft: '100%',
          paddingRight: compact ? 18 : 20,
          paddingTop: compact ? 8 : 9,
          paddingBottom: compact ? 8 : 9,
          color: '#f3f3f7',
          fontFamily: '"DM Mono", monospace',
          fontSize: compact ? 11 : 13,
          fontWeight: 600,
          lineHeight: 1.2,
          animation: `zonechat-single-announcement ${DISPLAY_MS}ms linear 1`,
          willChange: 'transform',
        }}
      >
        {currentItem.message}
      </div>
    </div>
  )
}
