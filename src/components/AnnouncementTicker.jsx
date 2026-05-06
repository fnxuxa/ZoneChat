import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const REFRESH_MS = 5 * 60 * 1000
const MAX_SESSION_LOOPS = 3
const DISPLAY_MS = 5000
const TRANSITION_MS = 320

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
  const [visibleMessage, setVisibleMessage] = useState('')
  const [phase, setPhase] = useState('idle')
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

        async function getPlaceLabel(lat, lng) {
          const key = `${Number(lat).toFixed(2)},${Number(lng).toFixed(2)}`
          if (Object.prototype.hasOwnProperty.call(geoCache.current, key)) return geoCache.current[key]

          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`)
            const data = await res.json()
            const place =
              data.address?.city ||
              data.address?.town ||
              data.address?.village ||
              data.address?.suburb ||
              data.address?.state ||
              null
            geoCache.current[key] = place
            return place
          } catch {
            geoCache.current[key] = null
            return null
          }
        }

        const zones = zonesResult.data || []
        const nextZoneItems = await Promise.all(zones.map(async (zone) => {
          const place = await getPlaceLabel(zone.center_lat, zone.center_lng)
          if (!place) return null

          return {
            id: zone.id,
            message: `Alguém marcou uma área em ${place} ${timeAgo(zone.created_at)}`,
          }
        }))

        if (!cancelled) setZoneItems(nextZoneItems.filter(Boolean))
      } catch (err) {
        console.error('announcement ticker:', err)
        if (!cancelled) {
          setItems([])
          setZoneItems([])
        }
      }
    }

    load()
    const interval = setInterval(load, REFRESH_MS)

    return () => {
      cancelled = true
      clearInterval(interval)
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
      setVisibleMessage('')
      setPhase('idle')
      return
    }

    const stored = Number(window.sessionStorage.getItem(sessionKey) || 0)
    setLoopCount(Number.isFinite(stored) ? stored : 0)
    setCurrentIndex(0)
    setVisibleMessage(combinedItems[0]?.message || '')
    setPhase('enter')
  }, [sessionKey])

  useEffect(() => {
    if (!combinedItems.length || loopCount >= MAX_SESSION_LOOPS) return undefined

    const exitTimer = setTimeout(() => {
      setPhase('exit')
    }, Math.max(1000, DISPLAY_MS - TRANSITION_MS))

    const switchTimer = setTimeout(() => {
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
      clearTimeout(exitTimer)
      clearTimeout(switchTimer)
    }
  }, [combinedItems.length, currentIndex, loopCount, sessionKey])

  useEffect(() => {
    const nextMessage = combinedItems[currentIndex]?.message || ''
    setVisibleMessage(nextMessage)
    if (nextMessage) {
      setPhase('enter')
    } else {
      setPhase('idle')
    }
  }, [combinedItems, currentIndex])

  if (!visibleMessage || loopCount >= MAX_SESSION_LOOPS) return null

  const transform =
    phase === 'enter'
      ? 'translateX(100%)'
      : phase === 'exit'
        ? 'translateX(-110%)'
        : 'translateX(0%)'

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
      <div
        style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          minWidth: 'max-content',
          paddingLeft: compact ? 12 : 16,
          paddingRight: compact ? 18 : 20,
          paddingTop: compact ? 8 : 9,
          paddingBottom: compact ? 8 : 9,
          color: '#f3f3f7',
          fontFamily: '"DM Mono", monospace',
          fontSize: compact ? 11 : 13,
          fontWeight: 600,
          lineHeight: 1.2,
          transform,
          transition: `transform ${phase === 'enter' ? DISPLAY_MS - TRANSITION_MS : TRANSITION_MS}ms linear`,
          willChange: 'transform',
        }}
      >
        {visibleMessage}
      </div>
    </div>
  )
}
