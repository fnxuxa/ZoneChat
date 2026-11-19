// src/components/CreateMapEventModal.jsx
//
// Fluxo: usuário premium toca um ponto no mapa (mapMode = 'create_event',
// mesmo padrão de mapMode = 'claim_slot_photo' que já existe em MapPage.jsx)
// -> esse modal abre com lat/lng escolhidos -> define título + horário ->
// insere em map_events. Aparece pra todo mundo via MapEventsLayer.jsx.

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X, CalendarClock, ImagePlus } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { EVENT_CATEGORIES, eventCategoryGlyphSvg } from '../lib/eventCategories'
import { compressImageFile, MAP_PHOTO_COMPRESS } from '../lib/imageCompress'

const DURATION_OPTIONS = [
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '4h', minutes: 240 },
]

const ACCEPTED_IMAGE = ['image/jpeg', 'image/png', 'image/webp']
const MAX_PHOTO_MB = 8

function isPremiumActive(profile) {
  return Boolean(profile?.premium_until && new Date(profile.premium_until).getTime() > Date.now())
}

function isStaff(profile) {
  return profile?.role === 'admin' || profile?.role === 'owner'
}

// Bounds de ~2.5km de lado (~6.25km²) ao redor do ponto do evento — acima do
// mínimo de 5km² exigido pelos grupos de região (region_groups), então
// sempre passa na validação de tamanho sem precisar reimplementá-la aqui.
const GROUP_HALF_SIDE_KM = 1.25
function eventGroupBounds(lat, lng) {
  const latDelta = GROUP_HALF_SIDE_KM / 111.32
  const lngDelta = GROUP_HALF_SIDE_KM / (111.32 * Math.cos((lat * Math.PI) / 180) || 1)
  return {
    north: lat + latDelta,
    south: lat - latDelta,
    east: lng + lngDelta,
    west: lng - lngDelta,
  }
}

