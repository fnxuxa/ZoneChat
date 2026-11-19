import { useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Rocket, X } from 'lucide-react'
import { toast } from 'sonner'
import CheckoutPanel from './CheckoutPanel.jsx'
import { POST_PRODUCTS, formatBRL } from '../lib/products'

export default function PostBoostModal({ post, profile, onClose, onBoosted }) {
  const expired = post?.expires_at && new Date(post.expires_at).getTime() < Date.now()
  const [productId, setProductId] = useState(expired ? 'revive_post' : 'boost_city')
  const [busy, setBusy] = useState(false)
  const product = POST_PRODUCTS.find((item) => item.id === productId) || POST_PRODUCTS[0]

  function handleApproved() {
    toast.success(`${product.label}: ativado!`)
    onBoosted?.()
    onClose?.()
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ width: '100%', maxWidth: 420, maxHeight: '90dvh', overflowY: 'auto', background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 20 }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(108,99,255,0.14)', border: '1px solid rgba(108,99,255,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Rocket size={18} color="#9f99ff" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 17 }}>Impulsionar post</h2>
            <p style={{ margin: '2px 0 0', color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              “{post?.content}”
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} style={{ background: 'none', border: 0, color: '#7a7a9a', cursor: 'pointer', padding: 4 }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: 'grid', gap: 8 }}>
          {POST_PRODUCTS.map((item) => {
            const active = item.id === productId
            return (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => setProductId(item.id)}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                  borderRadius: 14,
                  border: `1px solid ${active ? 'rgba(108,99,255,0.6)' : '#2a2a3d'}`,
                  background: active ? 'rgba(108,99,255,0.12)' : '#12121a',
                  padding: 12, cursor: 'pointer', textAlign: 'left',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>{item.label}</p>
                  <p style={{ margin: '3px 0 0', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>{item.description}</p>
                </div>
                <span style={{ color: active ? '#9f99ff' : '#b5b5cb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap' }}>
                  {formatBRL(item.price)}
                </span>
              </button>
            )
          })}
        </div>

        <p style={{ margin: '10px 0 0', color: '#7a7a9a', fontSize: 10, fontFamily: 'DM Sans, sans-serif' }}>
          Posts impulsionados aparecem com o selo “Destaque” para todo mundo.
        </p>

        <div style={{ marginTop: 14 }}>
          <CheckoutPanel
            key={product.id}
            productId={product.id}
            targetId={post.id}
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
