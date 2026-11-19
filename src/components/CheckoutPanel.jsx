import { useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getMercadoPagoPublicKey, loadMercadoPagoSdk } from '../lib/mercadoPago'

async function readFunctionError(err, label) {
  let detail = err?.message || 'Erro desconhecido'
  try {
    const context = await err.context?.json?.()
    detail = context?.details?.message || context?.message || context?.error || detail
    console.error(label, context)
  } catch {
    console.error(label, err)
  }
  return detail
}

// Checkout do Mercado Pago (Payment Brick + Pix) para qualquer produto do
// catalogo. O preco real e definido no servidor a partir de productId.
// Use key={productId} no pai para remontar o Brick ao trocar de produto.
export default function CheckoutPanel({ productId, targetId = null, amount, email = '', onApproved, onBusyChange, endpoint = 'create-premium-payment', extraBody = null }) {
  const extraKey = JSON.stringify(extraBody || {})
  const [busy, setBusy] = useState(false)
  const [brickReady, setBrickReady] = useState(false)
  const [paymentResult, setPaymentResult] = useState(null)
  const [pixEmail, setPixEmail] = useState(email)
  const pixResultRef = useRef(null)
  const brickRef = useRef(null)
  const onApprovedRef = useRef(onApproved)
  const brickId = `mp-brick-${useId().replace(/:/g, '')}`

  useEffect(() => { onApprovedRef.current = onApproved }, [onApproved])
  useEffect(() => { onBusyChange?.(busy) }, [busy, onBusyChange])

  const pixCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code || ''
  const pixQrCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code_base64 || ''

  function handleResult(data, { pix = false } = {}) {
    setPaymentResult(data)
    if (data?.status === 'approved') {
      onApprovedRef.current?.(data)
    } else if (pix) {
      toast.success('Pix gerado. Pague pelo QR Code ou copia e cola.')
      setTimeout(() => pixResultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80)
    } else if (data?.status === 'pending' || data?.status === 'in_process') {
      toast.info('Pagamento pendente. Liberamos assim que o Mercado Pago aprovar.')
    } else {
      toast.error('Pagamento não aprovado')
    }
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
        brickRef.current = await mp.bricks().create('payment', brickId, {
          initialization: { amount },
          customization: {
            visual: { style: { theme: 'dark' } },
            paymentMethods: { creditCard: 'all', debitCard: 'all', maxInstallments: 1 },
          },
          callbacks: {
            onReady: () => setBrickReady(true),
            onSubmit: ({ formData }) => {
              setBusy(true)
              return supabase.functions.invoke(endpoint, {
                body: { ...(extraBody || {}), formData, productId, targetId },
              }).then(({ data, error }) => {
                if (error) throw error
                handleResult(data)
              }).catch(async (err) => {
                toast.error(`Pagamento falhou: ${await readFunctionError(err, 'checkout card:')}`)
                throw err
              }).finally(() => setBusy(false))
            },
            onError: (error) => console.error('payment brick error:', error),
          },
        })
        if (cancelled) brickRef.current?.unmount?.()
      } catch (err) {
        console.error('renderBrick:', err)
        if (!cancelled) toast.error('Não foi possível carregar o checkout')
      }
    }

    renderBrick()
    return () => {
      cancelled = true
      brickRef.current?.unmount?.()
      brickRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brickId, productId, targetId, amount, endpoint, extraKey])

  async function createPixPayment() {
    const value = pixEmail.trim()
    if (!value || !value.includes('@')) {
      toast.error('Informe um e-mail válido para gerar o Pix')
      return
    }
    setBusy(true)
    try {
      const { data, error } = await supabase.functions.invoke(endpoint, {
        body: {
          ...(extraBody || {}),
          productId,
          targetId,
          formData: { payment_method_id: 'pix', payer: { email: value } },
        },
      })
      if (error) throw error
      handleResult(data, { pix: true })
    } catch (err) {
      toast.error(`Pix falhou: ${await readFunctionError(err, 'checkout pix:')}`)
    } finally {
      setBusy(false)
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
    <div>
      <div style={{ padding: 12, borderRadius: 14, background: 'rgba(0,212,170,0.07)', border: '1px solid rgba(0,212,170,0.18)' }}>
        <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Pix imediato</p>
        <p style={{ margin: '4px 0 10px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
          Gere o QR Code e pague pelo app do seu banco. Libera assim que o pagamento cair.
        </p>
        <input
          type="email"
          value={pixEmail}
          onChange={(event) => setPixEmail(event.target.value)}
          placeholder="seu@email.com"
          className="input-field"
          style={{ marginBottom: 10 }}
        />
        <button type="button" onClick={createPixPayment} disabled={busy} className="btn-primary w-full">
          {busy ? 'Processando...' : 'Gerar QR Code Pix'}
        </button>
      </div>

      {pixQrCode ? (
        <div ref={pixResultRef} style={{ marginTop: 14, padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid #2a2a3d' }}>
          <p style={{ margin: '0 0 8px', color: '#e8e8f0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Pix gerado</p>
          <img
            alt="QR Code Pix"
            src={`data:image/png;base64,${pixQrCode}`}
            style={{ width: 160, height: 160, display: 'block', margin: '0 auto 10px', borderRadius: 8 }}
          />
          <button type="button" onClick={copyPixCode} className="btn-primary w-full" style={{ marginBottom: 10 }}>
            Copiar código Pix
          </button>
          <textarea readOnly value={pixCode} className="input-field" style={{ minHeight: 76, fontSize: 11 }} />
        </div>
      ) : (
        <>
          <p style={{ margin: '14px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif', textAlign: 'center' }}>
            {brickReady ? 'Ou pague com cartão de crédito/débito' : 'Carregando cartão...'}
          </p>
          <div id={brickId} style={{ marginTop: 12, minHeight: brickReady ? 0 : 120 }} />
        </>
      )}
    </div>
  )
}
