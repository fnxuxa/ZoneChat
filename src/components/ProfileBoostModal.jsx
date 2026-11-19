// src/components/ProfileBoostModal.jsx
//
// Boost de perfil: o perfil aparece na faixa "Em destaque agora" no topo do
// mural (cidade, estado e Brasil). Pagamento pela edge function
// 'create-boost-payment' (preco decidido no servidor por duracao), que grava
// profile_boosts e chama activate_profile_boost() -> profiles.boost_until.

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Rocket, X } from 'lucide-react'
import { toast } from 'sonner'
import CheckoutPanel from './CheckoutPanel.jsx'
import { BOOST_PLANS, formatBRL } from '../lib/products'

const BOOST_BENEFITS = [
  'Sua foto no topo do mural, na faixa "Em destaque agora"',
  'Aparece pra quem olha sua cidade, seu estado e o Brasil',
  'Quem toca vê seu perfil e já pode te chamar no privado',
  'Você vê quantas pessoas abriram seu perfil pelo destaque',
]

export default function ProfileBoostModal({ profile, onClose, onBoosted }) {
  const [minutes, setMinutes] = useState(30)
  const [busy, setBusy] = useState(false)
  const plan = BOOST_PLANS.find((item) => item.minutes === minutes) || BOOST_PLANS[0]

  function handleApproved() {
    toast.success(`Perfil em destaque por ${plan.label}`)
    onBoosted?.()
    setTimeout(() => window.location.reload(), 1200)
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ width: '100%', maxWidth: 420, maxHeight: '90dvh', overflowY: 'auto', background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 20 }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 12 }}>
          <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(159,153,255,0.12)', border: '1px solid rgba(159,153,255,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Rocket size={18} color="#c4bfff" />
          </div>
          <div style={{ flex: 1 }}>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 17 }}>Perfil em destaque</h2>
            <p style={{ margin: '2px 0 0', color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', fontSize: 11 }}>
              Apareça primeiro pra quem abre o mural e receba mais conversas.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fechar" style={{ background: 'none', border: 0, color: '#7a7a9a', cursor: 'pointer', width: 36, height: 36, margin: '-8px -8px 0 0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={16} />
          </button>
        </div>

        {BOOST_BENEFITS.map((item) => (
          <div key={item} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginTop: 8, color: '#d8d8e4', fontFamily: 'DM Sans, sans-serif', fontSize: 13 }}>
            <span style={{ width: 7, height: 7, borderRadius: 99, background: '#9f99ff', flexShrink: 0, marginTop: 6 }} />
            {item}
          </div>
        ))}

        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${BOOST_PLANS.length}, 1fr)`, gap: 8, marginTop: 18 }}>
          {BOOST_PLANS.map((item) => {
            const active = item.minutes === minutes
            return (
              <button
                key={item.minutes}
                type="button"
                disabled={busy}
                onClick={() => setMinutes(item.minutes)}
                style={{
                  position: 'relative', borderRadius: 14, cursor: 'pointer', textAlign: 'center', padding: '14px 6px 10px',
                  border: `1px solid ${active ? 'rgba(159,153,255,0.7)' : '#2a2a3d'}`,
                  background: active ? 'rgba(159,153,255,0.12)' : '#12121a',
                }}
              >
                {item.badge && (
                  <span style={{ position: 'absolute', top: -8, left: '50%', transform: 'translateX(-50%)', whiteSpace: 'nowrap', fontSize: 9, fontWeight: 700, fontFamily: 'DM Sans, sans-serif', color: '#0a0a0f', background: '#c4bfff', borderRadius: 99, padding: '2px 6px' }}>
                    {item.badge}
                  </span>
                )}
                <p style={{ margin: 0, color: '#e8e8f0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>{item.label}</p>
                <p style={{ margin: '4px 0 0', color: active ? '#c4bfff' : '#b5b5cb', fontSize: 15, fontFamily: 'Syne, sans-serif', fontWeight: 700 }}>{formatBRL(item.price)}</p>
              </button>
            )
          })}
        </div>

        <div style={{ marginTop: 16 }}>
          <CheckoutPanel
            key={plan.minutes}
            endpoint="create-boost-payment"
            extraBody={{ durationMinutes: plan.minutes }}
            productId={`profile_boost_${plan.minutes}`}
            amount={plan.price}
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
