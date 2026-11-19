// src/components/BuyCoinsModal.jsx
//
// Compra de pacotes de moedas. Pagamento aprovado -> edge function
// 'create-coins-payment' grava coin_purchases (approved) e chama a função
// SQL credit_coin_purchase() -> credita em wallets.balance.
//
// Abra de dois lugares: botão de saldo no ChatPage, ou quando o usuário
// tenta mandar um presente sem moedas suficientes (ver GiftPicker.jsx).

import { useEffect, useId, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Coins, X, PlayCircle } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getMercadoPagoPublicKey, loadMercadoPagoSdk } from '../lib/mercadoPago'
import { COIN_PRODUCTS } from '../lib/giftsCatalog'

// Anúncio recompensado via AppLixir (rewarded video pra web) — assistir o
// vídeo até o fim credita moedas de graça, sem precisar pagar. A chave real
// vem do painel da AppLixir depois que a conta for aprovada; até lá o botão
// mostra "em breve" e não tenta abrir o player.
// https://client.applixir.com/register
const APPLIXIR_SDK_URL = 'https://cdn.applixir.com/applixir.app.v6.1.0.js'
const APPLIXIR_API_KEY = import.meta.env.VITE_APPLIXIR_API_KEY || ''
const AD_CONTAINER_ID = 'applixir-ad-container'
const AD_REWARD_COINS = 20

let applixirLoadPromise = null
function loadApplixirSdk() {
  if (typeof window === 'undefined') return Promise.reject(new Error('sem window'))
  if (window.initializeAndOpenPlayer) return Promise.resolve()
  if (applixirLoadPromise) return applixirLoadPromise
  applixirLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = APPLIXIR_SDK_URL
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('Falha ao carregar o player de anúncio'))
    document.head.appendChild(script)
  })
  return applixirLoadPromise
}

