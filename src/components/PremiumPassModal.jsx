import { useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Crown, X } from 'lucide-react'
import { toast } from 'sonner'
import CheckoutPanel from './CheckoutPanel.jsx'
import { PASS_PRODUCTS, PREMIUM_BENEFITS, formatBRL } from '../lib/products'

export default function PremiumPassModal({ profile, onClose, reason = '' }) {
  const [productId, setProductId] = useState('pass_24h')
  const [busy, setBusy] = useState(false)
  const product = PASS_PRODUCTS.find((item) => item.id === productId) || PASS_PRODUCTS[0]

  function handleApproved() {
    toast.success(`Premium liberado por ${product.label}`)
    setTimeout(() => window.location.reload(), 1200)
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ width: '100%', maxWidth: 420, maxHeight: '90dvh', overflowY: 'auto', background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 20 }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 14 }}>
          <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(255,169,77,0.12)', border: '1px solid rgba(255,169,77,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Crown size={18} color="#ffa94d" />
          </div>
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 17 }}>ZoneChat Premium</h2>
            <p style={{ margin: '2px 0 0', color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', fontSize: 11 }}>
              {reason || 'Postar e conversar na sua cidade continua grátis.'}
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} style={{ background: 'none', border: 0, color: '#7a7a9a', cursor: 'pointer', padding: 4 }}>
            <X size={16} />
          </button>
        </div>

        {PREMIUM_BENEFITS.map((item) => (
          <div key={item} style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 8, color: '#d8d8e4', fontFamily: 'DM Sans, sans-serif', fontSize: 13 }}>
            <span style={{ width: 7, height: 7, borderRadius: 99, background: '#00d4aa', flexShrink: 0 }} />
            {item}
          </div>
        ))}

        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${PASS_PRODUCTS.length}, 1fr)`, gap: 8, marginTop: 18 }}>
          {PASS_PRODUCTS.map((item) => {
            const active = item.id === productId
            return (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => setProductId(item.id)}
                style={{
                  position: 'relative',
                  borderRadius: 14,
                  border: `1px solid ${active ? 'rgba(255,209,102,0.6)' : '#2a2a3d'}`,
                  background: active ? 'rgba(255,209,102,0.08)' : '#12121a',
                  padding: '14px 6px 10px',
                  cursor: 'pointer',
                  textAlign: 'center',
                }}
              >
                {item.badge && (
                  <span style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap', fontSize: 9, fontWeight: 700, fontFamily: 'DM Sans, sans-serif', color: '#0a0a0f', background: '#ffd166', borderRadius: 99, padding: '2px 6px' }}>
                    {item.badge}
                  </span>
                )}
                <p style={{ margin: 0, color: '#e8e8f0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>{item.label}</p>
                <p style={{ margin: '4px 0 0', color: active ? '#ffd166' : '#b5b5cb', fontSize: 14, fontFamily: 'Syne, sans-serif', fontWeight: 700 }}>{formatBRL(item.price)}</p>
              </button>
            )
          })}
        </div>

        <div style={{ marginTop: 16 }}>
          <CheckoutPanel
            key={product.id}
            productId={product.id}
            amount={product.price}
            email={profile?.email || ''}
            onApproved={handleApproved}
            onBusyChange={setBusy}
          />
        </div>
      </motion.div>
    </div>,
    document.body
  )
}
