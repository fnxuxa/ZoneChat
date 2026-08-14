// src/components/MapSlotPhotoReviewPanel.jsx
//
// Reaproveita o mesmo padrão visual/funcional da fila de profile_photos que
// já existe no StaffPage.jsx. Renderizar dentro de um dos <div className="staff-panel">
// existentes — ver instruções de integração.
//
// Uso: <MapSlotPhotoReviewPanel profile={profile} />
// (o `profile` aqui é o perfil do staff logado, pra registrar reviewed_by)

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

async function getSignedUrl(storagePath) {
  if (!storagePath) return null
  const { data, error } = await supabase.storage.from('media').createSignedUrl(storagePath, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

export default function MapSlotPhotoReviewPanel({ profile }) {
  const [queue, setQueue] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('map_slot_photos')
        .select('id, user_id, storage_path, lat, lng, radius_m, status, claimed_at')
        .eq('status', 'pending')
        .order('claimed_at', { ascending: true })
        .limit(50)
      if (error) throw error

      const resolved = await Promise.all((data || []).map(async (photo) => ({
        ...photo,
        signed_url: await getSignedUrl(photo.storage_path),
      })))
      setQueue(resolved)
    } catch (err) {
      console.error('MapSlotPhotoReviewPanel load:', err)
      toast.error('Não foi possível carregar a fila de fotos do mapa')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function review(photoId, nextStatus, reason = '') {
    try {
      const updates = {
        status: nextStatus,
        reviewer_note: reason || null,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      }
      const { error } = await supabase.from('map_slot_photos').update(updates).eq('id', photoId)
      if (error) throw error

      setQueue((prev) => prev.filter((photo) => photo.id !== photoId))
      toast.success(nextStatus === 'approved' ? 'Foto aprovada' : 'Foto rejeitada')
    } catch (err) {
      console.error('MapSlotPhotoReviewPanel review:', err)
      toast.error('Não foi possível atualizar a foto')
    }
  }

  return (
    <div className="staff-panel staff-panel--wide">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>
          Fotos do mapa pendentes
        </h3>
        <span style={{ color: '#7a7a9a', fontSize: 12 }}>{queue.length}</span>
      </div>

      {loading ? (
        <p style={{ color: '#7a7a9a', fontSize: 13 }}>Carregando...</p>
      ) : queue.length === 0 ? (
        <p style={{ color: '#7a7a9a', fontSize: 13 }}>Nenhuma foto pendente.</p>
      ) : (
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
          {queue.map((photo) => (
            <div key={photo.id} style={{ border: '1px solid #2a2a3d', borderRadius: 14, overflow: 'hidden', background: '#151520' }}>
              {photo.signed_url && (
                <img src={photo.signed_url} alt="foto pendente" style={{ width: '100%', height: 140, objectFit: 'cover', display: 'block' }} />
              )}
              <div style={{ padding: 10 }}>
                <p style={{ margin: 0, color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>
                  raio {photo.radius_m}m · {photo.lat.toFixed(3)}, {photo.lng.toFixed(3)}
                </p>
                <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                  <button
                    onClick={() => review(photo.id, 'approved', 'Aprovada no staff')}
                    className="btn-primary"
                    style={{ flex: 1, padding: '6px 10px', fontSize: 12 }}
                  >
                    Aprovar
                  </button>
                  <button
                    onClick={() => review(photo.id, 'rejected', 'Recusada no staff')}
                    className="btn-ghost"
                    style={{ flex: 1, padding: '6px 10px', fontSize: 12 }}
                  >
                    Recusar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
