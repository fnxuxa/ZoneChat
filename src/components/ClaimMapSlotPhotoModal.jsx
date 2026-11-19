// src/components/ClaimMapSlotPhotoModal.jsx
//
// Fluxo: usuário premium toca um ponto no mapa (mapMode = 'claim_slot_photo',
// ver patch em MapPage.jsx) -> esse modal abre com lat/lng já escolhidos ->
// usuário escolhe raio (limitado pelo plano) e a foto -> checa colisão local
// com map_slot_photos aprovadas na região -> checa rate limit de 1h contra a
// última foto do próprio usuário -> upload -> insere 'pending'.
//
// A foto só aparece no mapa depois de aprovada no StaffPage
// (MapSlotPhotoReviewPanel.jsx).

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X, ImagePlus, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { MAP_SLOT_RADIUS_OPTIONS_M, distanceMeters, neighboringCellKeys, findCollidingSlot, indexCellKey } from '../lib/geo'
import { compressImageFile, MAP_PHOTO_COMPRESS } from '../lib/imageCompress'

const MIN_CHANGE_INTERVAL_MS = 60 * 60 * 1000 // 1h — protege a fila de moderação, não é mecânica de engajamento
const ACCEPTED_IMAGE = ['image/jpeg', 'image/png', 'image/webp']
const MAX_FILE_MB = 8

function isStaff(profile) {
  return profile?.role === 'admin' || profile?.role === 'owner'
}

function planAllowsRadius(option, profile) {
  if (isStaff(profile)) return true
  if (option.minPlan === 'premium') return Boolean(profile?.is_premium || profile?.plan === 'premium' || profile?.plan === 'premium_plus')
  if (option.minPlan === 'premium_plus') return profile?.plan === 'premium_plus'
  return false
}

