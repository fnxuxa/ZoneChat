// src/components/ProfileBoostModal.jsx
//
// "Fica em primeiro por 30 min - R$2,90". Mesmo padrão de checkout do
// PremiumPassModal.jsx (Mercado Pago Bricks + Pix), só que mais barato e
// rápido — pensado pra impulso de sexta à noite, não assinatura.
//
// Fluxo: usuário paga -> edge function 'create-boost-payment' aprova no MP,
// grava profile_boosts (payment_status='approved') e chama a função SQL
// activate_profile_boost() -> profiles.boost_until atualizado -> a lista
// "Pessoas" já ordena por isso (ver patch em PeoplePage.jsx).

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { Rocket } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getMercadoPagoPublicKey, loadMercadoPagoSdk } from '../lib/mercadoPago'

const BOOST_PRICE = 2.9
const BOOST_MINUTES = 30

const BOOST_BENEFITS = [
  'Vai pro topo da lista "Pessoas" da sua área',
  'Selo de destaque roxo por 30 minutos',
  'Ótimo pra picos de movimento (sexta à noite, fim de semana)',
]

export default function ProfileBoostModal({ profile, onClose, onBoosted }) {
  const [checkingOut, setCheckingOut] = useState(false)
  const [brickReady, setBrickReady] = useState(false)
  const [paymentResult, setPaymentResult] = useState(null)
  const [pixEmail, setPixEmail] = useState(profile?.email || '')
  const pixResultRef = useRef(null)
  const brickRef = useRef(null)
  const brickId = useId().replace(/:/g, '')

  const pixCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code || ''
  const pixQrCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code_base64 || ''

  function handleApproved() {
    toast.success(`Perfil em destaque por ${BOOST_MINUTES} min`)
    onBoosted?.()
    setTimeout(() => window.location.reload(), 1200)
  }

  useEffect(() => {
    let cancelled = false

    async function renderBrick() {
      const publicKey = getMercadoPagoPublicKey()
      if (!publicKey) {
        toast.error('Configure VITE_MERCADO_PAGO_PUBLIC_KEY no .env')
        return
      }

      try {
        const MercadoPago = await loadMercadoPagoSdk()
        if (cancelled) return
        const mp = new MercadoPago(publicKey, { locale: 'pt-BR' })
        const bricksBuilder = mp.bricks()
        brickRef.current = await bricksBuilder.create('payment', brickId, {
          initialization: { amount: BOOST_PRICE },
          customization: {
            visual: { style: { theme: 'dark' } },
            paymentMethods: { creditCard: 'all', debitCard: 'all', maxInstallments: 1 },
          },
          callbacks: {
            onReady: () => setBrickReady(true),
            onSubmit: ({ formData }) => {
              setCheckingOut(true)
              return supabase.functions.invoke('create-boost-payment', {
                body: { formData, durationMinutes: BOOST_MINUTES },
              }).then(({ data, error }) => {
                if (error) throw error
                setPaymentResult(data)
                if (data?.status === 'approved') {
                  handleApproved()
                } else if (data?.status === 'pending' || data?.status === 'in_process') {
                  toast.info('Pagamento pendente. O destaque libera quando aprovar.')
                } else {
                  toast.error('Pagamento não aprovado')
                }
              }).catch(async (err) => {
                let detail = err?.message || 'Erro desconhecido'
                try {
                  const context = await err.context?.json?.()
                  detail = context?.details?.message || context?.message || context?.error || detail
                  console.error('boost payment:', context)
                } catch {
                  console.error('boost payment:', err)
                }
                toast.error(`Pagamento falhou: ${detail}`)
                throw err
              }).finally(() => setCheckingOut(false))
            },
            onError: (error) => console.error('boost brick error:', error),
          },
        })
      } catch (err) {
        console.error('renderBrick (boost):', err)
        toast.error('Não foi possível carregar o checkout')
      }
    }

    renderBrick()
    return () => {
      cancelled = true
      brickRef.current?.unmount?.()
      brickRef.current = null
    }
  }, [brickId])

  async function createPixPayment() {
    const email = pixEmail.trim()
    if (!email || !email.includes('@')) {
      toast.error('Informe um e-mail válido para gerar o Pix')
      return
    }

    setCheckingOut(true)
    try {
      const { data, error } = await supabase.functions.invoke('create-boost-payment', {
        body: {
          durationMinutes: BOOST_MINUTES,
          formData: { payment_method_id: 'pix', payer: { email } },
        },
      })
      if (error) throw error
      setPaymentResult(data)
      if (data?.status === 'approved') {
        handleApproved()
      } else {
        toast.success('Pix gerado. Pague pelo QR Code ou cópia e cola.')
        setTimeout(() => pixResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
      }
    } catch (err) {
      let detail = err?.message || 'Erro desconhecido'
      try {
        const context = await err.context?.json?.()
        detail = context?.details?.message || context?.message || context?.error || detail
        console.error('boost pix:', context)
      } catch {
        console.error('boost pix:', err)
      }
      toast.error(`Pix falhou: ${detail}`)
    } finally {
      setCheckingOut(false)
    }
  }

  async function copyPixCode() {
    if (!pixCode) return
    try {
      await navigator.clipboard.writeText(pixCode)
      toast.success('Código Pix copiado')
    } catch {
      toast.error('Não foi possível copiar. Selecione o código manualmente.')
    }
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ width: '100%', maxWidth: 420, maxHeight: '88dvh', overflowY: 'auto', background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(108,99,255,0.14)', border: '1px solid rgba(108,99,255,0.32)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Rocket size={18} color="#9f99ff" />
          </div>
          <div>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 17 }}>
              Impulsionar perfil - R$ {BOOST_PRICE.toFixed(2).replace('.', ',')}
            </h2>
            <p style={{ margin: 0, color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', fontSize: 11 }}>Fica em primeiro por {BOOST_MINUTES} minutos.</p>
          </div>
        </div>

        {BOOST_BENEFITS.map((item) => (
          <div key={item} style={{ display: 'flex', gap: 9, alignItems: 'center', marginTop: 9, color: '#d8d8e4', fontFamily: 'DM Sans, sans-serif', fontSize: 13 }}>
            <span style={{ width: 7, height: 7, borderRadius: 99, background: '#9f99ff', flexShrink: 0 }} />
            {item}
          </div>
        ))}

        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button onClick={onClose} disabled={checkingOut} className="btn-ghost flex-1">Agora não</button>
        </div>

        <div style={{ marginTop: 18, padding: 12, borderRadius: 14, background: 'rgba(108,99,255,0.07)', border: '1px solid rgba(108,99,255,0.18)' }}>
          <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Pix imediato</p>
          <p style={{ margin: '4px 0 10px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
            Gere o QR Code e conclua o pagamento pelo app do seu banco.
          </p>
          <input
            type="email"
            value={pixEmail}
            onChange={e => setPixEmail(e.target.value)}
            placeholder="seu@email.com"
            className="input-field"
            style={{ marginBottom: 10 }}
          />
          <button onClick={createPixPayment} disabled={checkingOut} className="btn-primary w-full">
            {checkingOut ? 'Gerando...' : 'Gerar QR Code Pix'}
          </button>
        </div>

        {pixQrCode && (
          <div ref={pixResultRef} style={{ marginTop: 14, padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid #2a2a3d' }}>
            <p style={{ margin: '0 0 8px', color: '#e8e8f0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Pix gerado</p>
            <img loading="lazy" decoding="async"
              alt="QR Code Pix"
              src={`data:image/png;base64,${pixQrCode}`}
              style={{ width: 160, height: 160, display: 'block', margin: '0 auto 10px', borderRadius: 8 }}
            />
            <button onClick={copyPixCode} className="btn-primary w-full" style={{ marginBottom: 10 }}>
              Copiar código Pix
            </button>
            <textarea readOnly value={pixCode} className="input-field" style={{ minHeight: 76, fontSize: 11 }} />
          </div>
        )}

        {!pixQrCode && (
          <>
            <p style={{ margin: '14px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif', textAlign: 'center' }}>
              Cartão de crédito/débito
            </p>
            <div id={brickId} style={{ marginTop: 18, minHeight: brickReady ? 0 : 160 }} />
          </>
        )}
      </motion.div>
    </div>,
    document.body
  )
}
