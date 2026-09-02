// src/components/GiftPicker.jsx
//
// Abre como sheet dentro do ChatPage (mesmo z-index/padrão dos outros
// modais de conversa). Chama a RPC send_gift() no banco, que debita moedas
// e insere a mensagem tipo 'gift' na conversa numa transação só — não dá
// pra fraudar o saldo pelo client.
//
// Uso em ChatPage.jsx:
//   {showGiftPicker && (
//     <GiftPicker
//       profile={profile}
//       conversationId={conversationId}
//       receiverId={target.id}
//       onSent={() => setShowGiftPicker(false)}
//       onClose={() => setShowGiftPicker(false)}
//     />
//   )}

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Coins, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { GIFTS_CATALOG } from '../lib/giftsCatalog'
import BuyCoinsModal from './BuyCoinsModal.jsx'

export default function GiftPicker({ profile, conversationId, receiverId, onSent, onClose }) {
  const [balance, setBalance] = useState(null)
  const [loadingBalance, setLoadingBalance] = useState(true)
  const [sendingGiftId, setSendingGiftId] = useState(null)
  const [showBuyCoins, setShowBuyCoins] = useState(false)

  async function loadBalance() {
    setLoadingBalance(true)
    try {
      const { data, error } = await supabase.from('wallets').select('balance').eq('user_id', profile.id).maybeSingle()
      if (error) throw error
      setBalance(data?.balance ?? 0)
    } catch (err) {
      console.error('GiftPicker loadBalance:', err)
      setBalance(0)
    } finally {
      setLoadingBalance(false)
    }
  }

  useEffect(() => { loadBalance() }, [])

  async function handleSendGift(gift) {
    if (sendingGiftId) return
    if ((balance ?? 0) < gift.priceCoins) {
      toast.info('Moedas insuficientes pra esse presente')
      setShowBuyCoins(true)
      return
    }

    setSendingGiftId(gift.id)
    try {
      const { error } = await supabase.rpc('send_gift', {
        p_receiver_id: receiverId,
        p_conversation_id: conversationId,
        p_gift_id: gift.id,
      })
      if (error) throw error
      toast.success(`${gift.emoji} enviado!`)
      onSent?.(gift)
    } catch (err) {
      console.error('send_gift:', err)
      const msg = String(err?.message || '')
      if (msg.includes('saldo insuficiente')) {
        toast.info('Moedas insuficientes pra esse presente')
        setShowBuyCoins(true)
      } else {
        toast.error('Não foi possível enviar o presente')
      }
    } finally {
      setSendingGiftId(null)
    }
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.72)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }} onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}>
      <motion.div
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 40, opacity: 0 }}
        style={{ width: '100%', maxWidth: 460, background: '#1a1a26', border: '1px solid #2a2a3d', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: '18px 18px 22px', maxHeight: '72dvh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <p style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Mandar presente</p>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

        <button
          onClick={() => setShowBuyCoins(true)}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%',
            padding: '9px 12px', borderRadius: 12, marginBottom: 16,
            border: '1px solid rgba(255,209,102,0.25)', background: 'rgba(255,209,102,0.08)', cursor: 'pointer',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 7, color: '#ffd166', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
            <Coins size={14} />
            {loadingBalance ? 'carregando saldo...' : `${balance} moedas`}
          </span>
          <span style={{ color: '#ffd166', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 800 }}>+ comprar</span>
        </button>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 8 }}>
          {GIFTS_CATALOG.map((gift) => {
            const affordable = (balance ?? 0) >= gift.priceCoins
            return (
              <button
                key={gift.id}
                onClick={() => handleSendGift(gift)}
                disabled={sendingGiftId === gift.id}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                  padding: '10px 4px', borderRadius: 12,
                  border: '1px solid #2a2a3d', background: '#151520',
                  opacity: affordable ? 1 : 0.55,
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 24, lineHeight: 1 }}>{gift.emoji}</span>
                <span style={{ color: '#e8e8f0', fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, textAlign: 'center' }}>{gift.name}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 3, color: affordable ? '#ffd166' : '#7a7a9a', fontSize: 10, fontFamily: 'DM Mono, monospace', fontWeight: 700 }}>
                  {gift.priceCoins}
                  <Coins size={11} />
                </span>
              </button>
            )
          })}
        </div>
      </motion.div>

      {showBuyCoins && (
        <BuyCoinsModal
          profile={profile}
          onClose={() => setShowBuyCoins(false)}
          onPurchased={(coins) => { setBalance((prev) => (prev ?? 0) + coins); setShowBuyCoins(false) }}
        />
      )}
    </div>,
    document.body
  )
}