// Próximo horário "redondo" (agora + 30min, arredondado pros 15min mais próximos)
function defaultStartTime() {
  const d = new Date(Date.now() + 30 * 60000)
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0)
  return d
}

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export default function CreateMapEventModal({ profile, lat, lng, onClose, onCreated }) {
  const [title, setTitle] = useState('')
  const [categoryId, setCategoryId] = useState(EVENT_CATEGORIES[0].id)
  const [startsAt, setStartsAt] = useState(() => toLocalInputValue(defaultStartTime()))
  const [durationMinutes, setDurationMinutes] = useState(120)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [isSponsored, setIsSponsored] = useState(false)
  const [sponsorName, setSponsorName] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const staff = isStaff(profile)
  const allowed = isPremiumActive(profile) || staff

  function handlePhotoChange(e) {
    const picked = e.target.files?.[0]
    if (!picked) return
    if (!ACCEPTED_IMAGE.includes(picked.type)) { toast.error('Formato não aceito (use JPG, PNG ou WEBP)'); return }
    if (picked.size / 1024 / 1024 > MAX_PHOTO_MB) { toast.error(`Máx ${MAX_PHOTO_MB}MB`); return }
    setPhotoFile(picked)
    setPhotoPreview(URL.createObjectURL(picked))
  }

  async function handleSubmit() {
    if (!title.trim()) { toast.error('Dê um nome pro evento'); return }
    const startDate = new Date(startsAt)
    if (Number.isNaN(startDate.getTime()) || startDate.getTime() < Date.now() - 5 * 60000) {
      toast.error('Escolha um horário válido, a partir de agora')
      return
    }

    setSubmitting(true)
    try {
      const expiresAt = new Date(startDate.getTime() + durationMinutes * 60000)
      const cleanTitle = title.trim().slice(0, 60)

      // Cria o grupo de conversa do evento (mesmo sistema de region_groups
      // usado pelos grupos por área). Se isso falhar por algum motivo, o
      // evento ainda é criado sem grupo — não trava o fluxo principal.
      let groupId = null
      try {
        const category = EVENT_CATEGORIES.find((cat) => cat.id === categoryId)
        const groupPayload = {
          name: cleanTitle,
          creator_id: profile.id,
          bounds: eventGroupBounds(lat, lng),
          scale: 'bairro',
          topic: category?.label || 'Evento',
          max_members: 60,
          member_count: 1,
          is_active: true,
          expires_at: expiresAt.toISOString(),
          last_activity_at: new Date().toISOString(),
        }
        let { data: groupRow, error: groupError } = await supabase.from('region_groups')
          .insert(groupPayload)
          .select('id').single()
        if (groupError && (String(groupError.message || '').includes('expires_at') || String(groupError.message || '').includes('last_activity_at') || String(groupError.message || '').includes('topic'))) {
          const { expires_at, last_activity_at, topic: _topic, ...fallbackPayload } = groupPayload
          ;({ data: groupRow, error: groupError } = await supabase.from('region_groups')
            .insert(fallbackPayload)
            .select('id').single())
        }
        if (groupError) throw groupError
        await supabase.from('region_group_members').insert({ group_id: groupRow.id, user_id: profile.id })
        groupId = groupRow.id
      } catch (groupErr) {
        console.error('CreateMapEventModal group creation:', groupErr)
      }

      // Foto opcional do evento — sobe pro storage antes de criar o evento.
      // Se o upload falhar, o evento ainda é criado sem foto.
      let photoPath = null
      if (photoFile) {
        try {
          const upPhoto = await compressImageFile(photoFile, MAP_PHOTO_COMPRESS)
          const ext = upPhoto.name?.split('.').pop() || 'jpg'
          const storagePath = `map-events/${profile.id}/${Date.now()}.${ext}`
          const { error: photoError } = await supabase.storage.from('media').upload(storagePath, upPhoto, { contentType: upPhoto.type, cacheControl: '31536000' })
          if (photoError) throw photoError
          photoPath = storagePath
        } catch (photoErr) {
          console.error('CreateMapEventModal photo upload:', photoErr)
          toast.error('Não foi possível enviar a foto, criando o evento sem ela')
        }
      }

      let { error } = await supabase.from('map_events').insert({
        user_id: profile.id,
        title: cleanTitle,
        category: categoryId,
        group_id: groupId,
        photo_path: photoPath,
        is_sponsored: staff && isSponsored,
        sponsor_name: staff && isSponsored ? (sponsorName.trim().slice(0, 40) || null) : null,
        lat,
        lng,
        starts_at: startDate.toISOString(),
        expires_at: expiresAt.toISOString(),
      })
      if (error && String(error.message || '').includes('photo_path')) {
        ;({ error } = await supabase.from('map_events').insert({
          user_id: profile.id,
          title: cleanTitle,
          category: categoryId,
          group_id: groupId,
          is_sponsored: staff && isSponsored,
          sponsor_name: staff && isSponsored ? (sponsorName.trim().slice(0, 40) || null) : null,
          lat,
          lng,
          starts_at: startDate.toISOString(),
          expires_at: expiresAt.toISOString(),
        }))
      }
      if (error && (String(error.message || '').includes('is_sponsored') || String(error.message || '').includes('sponsor_name'))) {
        ;({ error } = await supabase.from('map_events').insert({
          user_id: profile.id,
          title: cleanTitle,
          category: categoryId,
          group_id: groupId,
          photo_path: photoPath,
          lat,
          lng,
          starts_at: startDate.toISOString(),
          expires_at: expiresAt.toISOString(),
        }))
      }
      if (error) throw error

      toast.success('Evento criado com grupo próprio! Já aparece no mapa pra todo mundo.')
      onCreated?.()
      onClose?.()
    } catch (err) {
      console.error('CreateMapEventModal submit:', err)
      toast.error(err.message || 'Não foi possível criar o evento')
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
            <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(0,212,170,0.12)', border: '1px solid rgba(0,212,170,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CalendarClock size={18} color="#00d4aa" />
            </div>
            <div>
              <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Marcar evento no mapa</h2>
              <p style={{ margin: 0, color: '#7a7a9a', fontSize: 11 }}>Aparece pra quem tá perto, com pin temporário.</p>
            </div>
          </div>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

        {!allowed ? (
          <div style={{ padding: 14, borderRadius: 12, background: 'rgba(255,169,77,0.08)', border: '1px solid rgba(255,169,77,0.2)' }}>
            <p style={{ margin: 0, color: '#ffa94d', fontSize: 13, fontFamily: 'DM Sans, sans-serif' }}>
              Esse recurso é exclusivo pra quem tem premium ativo.
            </p>
          </div>
        ) : (
          <>
            <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Tipo de evento</p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
              {EVENT_CATEGORIES.map((cat) => {
                const selected = categoryId === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryId(cat.id)}
                    style={{
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
                      padding: '8px 10px', borderRadius: 12, minWidth: 62,
                      border: `1px solid ${selected ? cat.color : '#2a2a3d'}`,
                      background: selected ? `${cat.color}1f` : 'transparent',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
                        background: cat.color,
                      }}
                      dangerouslySetInnerHTML={{ __html: eventCategoryGlyphSvg(cat, 16) }}
                    />
                    <span style={{ color: selected ? cat.color : '#9a9ab0', fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
                      {cat.label}
                    </span>
                  </button>
                )
              })}
            </div>

            <p style={{ margin: '0 0 6px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>O que vai rolar</p>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="ex: happy hour no bar tal, corrida no parque..."
              maxLength={60}
              className="input-field"
              style={{ marginBottom: 14 }}
            />

            <p style={{ margin: '0 0 6px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>A partir de que horas</p>
            <input
              type="datetime-local"
              value={startsAt}
              onChange={(e) => setStartsAt(e.target.value)}
              className="input-field"
              style={{ marginBottom: 14 }}
            />

            <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Duração</p>
            <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
              {DURATION_OPTIONS.map((opt) => (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => setDurationMinutes(opt.minutes)}
                  style={{
                    flex: 1, padding: '8px 0', borderRadius: 10,
                    border: `1px solid ${durationMinutes === opt.minutes ? 'rgba(0,212,170,0.55)' : '#2a2a3d'}`,
                    background: durationMinutes === opt.minutes ? 'rgba(0,212,170,0.12)' : 'transparent',
                    color: durationMinutes === opt.minutes ? '#00d4aa' : '#9a9ab0',
                    fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, cursor: 'pointer',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Foto do evento (opcional)</p>
            <label
              htmlFor="map-event-photo-input"
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                border: '1px dashed #3a3a55', borderRadius: 14, padding: photoPreview ? 0 : 22, cursor: 'pointer', overflow: 'hidden', marginBottom: 16,
              }}
            >
              {photoPreview ? (
                <img loading="lazy" decoding="async" src={photoPreview} alt="prévia do evento" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', display: 'block' }} />
              ) : (
                <>
                  <ImagePlus size={20} color="#7a7a9a" />
                  <span style={{ color: '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>Escolher foto pra divulgar</span>
                </>
              )}
              <input id="map-event-photo-input" type="file" accept={ACCEPTED_IMAGE.join(',')} onChange={handlePhotoChange} style={{ display: 'none' }} />
            </label>

            <p style={{ margin: '0 0 16px', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
              O pin some sozinho quando o horário acabar.
            </p>

            {staff && (
              <div style={{ padding: 12, borderRadius: 12, background: 'rgba(255,209,102,0.06)', border: '1px solid rgba(255,209,102,0.2)', marginBottom: 16 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 9, cursor: 'pointer', marginBottom: isSponsored ? 10 : 0 }}>
                  <input
                    type="checkbox"
                    checked={isSponsored}
                    onChange={(e) => setIsSponsored(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#ffd166' }}
                  />
                  <span style={{ fontSize: 12, color: '#ffd166', fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
                    Evento patrocinado (staff)
                  </span>
                </label>
                {isSponsored && (
                  <input
                    type="text"
                    value={sponsorName}
                    onChange={(e) => setSponsorName(e.target.value)}
                    placeholder="Nome do anunciante (ex: Bar do Zé)"
                    maxLength={40}
                    className="input-field"
                  />
                )}
              </div>
            )}

            <button onClick={handleSubmit} disabled={submitting || !title.trim()} className="btn-primary w-full">
              {submitting ? 'Criando...' : 'Marcar no mapa'}
            </button>
          </>
        )}
      </motion.div>
    </div>,
    document.body
  )
}
