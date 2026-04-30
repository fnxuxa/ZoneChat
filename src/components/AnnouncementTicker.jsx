import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabaseClient'

const REFRESH_MS = 5 * 60 * 1000

function durationFromText(text) {
  const seconds = Math.ceil((text?.length || 0) / 7)
  return Math.max(10, Math.min(40, seconds))
}

export default function AnnouncementTicker() {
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

  const joined = useMemo(() => items.map((item) => item.message).filter(Boolean).join('  ·  '), [items])

  if (!joined) return null

  const duration = durationFromText(joined)

  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 10,
        overflow: 'hidden',
        background: 'rgba(10, 10, 15, 0.82)',
        borderBottom: '1px solid rgba(255,255,255,0.08)',
        pointerEvents: 'none',
      }}
      aria-label="Avisos do sistema"
    >
      <style>{`
        @keyframes zonechat-announcement-ticker {
          from { transform: translateX(100%); }
          to { transform: translateX(-100%); }
        }
      `}</style>
      <div
        style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          padding: '8px 0',
          color: '#f3f3f7',
          fontFamily: '"DM Mono", monospace',
          fontSize: 11,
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
