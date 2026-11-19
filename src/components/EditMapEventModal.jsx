// src/components/EditMapEventModal.jsx
//
// Editar um evento já criado — só o dono vê o botão "Editar" no popup do
// MapEventsLayer.jsx, que abre esse modal. Mesmo padrão visual e os mesmos
// campos do CreateMapEventModal.jsx (categoria, título, horário, duração,
// foto), só que fazendo update em vez de insert.

import { useState } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'framer-motion'
import { X, CalendarClock, ImagePlus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getCachedSignedUrl } from '../lib/polling'
import { EVENT_CATEGORIES, eventCategoryGlyphSvg } from '../lib/eventCategories'
import { compressImageFile, MAP_PHOTO_COMPRESS } from '../lib/imageCompress'

const DURATION_OPTIONS = [
  { label: '1h', minutes: 60 },
  { label: '2h', minutes: 120 },
  { label: '4h', minutes: 240 },
]

const ACCEPTED_IMAGE = ['image/jpeg', 'image/png', 'image/webp']
const MAX_PHOTO_MB = 8

function toLocalInputValue(iso) {
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function resolveEventPhotoUrl(path) {
  return getCachedSignedUrl(supabase, 'media', path)
}

export default function EditMapEventModal({ event, onClose, onUpdated }) {
  const [title, setTitle] = useState(event?.title || '')
  const [categoryId, setCategoryId] = useState(event?.category || EVENT_CATEGORIES[0].id)
  const [startsAt, setStartsAt] = useState(event ? toLocalInputValue(event.starts_at) : '')
  const [durationMinutes, setDurationMinutes] = useState(() => {
    if (!event) return 120
    const diffMin = Math.round((new Date(event.expires_at).getTime() - new Date(event.starts_at).getTime()) / 60000)
    const closest = DURATION_OPTIONS.reduce((best, d) => (Math.abs(d.minutes - diffMin) < Math.abs(best.minutes - diffMin) ? d : best), DURATION_OPTIONS[0])
    return closest.minutes
  })
  const [photoPath, setPhotoPath] = useState(event?.photo_path || null)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState('')
  const [existingPhotoUrl, setExistingPhotoUrl] = useState(null)
  const [saving, setSaving] = useState(false)

  useState(() => {
    if (event?.photo_path) resolveEventPhotoUrl(event.photo_path).then(setExistingPhotoUrl)
  })

  if (!event) return null

  function handlePhotoChange(e) {
    const picked = e.target.files?.[0]
    if (!picked) return
    if (!ACCEPTED_IMAGE.includes(picked.type)) { toast.error('Formato não aceito (use JPG, PNG ou WEBP)'); return }
    if (picked.size / 1024 / 1024 > MAX_PHOTO_MB) { toast.error(`Máx ${MAX_PHOTO_MB}MB`); return }
    setPhotoFile(picked)
    setPhotoPreview(URL.createObjectURL(picked))
  }

  function removePhoto() {
    setPhotoFile(null)
    setPhotoPreview('')
    setPhotoPath(null)
    setExistingPhotoUrl(null)
  }

  async function handleSave() {
    if (!title.trim()) { toast.error('Dá um nome pro evento'); return }
    const starts = new Date(startsAt)
    if (Number.isNaN(starts.getTime())) { toast.error('Horário inválido'); return }
    const expires = new Date(starts.getTime() + durationMinutes * 60000)

    setSaving(true)
    try {
      let nextPhotoPath = photoPath
      if (photoFile) {
        const upPhoto = await compressImageFile(photoFile, MAP_PHOTO_COMPRESS)
          const ext = upPhoto.name?.split('.').pop() || 'jpg'
        const storagePath = `map-events/${event.user_id}/${Date.now()}.${ext}`
        const { error: upErr } = await supabase.storage.from('media').upload(storagePath, upPhoto, { contentType: upPhoto.type, cacheControl: '31536000' })
        if (upErr) throw upErr
        nextPhotoPath = storagePath
      }

      const { error } = await supabase
        .from('map_events')
        .update({
          title: title.trim().slice(0, 60),
          category: categoryId,
          starts_at: starts.toISOString(),
          expires_at: expires.toISOString(),
          photo_path: nextPhotoPath,
        })
        .eq('id', event.id)
      if (error) throw error
      toast.success('Evento atualizado')
      onUpdated?.()
      onClose?.()
    } catch (err) {
      console.error('EditMapEventModal save:', err)
      toast.error('Não foi possível salvar as alterações')
    } finally {
      setSaving(false)
    }
  }

  const previewSrc = photoPreview || existingPhotoUrl

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="card"
        style={{ width: '100%', maxWidth: 420, maxHeight: '88dvh', overflowY: 'auto', padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(108,99,255,0.12)', border: '1px solid rgba(108,99,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CalendarClock size={18} color="#9f99ff" />
            </div>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Editar evento</h2>
          </div>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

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
                  style={{ width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: cat.color }}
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
          htmlFor="edit-map-event-photo-input"
          style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
            border: '1px dashed #3a3a55', borderRadius: 14, padding: previewSrc ? 0 : 22, cursor: 'pointer', overflow: 'hidden', marginBottom: 8,
          }}
        >
          {previewSrc ? (
            <img loading="lazy" decoding="async" src={previewSrc} alt="prévia do evento" style={{ width: '100%', maxHeight: 160, objectFit: 'cover', display: 'block' }} />
          ) : (
            <>
              <ImagePlus size={20} color="#7a7a9a" />
              <span style={{ color: '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>Escolher foto pra divulgar</span>
            </>
          )}
          <input id="edit-map-event-photo-input" type="file" accept={ACCEPTED_IMAGE.join(',')} onChange={handlePhotoChange} style={{ display: 'none' }} />
        </label>
        {previewSrc && (
          <button
            type="button"
            onClick={removePhoto}
            style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: '#ff6b6b', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, cursor: 'pointer', padding: 0, marginBottom: 16 }}
          >
            <Trash2 size={12} /> Remover foto
          </button>
        )}
        {!previewSrc && <div style={{ marginBottom: 16 }} />}

        <button onClick={handleSave} disabled={saving} className="btn-primary w-full">
          {saving ? 'Salvando...' : 'Salvar alterações'}
        </button>
      </motion.div>
    </div>,
    document.body
  )
}
