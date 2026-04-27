import { useState } from 'react'
import { Share2, Copy, Check, X } from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { toast } from 'sonner'

/**
 * ShareZoneButton
 * Mostra um botão que abre um mini-modal com link da zona pré-selecionada.
 * Props:
 *   myZone  — { north, south, east, west } — bounds da zona ativa
 *   compact — boolean — versão menor (só ícone)
 */
export default function ShareZoneButton({ myZone, compact = false }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  if (!myZone) return null

  function buildLink() {
    const base = 'https://www.zonechat.com.br'
    const params = new URLSearchParams({
      z: `${myZone.north.toFixed(4)},${myZone.south.toFixed(4)},${myZone.east.toFixed(4)},${myZone.west.toFixed(4)}`,
    })
    return `${base}?${params}`
  }

  async function handleCopy() {
    const link = buildLink()
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      toast.success('Link copiado!')
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast.error('Não foi possível copiar')
    }
  }

  async function handleNativeShare() {
    const link = buildLink()
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'ZoneChat — entra na minha zona',
          text: 'Tô no ZoneChat agora. Entra aqui e me acha 👇',
          url: link,
        })
      } catch { /* usuário cancelou */ }
    } else {
      handleCopy()
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(o => !o)}
        title="Convidar alguém pra essa zona"
        style={{
          display: 'flex', alignItems: 'center', gap: compact ? 0 : 6,
          padding: compact ? '7px' : '7px 12px',
          borderRadius: 10,
          border: '1px solid rgba(108,99,255,0.3)',
          background: 'rgba(108,99,255,0.1)',
          color: '#9f99ff',
          fontSize: 12,
          fontFamily: 'DM Sans, sans-serif',
          fontWeight: 700,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
      >
        <Share2 size={14} />
        {!compact && <span>Convidar</span>}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            style={{
              position: 'absolute',
              bottom: 'calc(100% + 10px)',
              right: 0,
              zIndex: 9999,
              width: 270,
              background: 'rgba(18,18,28,0.98)',
              border: '1px solid rgba(108,99,255,0.25)',
              borderRadius: 16,
              boxShadow: '0 16px 48px rgba(0,0,0,0.5)',
              padding: '14px 14px 12px',
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'Syne, sans-serif', fontWeight: 700 }}>
                Chamar alguém pra sua zona
              </p>
              <button onClick={() => setOpen(false)} style={{ background: 'none', border: 0, color: '#7a7a9a', cursor: 'pointer', padding: 2, display: 'flex' }}>
                <X size={14} />
              </button>
            </div>

            <p style={{ margin: '0 0 12px', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif', lineHeight: 1.5 }}>
              Quem abrir esse link vai cair direto na sua área — sem precisar configurar nada.
            </p>

            {/* Link preview */}
            <div style={{
              background: 'rgba(255,255,255,0.04)',
              border: '1px solid rgba(255,255,255,0.08)',
              borderRadius: 10,
              padding: '8px 10px',
              marginBottom: 10,
              fontSize: 10,
              fontFamily: 'DM Mono, monospace',
              color: '#7a7a9a',
              wordBreak: 'break-all',
            }}>
              zonechat.com.br?z=...
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={handleCopy}
                style={{
                  flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                  padding: '9px 0', borderRadius: 10,
                  border: '1px solid rgba(108,99,255,0.3)',
                  background: copied ? 'rgba(0,212,170,0.15)' : 'rgba(108,99,255,0.15)',
                  color: copied ? '#00d4aa' : '#9f99ff',
                  fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, cursor: 'pointer',
                }}
              >
                {copied ? <Check size={13} /> : <Copy size={13} />}
                {copied ? 'Copiado!' : 'Copiar link'}
              </button>

              {typeof navigator !== 'undefined' && navigator.share && (
                <button
                  onClick={handleNativeShare}
                  style={{
                    flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                    padding: '9px 0', borderRadius: 10,
                    border: '1px solid rgba(0,212,170,0.3)',
                    background: 'rgba(0,212,170,0.1)',
                    color: '#00d4aa',
                    fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  <Share2 size={13} />
                  Compartilhar
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
