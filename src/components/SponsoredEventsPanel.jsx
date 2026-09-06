// src/components/SponsoredEventsPanel.jsx
//
// Painel de staff pra gerenciar eventos patrocinados (comércio local que
// pagou pra ter destaque no mapa). Criar o evento em si é feito pelo
// CreateMapEventModal.jsx normalmente (staff tem bypass do requisito de
// premium lá) — aqui só lista os patrocinados ativos e deixa
// encerrar/editar o nome do anunciante rapidamente.

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

export default function SponsoredEventsPanel() {
  const [events, setEvents] = useState([])
  const [loading, setLoading] = useState(true)

  async function load() {
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('map_events')
        .select('id, title, sponsor_name, lat, lng, starts_at, expires_at, interested_count')
        .eq('status', 'active')
        .eq('is_sponsored', true)
        .order('expires_at', { ascending: true })
      if (error) throw error
      setEvents(data || [])
    } catch (err) {
      console.error('SponsoredEventsPanel load:', err)
      toast.error('Não foi possível carregar os eventos patrocinados')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  async function renameSponsor(eventId, currentName) {
    const next = window.prompt('Nome do anunciante', currentName || '')
    if (next === null) return
    try {
      const { error } = await supabase.from('map_events').update({ sponsor_name: next.trim().slice(0, 40) || null }).eq('id', eventId)
      if (error) throw error
      setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, sponsor_name: next.trim() || null } : e)))
    } catch (err) {
      console.error('renameSponsor:', err)
      toast.error('Não foi possível atualizar')
    }
  }

  async function endSponsorship(eventId) {
    if (!window.confirm('Encerrar esse evento patrocinado agora? O pin some do mapa pra todo mundo.')) return
    try {
      const { error } = await supabase.from('map_events').update({ status: 'cancelled' }).eq('id', eventId)
      if (error) throw error
      setEvents((prev) => prev.filter((e) => e.id !== eventId))
      toast.success('Patrocínio encerrado')
    } catch (err) {
      console.error('endSponsorship:', err)
      toast.error('Não foi possível encerrar')
    }
  }

  return (
    <div className="staff-panel staff-panel--wide">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h3 style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>
          Eventos patrocinados ativos
        </h3>
        <span style={{ color: '#7a7a9a', fontSize: 12 }}>{events.length}</span>
      </div>

      <p style={{ margin: '0 0 14px', color: '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>
        Pra criar um novo, use o botão de marcar evento no mapa normalmente — como staff, aparece um toggle "Evento patrocinado" no modal.
      </p>

      {loading ? (
        <p style={{ color: '#7a7a9a', fontSize: 13 }}>Carregando...</p>
      ) : events.length === 0 ? (
        <p style={{ color: '#7a7a9a', fontSize: 13 }}>Nenhum evento patrocinado ativo.</p>
      ) : (
        <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
          {events.map((event) => (
            <div key={event.id} style={{ border: '1px solid rgba(255,209,102,0.25)', borderRadius: 14, padding: 12, background: 'rgba(255,209,102,0.05)' }}>
              <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>{event.title}</p>
              <p style={{ margin: '2px 0 8px', color: '#ffd166', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
                {event.sponsor_name || 'sem nome de anunciante'}
              </p>
              <p style={{ margin: '0 0 10px', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>
                até {new Date(event.expires_at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {event.interested_count} interessados
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={() => renameSponsor(event.id, event.sponsor_name)}
                  className="btn-ghost"
                  style={{ flex: 1, padding: '6px 10px', fontSize: 12 }}
                >
                  Renomear
                </button>
                <button
                  onClick={() => endSponsorship(event.id)}
                  style={{ flex: 1, padding: '6px 10px', fontSize: 12, borderRadius: 8, border: '1px solid rgba(255,107,107,0.4)', background: 'transparent', color: '#ff6b6b', cursor: 'pointer' }}
                >
                  Encerrar
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
