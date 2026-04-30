import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const REFRESH_MS = 5 * 60 * 1000

function durationFromText(text) {
  const seconds = Math.ceil((text?.length || 0) / 7)
  return Math.max(10, Math.min(40, seconds))
}

export default function AnnouncementTicker({ compact = false }) {
  const [items, setItems] = useState([])

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const nowIso = new Date().toISOString()
        const { data, error } = await supabase
          .from('announcements')
          .select('id, message, expires_at')
          .eq('is_active', true)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(30)

        if (error) throw error
        if (!cancelled) setItems(data || [])
      } catch (err) {
        console.error('announcement ticker:', err)
        if (!cancelled) setItems([])
      }
    }

    load()
    const interval = setInterval(load, REFRESH_MS)

    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [])

  const joined = useMemo(
    () => items.map((item) => item.message).filter(Boolean).join(`  ${'\u00B7'}  `),
    [items],
  )

  if (!joined) return null

  const duration = durationFromText(joined)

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
        @keyframes zonechat-announcement-ticker {
          from { transform: translateX(0); }
          to { transform: translateX(-100%); }
        }
      `}</style>
      <div
        style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          paddingLeft: '100%',
          paddingRight: compact ? 18 : 28,
          paddingTop: compact ? 8 : 9,
          paddingBottom: compact ? 8 : 9,
          color: '#f3f3f7',
          fontFamily: '"DM Mono", monospace',
          fontSize: compact ? 11 : 13,
          fontWeight: 600,
          lineHeight: 1.2,
          animation: `zonechat-announcement-ticker ${duration}s linear infinite`,
          willChange: 'transform',
        }}
      >
        {joined}
      </div>
    </div>
  )
}