export default function ClaimMapSlotPhotoModal({ profile, lat, lng, onClose, onClaimed }) {
  const availableRadii = MAP_SLOT_RADIUS_OPTIONS_M.filter((opt) => planAllowsRadius(opt, profile))
  const [radiusM, setRadiusM] = useState(availableRadii[0]?.value || null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function handleFileChange(e) {
    const picked = e.target.files?.[0]
    if (!picked) return
    if (!ACCEPTED_IMAGE.includes(picked.type)) { toast.error('Formato não aceito (use JPG, PNG ou WEBP)'); return }
    if (picked.size / 1024 / 1024 > MAX_FILE_MB) { toast.error(`Máx ${MAX_FILE_MB}MB`); return }
    setFile(picked)
    setPreview(URL.createObjectURL(picked))
  }

  async function checkRateLimit() {
    if (isStaff(profile)) return true // admin/staff testa quantas vezes precisar, sem limite
    const { data, error } = await supabase
      .from('map_slot_photos')
      .select('last_changed_at')
      .eq('user_id', profile.id)
      .order('last_changed_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) return true // se a query falhar, não bloqueia por causa disso
    if (!data?.last_changed_at) return true
    return Date.now() - new Date(data.last_changed_at).getTime() >= MIN_CHANGE_INTERVAL_MS
  }

  async function checkCollision() {
    const cellKeys = neighboringCellKeys(lat, lng)
    const { data, error } = await supabase
      .from('map_slot_photos')
      .select('id, user_id, lat, lng, radius_m')
      .eq('status', 'approved')
      .in('cell_key', cellKeys)
      .neq('user_id', profile.id) // não bloqueia contra a própria foto anterior, ela vai ser substituída
    if (error) throw error
    return findCollidingSlot(lat, lng, radiusM, data || [])
  }

  async function handleSubmit() {
    if (!radiusM) { toast.error('Escolha um tamanho'); return }
    if (!file) { toast.error('Escolha uma foto'); return }

    setSubmitting(true)
    try {
      const okToChange = await checkRateLimit()
      if (!okToChange) {
        toast.error('Você já trocou sua foto há pouco tempo. Tente de novo em até 1h.')
        return
      }

      const colliding = await checkCollision()
      if (colliding) {
        const distM = Math.round(distanceMeters(lat, lng, colliding.lat, colliding.lng))
        toast.error(`Essa área já tem uma foto ativa a ${distM}m. Escolha outro lugar ou um raio menor.`)
        return
      }

      const { data: authData } = await supabase.auth.getUser()
      if (!authData?.user?.id) throw new Error('Sessão inválida, entre novamente.')

      const profileRow = await supabase.from('profiles').select('premium_until').eq('id', profile.id).single()
      const premiumUntil = profileRow.data?.premium_until
      if (!premiumUntil || new Date(premiumUntil).getTime() <= Date.now()) {
        toast.error('Seu premium não está ativo agora.')
        return
      }

      const upPhoto = await compressImageFile(file, MAP_PHOTO_COMPRESS)
      const ext = upPhoto.name?.split('.').pop() || 'jpg'
      const storagePath = `map-slots/${profile.id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('media').upload(storagePath, upPhoto, { contentType: upPhoto.type, cacheControl: '31536000' })
      if (upErr) throw upErr

      const { error: insertError } = await supabase.from('map_slot_photos').insert({
        user_id: profile.id,
        storage_path: storagePath,
        lat,
        lng,
        radius_m: radiusM,
        cell_key: indexCellKey(lat, lng),
        status: 'pending',
        premium_until_snapshot: premiumUntil,
        claimed_at: new Date().toISOString(),
        last_changed_at: new Date().toISOString(),
      })
      if (insertError) throw insertError

      toast.success('Foto enviada para moderação. Aparece no mapa assim que for aprovada.')
      onClaimed?.()
      onClose?.()
    } catch (err) {
      console.error('ClaimMapSlotPhotoModal submit:', err)
      toast.error(err.message || 'Não foi possível enviar a foto')
    } finally {
      setSubmitting(false)
    }
  }

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="card"
        style={{ width: '100%', maxWidth: 420, maxHeight: '88dvh', overflowY: 'auto', padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(108,99,255,0.12)', border: '1px solid rgba(108,99,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <MapPin size={18} color="#9f99ff" />
            </div>
            <div>
              <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Colocar foto no mapa</h2>
              <p style={{ margin: 0, color: '#7a7a9a', fontSize: 11 }}>Fica visível pra todo mundo, some quando seu premium acabar.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

        {availableRadii.length === 0 ? (
          <div style={{ padding: 14, borderRadius: 12, background: 'rgba(255,169,77,0.08)', border: '1px solid rgba(255,169,77,0.2)' }}>
            <p style={{ margin: 0, color: '#ffa94d', fontSize: 13, fontFamily: 'DM Sans, sans-serif' }}>
              Esse recurso é exclusivo pra quem tem premium ativo.
            </p>
          </div>
        ) : (
          <>
            <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Tamanho</p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              {availableRadii.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setRadiusM(opt.value)}
                  style={{
                    padding: '8px 12px',
                    borderRadius: 10,
                    border: `1px solid ${radiusM === opt.value ? 'rgba(108,99,255,0.6)' : '#2a2a3d'}`,
                    background: radiusM === opt.value ? 'rgba(108,99,255,0.14)' : 'transparent',
                    color: radiusM === opt.value ? '#9f99ff' : '#9a9ab0',
                    fontSize: 12,
                    fontFamily: 'DM Sans, sans-serif',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <label
              htmlFor="map-slot-photo-input"
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                border: '1px dashed #3a3a55', borderRadius: 14, padding: preview ? 0 : 28, cursor: 'pointer', overflow: 'hidden',
              }}
            >
              {preview ? (
                <img loading="lazy" decoding="async" src={preview} alt="prévia" style={{ width: '100%', maxHeight: 220, objectFit: 'cover', display: 'block' }} />
              ) : (
                <>
                  <ImagePlus size={22} color="#7a7a9a" />
                  <span style={{ color: '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>Escolher foto</span>
                </>
              )}
              <input id="map-slot-photo-input" type="file" accept={ACCEPTED_IMAGE.join(',')} onChange={handleFileChange} style={{ display: 'none' }} />
            </label>

            <p style={{ margin: '10px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
              Vai pra moderação antes de aparecer. Trocas ficam limitadas a 1x por hora.
            </p>

            <button onClick={handleSubmit} disabled={submitting || !file} className="btn-primary w-full" style={{ marginTop: 16 }}>
              {submitting ? 'Enviando...' : 'Enviar pra moderação'}
            </button>
          </>
        )}
      </motion.div>
    </div>,
    document.body
  )
}