export default function BuyCoinsModal({ profile, onClose, onPurchased }) {
  const [selectedProduct, setSelectedProduct] = useState(COIN_PRODUCTS[1])
  const [checkingOut, setCheckingOut] = useState(false)
  const [brickReady, setBrickReady] = useState(false)
  const [paymentResult, setPaymentResult] = useState(null)
  const [pixEmail, setPixEmail] = useState(profile?.email || '')
  const [watchingAd, setWatchingAd] = useState(false)
  const pixResultRef = useRef(null)
  const brickRef = useRef(null)
  const brickId = useId().replace(/:/g, '')

  const pixCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code || ''
  const pixQrCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code_base64 || ''

  function handleApproved(coins) {
    toast.success(`${coins} moedas creditadas`)
    onPurchased?.(coins)
  }

  async function handleWatchAd() {
    if (watchingAd) return
    if (!APPLIXIR_API_KEY) {
      toast.info('Anúncios recompensados chegam em breve por aqui.')
      return
    }

    setWatchingAd(true)
    let adViewId = null
    try {
      const { data, error } = await supabase.rpc('request_rewarded_ad')
      if (error) throw error
      adViewId = data

      await loadApplixirSdk()

      window.initializeAndOpenPlayer({
        apiKey: APPLIXIR_API_KEY,
        injectionElementId: AD_CONTAINER_ID,
        adStatusCallbackFn: async (status) => {
          if (status?.type === 'complete') {
            try {
              const { data: newBalance, error: completeError } = await supabase.rpc('complete_rewarded_ad', { p_ad_view_id: adViewId })
              if (completeError) throw completeError
              handleApproved(AD_REWARD_COINS)
            } catch (err) {
              console.error('complete_rewarded_ad:', err)
              toast.error('Assistiu o vídeo, mas não deu pra creditar agora. Tenta de novo.')
            } finally {
              setWatchingAd(false)
            }
          } else if (status?.type === 'allAdsCompleted') {
            // dispara ao final de qualquer anúncio, inclusive quando não teve
            // vídeo disponível — não é sinal de recompensa, só de "acabou"
            setWatchingAd(false)
          } else if (status?.type === 'skipped' || status?.type === 'manuallyEnded') {
            toast.info('Assista o vídeo até o fim para ganhar as moedas.')
            setWatchingAd(false)
          }
        },
        adErrorCallbackFn: (error) => {
          console.error('Applixir ad error:', error?.getError?.() || error)
          toast.error('Não tem anúncio disponível agora, tenta de novo mais tarde.')
          setWatchingAd(false)
        },
      })
    } catch (err) {
      console.error('handleWatchAd:', err)
      const msg = String(err?.message || '')
      if (msg.includes('daily_cap_reached')) {
        toast.info('Você já assistiu o máximo de anúncios hoje. Volta amanhã!')
      } else {
        toast.error('Não foi possível carregar o anúncio agora')
      }
      setWatchingAd(false)
    }
  }

  useEffect(() => {
    setBrickReady(false)
    setPaymentResult(null)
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
        brickRef.current?.unmount?.()
        brickRef.current = await bricksBuilder.create('payment', brickId, {
          initialization: { amount: selectedProduct.priceBRL },
          customization: {
            visual: { style: { theme: 'dark' } },
            paymentMethods: { creditCard: 'all', debitCard: 'all', maxInstallments: 1 },
          },
          callbacks: {
            onReady: () => setBrickReady(true),
            onSubmit: ({ formData }) => {
              setCheckingOut(true)
              return supabase.functions.invoke('create-coins-payment', {
                body: { formData, productId: selectedProduct.id },
              }).then(({ data, error }) => {
                if (error) throw error
                setPaymentResult(data)
                if (data?.status === 'approved') {
                  handleApproved(selectedProduct.coins)
                } else if (data?.status === 'pending' || data?.status === 'in_process') {
                  toast.info('Pagamento pendente. As moedas caem quando aprovar.')
                } else {
                  toast.error('Pagamento não aprovado')
                }
              }).catch(async (err) => {
                let detail = err?.message || 'Erro desconhecido'
                try {
                  const context = await err.context?.json?.()
                  detail = context?.details?.message || context?.message || context?.error || detail
                } catch { /* ignore */ }
                toast.error(`Pagamento falhou: ${detail}`)
                throw err
              }).finally(() => setCheckingOut(false))
            },
            onError: (error) => console.error('coins brick error:', error),
          },
        })
      } catch (err) {
        console.error('renderBrick (coins):', err)
        toast.error('Não foi possível carregar o checkout')
      }
    }

    renderBrick()
    return () => {
      cancelled = true
      brickRef.current?.unmount?.()
      brickRef.current = null
    }
  }, [brickId, selectedProduct])

  async function createPixPayment() {
    const email = pixEmail.trim()
    if (!email || !email.includes('@')) {
      toast.error('Informe um e-mail válido para gerar o Pix')
      return
    }

    setCheckingOut(true)
    try {
      const { data, error } = await supabase.functions.invoke('create-coins-payment', {
        body: {
          productId: selectedProduct.id,
          formData: { payment_method_id: 'pix', payer: { email } },
        },
      })
      if (error) throw error
      setPaymentResult(data)
      if (data?.status === 'approved') {
        handleApproved(selectedProduct.coins)
      } else {
        toast.success('Pix gerado. Pague pelo QR Code ou cópia e cola.')
        setTimeout(() => pixResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
      }
    } catch (err) {
      let detail = err?.message || 'Erro desconhecido'
      try {
        const context = await err.context?.json?.()
        detail = context?.details?.message || context?.message || context?.error || detail
      } catch { /* ignore */ }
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

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 2300, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ width: '100%', maxWidth: 420, maxHeight: '88dvh', overflowY: 'auto', background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(255,209,102,0.12)', border: '1px solid rgba(255,209,102,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Coins size={18} color="#ffd166" />
            </div>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 17 }}>Comprar moedas</h2>
          </div>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
          {COIN_PRODUCTS.map((product) => (
            <button
              key={product.id}
              type="button"
              onClick={() => setSelectedProduct(product)}
              style={{
                padding: '12px 10px',
                borderRadius: 12,
                textAlign: 'left',
                border: `1px solid ${selectedProduct.id === product.id ? 'rgba(255,209,102,0.55)' : '#2a2a3d'}`,
                background: selectedProduct.id === product.id ? 'rgba(255,209,102,0.10)' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <p style={{ margin: 0, color: '#e8e8f0', fontSize: 14, fontFamily: 'DM Sans, sans-serif', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 5 }}>
                {product.coins}
                <Coins size={13} color="#ffd166" />
              </p>
              <p style={{ margin: '2px 0 0', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
                R$ {product.priceBRL.toFixed(2).replace('.', ',')}
              </p>
              {product.badge && (
                <p style={{ margin: '3px 0 0', color: '#00d4aa', fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
                  {product.badge}
                </p>
              )}
            </button>
          ))}
        </div>

        <button
          onClick={handleWatchAd}
          disabled={watchingAd}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, width: '100%',
            padding: '11px 0', borderRadius: 12, marginBottom: 16,
            border: '1px solid rgba(108,99,255,0.3)', background: 'rgba(108,99,255,0.08)',
            color: '#9f99ff', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, cursor: 'pointer',
            opacity: watchingAd ? 0.6 : 1,
          }}
        >
          <PlayCircle size={16} />
          {watchingAd ? 'Carregando anúncio...' : `Assistir vídeo e ganhar ${AD_REWARD_COINS} moedas grátis`}
        </button>
        <div id={AD_CONTAINER_ID} />

        <div style={{ padding: 12, borderRadius: 14, background: 'rgba(0,212,170,0.07)', border: '1px solid rgba(0,212,170,0.18)' }}>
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
            {checkingOut ? 'Gerando...' : `Gerar Pix — R$ ${selectedProduct.priceBRL.toFixed(2).replace('.', ',')}`}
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
    </div>
  )
}
