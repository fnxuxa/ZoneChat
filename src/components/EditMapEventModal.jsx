// src/components/EditMapEventModal.jsx
//
// Editar um evento já criado (só o dono vê o botão "Editar" no popup do
// MapEventsLayer.jsx, que abre esse modal). Reaproveita o mesmo visual do
// CreateMapEventModal. Só mexe em título, horário de início e duração —
// se seu CreateMapEventModal.jsx também salva um "tipo" de evento (Geral,
// Treino, Happy hour...) me manda o arquivo que eu incluo a edição do tipo
// aqui também.

import { useState } from 'react'
import { motion } from 'framer-motion'
import { X, Camera } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

const DURATIONS = [
  { label: '1h', hours: 1 },
  { label: '2h', hours: 2 },
  { label: '4h', hours: 4 },
]

function toLocalInputValue(iso) {
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export default function EditMapEventModal({ event, onClose, onUpdated }) {
  const [title, setTitle] = useState(event?.title || '')
  const [startsAt, setStartsAt] = useState(event ? toLocalInputValue(event.starts_at) : '')
  const [durationHours, setDurationHours] = useState(() => {
    if (!event) return 1
    const diffH = (new Date(event.expires_at).getTime() - new Date(event.starts_at).getTime()) / 3600000
    const closest = DURATIONS.reduce((best, d) => (Math.abs(d.hours - diffH) < Math.abs(best.hours - diffH) ? d : best), DURATIONS[0])
    return closest.hours
  })
  const [saving, setSaving] = useState(false)

  if (!event) return null

  async function handleSave() {
    if (!title.trim()) { toast.error('Dá um nome pro evento'); return }
    const starts = new Date(startsAt)
    if (Number.isNaN(starts.getTime())) { toast.error('Horário inválido'); return }
    const expires = new Date(starts.getTime() + durationHours * 3600000)

    setSaving(true)
    try {
      const { error } = await supabase
        .from('map_events')
        .update({ title: title.trim(), starts_at: starts.toISOString(), expires_at: expires.toISOString() })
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

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 2200, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="card"
        style={{ width: '100%', maxWidth: 380, maxHeight: '88dvh', overflowY: 'auto', padding: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 36, height: 36, borderRadius: 12, background: 'rgba(108,99,255,0.12)', border: '1px solid rgba(108,99,255,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Camera size={18} color="#9f99ff" />
            </div>
            <h2 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Editar evento</h2>
          </div>
          <button onClick={onClose} className="text-zone-muted hover:text-zone-text transition-colors">
            <X size={18} />
          </button>
        </div>

        <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>O que vai rolar</p>
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={60}
          className="input-field"
          style={{ marginBottom: 14 }}
        />

        <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>A partir de que horas</p>
        <input
          type="datetime-local"
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          className="input-field"
          style={{ marginBottom: 14 }}
        />

        <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Duração</p>
        <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
          {DURATIONS.map((d) => (
            <button
              key={d.label}
              type="button"
              onClick={() => setDurationHours(d.hours)}
              style={{
                flex: 1, padding: '9px 0', borderRadius: 10,
                border: `1px solid ${durationHours === d.hours ? 'rgba(0,212,170,0.5)' : '#2a2a3d'}`,
                background: durationHours === d.hours ? 'rgba(0,212,170,0.12)' : 'transparent',
                color: durationHours === d.hours ? '#00d4aa' : '#9a9ab0',
                fontSize: 12, fontFamily: 'DM Mono, monospace', fontWeight: 700, cursor: 'pointer',
              }}
            >
              {d.label}
            </button>
          ))}
        </div>

        <button onClick={handleSave} disabled={saving} className="btn-primary w-full">
          {saving ? 'Salvando...' : 'Salvar alterações'}
        </button>
      </motion.div>
    </div>
  )
}
