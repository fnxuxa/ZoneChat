// src/components/SponsoredEventModal.jsx
//
// Checkout self-service pra anunciar um comércio/evento com destaque no mapa.
// Fluxo: usuário toca um ponto no mapa (mapMode = 'create_sponsored_event',
// ver patch em MapPage.jsx) -> esse modal abre com lat/lng escolhidos ->
// preenche nome, foto opcional, escolhe quantos dias -> paga (Pix ou cartão,
// mesmo Brick do PremiumPassModal.jsx) -> create-sponsored-event-payment
// cria o map_events com is_sponsored=true assim que aprovar.

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X, Star, ImagePlus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getMercadoPagoPublicKey, loadMercadoPagoSdk } from '../lib/mercadoPago'
import { compressImageFile, MAP_PHOTO_COMPRESS } from '../lib/imageCompress'

// Mesmos IDs/preços/dias da edge function create-sponsored-event-payment —
// se mudar um lado, muda o outro também. Ajuste os valores de 7 e 30 dias
// (são uma estimativa proporcional aos dois preços que você passou).
const SPONSOR_TIERS = [
  { id: '3d', days: 3, price: 500, label: '3 dias' },
  { id: '5d', days: 5, price: 700, label: '5 dias' },
  { id: '7d', days: 7, price: 900, label: '1 semana' },
  { id: '30d', days: 30, price: 2500, label: '1 mês' },
]

const ACCEPTED_IMAGE = ['image/jpeg', 'image/png', 'image/webp']
const MAX_PHOTO_MB = 8

