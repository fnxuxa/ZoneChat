// src/components/MapEventsLayer.jsx
//
// Mesmo padrão do MapSlotPhotoLayer.jsx: fica dentro do <MapContainer> em
// MapPage.jsx, escuta os bounds visíveis e busca map_events ativos naquela
// área. Clicar num pin abre um popup com "tô interessado" (toggle_event_interest).
//
// Criar evento é feito pelo CreateMapEventModal.jsx — esse componente aqui
// só lê e desenha.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Marker, Popup, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

const REFRESH_MS = 30000

function timeLabel(iso) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function minutesUntil(iso) {
  return Math.round((new Date(iso).getTime() - Date.now()) / 60000)
}

function makeEventIcon(isHappeningNow) {
  const pulse = isHappeningNow ? 'animation: zonechat-event-pulse 1.6s ease-in-out infinite;' : ''
  return L.divIcon({
    className: 'zonechat-map-event-pin',
    html: `<div style="width:30px;height:30px;border-radius:50%;background:${isHappeningNow ? '#00d4aa' : '#6c63ff'};border:2px solid rgba(255,255,255,0.85);box-shadow:0 4px 12px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;font-size:15px;${pulse}">📍</div>
      <style>@keyframes zonechat-event-pulse{0%,100%{box-shadow:0 0 0 0 rgba(0,212,170,0.5);}50%{box-shadow:0 0 0 8px rgba(0,212,170,0);}}</style>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
  })
}

function BoundsWatcher({ onChange }) {
  const map = useMap()
  useMapEvents({ moveend: () => onChange(map.getBounds()) })
  useEffect(() => { onChange(map.getBounds()) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

export default function MapEventsLayer({ profile, onOpenGroup }) {
  const [viewBounds, setViewBounds] = useState(null)
  const [events, setEvents] = useState([])
  const [myInterests, setMyInterests] = useState(new Set())
  const busyRef = useRef(new Set())

  useEffect(() => {
    if (!viewBounds) return undefined
    let cancelled = false

    async function load() {
      try {
        const nowIso = new Date().toISOString()
        const { data, error } = await supabase
          .from('map_events')
          .select('id, user_id, title, lat, lng, starts_at, expires_at, interested_count, group_id, profiles!map_events_user_id_fkey(username, avatar_color), region_groups!map_events_group_id_fkey(id, name, bounds, scale, member_count, max_members, is_active, expires_at, topic)')
          .eq('status', 'active')
          .gt('expires_at', nowIso)
          .gte('lat', viewBounds.getSouth())
          .lte('lat', viewBounds.getNorth())
          .gte('lng', viewBounds.getWest())
          .lte('lng', viewBounds.getEast())
          .order('starts_at', { ascending: true })
          .limit(100)
        if (error) throw error
        if (!cancelled) setEvents(data || [])

        if (profile?.id && data?.length) {
          const { data: interestRows } = await supabase
            .from('map_event_interests')
            .select('event_id')
            .eq('user_id', profile.id)
            .in('event_id', data.map((e) => e.id))
          if (!cancelled) setMyInterests(new Set((interestRows || []).map((r) => r.event_id)))
        }
      } catch (err) {
        console.error('MapEventsLayer load:', err)
      }
    }

    load()
    const interval = setInterval(load, REFRESH_MS)
    return () => { cancelled = true; clearInterval(interval) }
  }, [viewBounds, profile?.id])

  async function toggleInterest(eventId) {
    if (busyRef.current.has(eventId)) return
    busyRef.current.add(eventId)
    try {
      const { data: nowInterested, error } = await supabase.rpc('toggle_event_interest', { p_event_id: eventId })
      if (error) throw error
      setMyInterests((prev) => {
        const next = new Set(prev)
        if (nowInterested) next.add(eventId); else next.delete(eventId)
        return next
      })
      setEvents((prev) => prev.map((e) => e.id === eventId
        ? { ...e, interested_count: Math.max(0, e.interested_count + (nowInterested ? 1 : -1)) }
        : e))
      toast.success(nowInterested ? 'Você tá dentro!' : 'Removido do evento')
    } catch (err) {
      console.error('toggleInterest:', err)
      toast.error('Não foi possível atualizar')
    } finally {
      busyRef.current.delete(eventId)
    }
  }

  const markers = useMemo(() => events.map((event) => {
    const now = Date.now()
    const isHappeningNow = new Date(event.starts_at).getTime() <= now && new Date(event.expires_at).getTime() >= now
    return { ...event, isHappeningNow }
  }), [events])

  return (
    <>
      <BoundsWatcher onChange={setViewBounds} />
      {markers.map((event) => (
        <Marker key={event.id} position={[event.lat, event.lng]} icon={makeEventIcon(event.isHappeningNow)}>
          <Popup>
            <div style={{ minWidth: 180 }}>
              <p style={{ margin: 0, fontWeight: 700, fontSize: 13 }}>{event.title}</p>
              <p style={{ margin: '4px 0', fontSize: 11, color: '#666' }}>
                por {event.profiles?.username || 'alguém'} · {event.isHappeningNow ? 'rolando agora' : `em ${Math.max(0, minutesUntil(event.starts_at))} min`}
              </p>
              <p style={{ margin: '0 0 8px', fontSize: 11, color: '#666' }}>{timeLabel(event.starts_at)}</p>
              <button
                onClick={() => toggleInterest(event.id)}
                style={{
                  width: '100%', padding: '6px 0', borderRadius: 8, border: 'none', cursor: 'pointer',
                  background: myInterests.has(event.id) ? '#00d4aa' : '#6c63ff', color: '#fff', fontSize: 12, fontWeight: 700,
                }}
              >
                {myInterests.has(event.id) ? `Dentro (${event.interested_count})` : `Quero ir (${event.interested_count})`}
              </button>
              {event.region_groups?.is_active && (
                <button
                  onClick={() => onOpenGroup?.(event.region_groups)}
                  style={{
                    width: '100%', padding: '6px 0', borderRadius: 8, border: '1px solid #6c63ff', cursor: 'pointer',
                    background: 'transparent', color: '#6c63ff', fontSize: 12, fontWeight: 700, marginTop: 6,
                  }}
                >
                  Abrir grupo do evento
                </button>
              )}
            </div>
          </Popup>
        </Marker>
      ))}
    </>
  )
}
