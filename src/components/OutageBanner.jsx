import { useEffect, useState } from 'react'
import { AlertTriangle, X } from 'lucide-react'

// Aviso "voltamos ja": aparece quando o Supabase responde 402/5xx
// (evento disparado em src/lib/supabaseClient.js) e some quando volta.
export default function OutageBanner() {
  const [active, setActive] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    function onOutage(event) {
      const next = Boolean(event.detail?.active)
      setActive(next)
      if (!next) setDismissed(false)
    }
    window.addEventListener('zonechat-outage', onOutage)
    return () => window.removeEventListener('zonechat-outage', onOutage)
  }, [])

  if (!active || dismissed) return null

  return (
    <div
      role="status"
      style={{
        position: 'fixed', left: 12, right: 12, top: 'calc(10px + env(safe-area-inset-top, 0px))', zIndex: 30000,
        maxWidth: 520, margin: '0 auto', display: 'flex', alignItems: 'flex-start', gap: 10,
        padding: '12px 14px', borderRadius: 14, background: '#2a1d0a', border: '1px solid rgba(255,169,77,0.5)',
        boxShadow: '0 12px 40px rgba(0,0,0,0.5)', fontFamily: 'DM Sans, sans-serif',
      }}
    >
      <AlertTriangle size={18} color="#ffa94d" style={{ flexShrink: 0, marginTop: 1 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, color: '#ffd8a8', fontSize: 13.5, fontWeight: 800 }}>Voltamos já!</p>
        <p style={{ margin: '2px 0 0', color: '#e8d5bd', fontSize: 12.5, lineHeight: 1.45 }}>
          O ZoneChat está instável agora. Suas conversas estão salvas: tente de novo em alguns minutos.{' '}
          <a href="https://discord.gg/RzjSqSqjxJ" target="_blank" rel="noopener noreferrer" style={{ color: '#ffd166', fontWeight: 700 }}>Avisos no Discord</a>
        </p>
      </div>
      <button type="button" aria-label="Fechar aviso" onClick={() => setDismissed(true)} style={{ width: 32, height: 32, margin: '-6px -6px 0 0', display: 'grid', placeItems: 'center', background: 'none', border: 0, color: '#ffd8a8', cursor: 'pointer' }}>
        <X size={16} />
      </button>
    </div>
  )
}