export default function SponsoredEventModal({ profile, lat, lng, onClose, onCreated }) {
  const [title, setTitle] = useState('')
  const [sponsorName, setSponsorName] = useState('')
  const [tierId, setTierId] = useState(SPONSOR_TIERS[0].id)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [checkingOut, setCheckingOut] = useState(false)
  const [brickReady, setBrickReady] = useState(false)
  const [paymentResult, setPaymentResult] = useState(null)
  const [pixEmail, setPixEmail] = useState(profile?.email || '')
  const pixResultRef = useRef(null)
  const brickRef = useRef(null)
  const brickId = useId().replace(/:/g, '')

  const tier = SPONSOR_TIERS.find((t) => t.id === tierId) || SPONSOR_TIERS[0]
  const pixCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code || ''
  const pixQrCode = paymentResult?.point_of_interaction?.transaction_data?.qr_code_base64 || ''

  function handlePhotoChange(e) {
    const picked = e.target.files?.[0]
    if (!picked) return
    if (!ACCEPTED_IMAGE.includes(picked.type)) { toast.error('Formato não aceito (use JPG, PNG ou WEBP)'); return }
    if (picked.size / 1024 / 1024 > MAX_PHOTO_MB) { toast.error(`Máx ${MAX_PHOTO_MB}MB`); return }
    setPhotoFile(picked)
    setPhotoPreview(URL.createObjectURL(picked))
  }

  async function uploadPhotoIfNeeded() {
    if (!photoFile) return null
    setUploadingPhoto(true)
    try {
      const upPhoto = await compressImageFile(photoFile, MAP_PHOTO_COMPRESS)
          const ext = upPhoto.name?.split('.').pop() || 'jpg'
      const storagePath = `map-events/${profile.id}/sponsor-${Date.now()}.${ext}`
      const { error } = await supabase.storage.from('media').upload(storagePath, upPhoto, { contentType: upPhoto.type, cacheControl: '31536000' })
      if (error) throw error
      return storagePath
    } finally {
      setUploadingPhoto(false)
    }
  }

  function buildEventDetails(photoPath) {
    return {
      lat,
      lng,
      title: title.trim().slice(0, 60),
      sponsorName: sponsorName.trim().slice(0, 40) || null,
      photoPath: photoPath || null,
      category: 'geral',
    }
  }

  useEffect(() => {
    let cancelled = false

    async function renderBrick() {
      if (!title.trim()) return // não monta o Brick até ter um título válido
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
          initialization: { amount: tier.price },
          customization: {
            visual: { style: { theme: 'dark' } },
            paymentMethods: { creditCard: 'all', debitCard: 'all', maxInstallments: 3 },
          },
          callbacks: {
            onReady: () => setBrickReady(true),
            onSubmit: ({ formData }) => {
              setCheckingOut(true)
              return (async () => {
                if (!title.trim()) { toast.error('Dê um nome pro anúncio'); throw new Error('missing_title') }
                const photoPath = await uploadPhotoIfNeeded()
                const { data, error } = await supabase.functions.invoke('create-sponsored-event-payment', {
                  body: { formData, tierId, eventDetails: buildEventDetails(photoPath) },
                })
                if (error) throw error
                setPaymentResult(data)
                if (data?.status === 'approved') {
                  toast.success('Pagamento aprovado! Seu evento já tá no mapa.')
                  onCreated?.()
                  setTimeout(() => onClose?.(), 1200)
                } else if (data?.status === 'pending' || data?.status === 'in_process') {
                  toast.info('Pagamento pendente. O evento libera assim que aprovar.')
                } else {
                  toast.error('Pagamento não aprovado')
                }
              })().catch(async (err) => {
                let detail = err?.message || 'Erro desconhecido'
                try {
                  const context = await err.context?.json?.()
                  detail = context?.details?.message || context?.message || context?.error || detail
                } catch { /* ignore */ }
                toast.error(`Pagamento falhou: ${detail}`)
                throw err
              }).finally(() => setCheckingOut(false))
            },
            onError: (error) => console.error('sponsor payment brick error:', error),
          },
        })
      } catch (err) {
        console.error('renderBrick (sponsor):', err)
        toast.error('Não foi possível carregar o checkout')
      }
    }

    renderBrick()
    return () => {
      cancelled = true
      brickRef.current?.unmount?.()
      brickRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brickId, tierId, Boolean(title.trim())])

  async function createPixPayment() {
    const email = pixEmail.trim()
    if (!email || !email.includes('@')) { toast.error('Informe um e-mail válido para gerar o Pix'); return }
    if (!title.trim()) { toast.error('Dê um nome pro anúncio'); return }

    setCheckingOut(true)
    try {
      const photoPath = await uploadPhotoIfNeeded()
      const { data, error } = await supabase.functions.invoke('create-sponsored-event-payment', {
        body: {
          tierId,
          eventDetails: buildEventDetails(photoPath),
          formData: { payment_method_id: 'pix', payer: { email } },
        },
      })
      if (error) throw error
      setPaymentResult(data)
      if (data?.status === 'approved') {
        toast.success('Pagamento aprovado! Seu evento já tá no mapa.')
        onCreated?.()
        setTimeout(() => onClose?.(), 1200)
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

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ width: '100%', maxWidth: 440, maxHeight: '88dvh', overflowY: 'auto', background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(255,209,102,0.12)', border: '1px solid rgba(255,209,102,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Star size={18} color="#ffd166" />
            </div>
            <div>
              <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Anunciar no mapa</h2>
              <p style={{ margin: 0, color: '#7a7a9a', fontSize: 11 }}>Pin dourado, aparece primeiro pra quem tá perto.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: '0 0 6px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Nome do que vai rolar</p>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="ex: Happy hour no Bar do Zé"
          maxLength={60}
          className="input-field"
          style={{ marginBottom: 14 }}
        />

        <p style={{ margin: '0 0 6px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Nome do anunciante (opcional)</p>
        <input
          type="text"
          value={sponsorName}
          onChange={(e) => setSponsorName(e.target.value)}
          placeholder="ex: Bar do Zé"
          maxLength={40}
          className="input-field"
          style={{ marginBottom: 14 }}
        />

        <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Foto (opcional)</p>
        <label
          htmlFor="sponsor-photo-input"
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
            border: '1px dashed #3a3a55', borderRadius: 14, padding: photoPreview ? 0 : 20, cursor: 'pointer', overflow: 'hidden', marginBottom: 16,
          }}
        >
          {photoPreview ? (
            <img loading="lazy" decoding="async" src={photoPreview} alt="prévia" style={{ width: '100%', maxHeight: 140, objectFit: 'cover', display: 'block' }} />
          ) : (
            <>
              <ImagePlus size={20} color="#7a7a9a" />
              <span style={{ color: '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>Escolher foto</span>
            </>
          )}
          <input id="sponsor-photo-input" type="file" accept={ACCEPTED_IMAGE.join(',')} onChange={handlePhotoChange} style={{ display: 'none' }} />
        </label>

        <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Por quanto tempo</p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
          {SPONSOR_TIERS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTierId(opt.id)}
              style={{
                padding: '10px 8px', borderRadius: 12, textAlign: 'left',
                border: `1px solid ${tierId === opt.id ? 'rgba(255,209,102,0.55)' : '#2a2a3d'}`,
                background: tierId === opt.id ? 'rgba(255,209,102,0.10)' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 800 }}>{opt.label}</p>
              <p style={{ margin: '2px 0 0', color: '#ffd166', fontSize: 12, fontFamily: 'DM Mono, monospace', fontWeight: 700 }}>
                R$ {opt.price.toFixed(2).replace('.', ',')}
              </p>
            </button>
          ))}
        </div>

        <div style={{ padding: 12, borderRadius: 14, background: 'rgba(0,212,170,0.07)', border: '1px solid rgba(0,212,170,0.18)', marginBottom: 16 }}>
          <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Pix imediato</p>
          <p style={{ margin: '4px 0 10px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
            Gere o QR Code e conclua o pagamento pelo app do seu banco.
          </p>
          <input
            type="email"
            value={pixEmail}
            onChange={(e) => setPixEmail(e.target.value)}
            placeholder="seu@email.com"
            className="input-field"
            style={{ marginBottom: 10 }}
          />
          <button onClick={createPixPayment} disabled={checkingOut || uploadingPhoto} className="btn-primary w-full">
            {uploadingPhoto ? 'Enviando foto...' : checkingOut ? 'Gerando...' : `Gerar Pix — R$ ${tier.price.toFixed(2).replace('.', ',')}`}
          </button>
        </div>

        {pixQrCode && (
          <div ref={pixResultRef} style={{ marginBottom: 16, padding: 14, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: '1px solid #2a2a3d' }}>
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
            <p style={{ margin: '0 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif', textAlign: 'center' }}>
              Cartão de crédito/débito
            </p>
            {!title.trim() ? (
              <p style={{ margin: '10px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif', textAlign: 'center' }}>
                Preencha o nome do anúncio pra liberar o pagamento por cartão.
              </p>
            ) : (
              <div id={brickId} style={{ marginTop: 18, minHeight: brickReady ? 0 : 160 }} />
            )}
          </>
        )}
      </motion.div>
    </div>,
    document.body
  )
}
