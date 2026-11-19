// src/components/MapEventsLayer.jsx
//
// Mesmo padrão do MapSlotPhotoLayer.jsx: fica dentro do <MapContainer> em
// MapPage.jsx, escuta os bounds visíveis e busca map_events ativos naquela
// área. Clicar num pin abre um popup com "tô interessado" (toggle_event_interest),
// avatares de quem confirmou, e ações do criador (editar/cancelar/compartilhar).
//
// Criar evento é feito pelo CreateMapEventModal.jsx. Editar é feito pelo
// EditMapEventModal.jsx (aberto via onEditEvent, controlado pelo MapPage.jsx)
// — esse componente aqui só lê, desenha e dispara as ações.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Marker, Popup, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { startVisiblePolling, getCachedSignedUrl } from '../lib/polling'

const REFRESH_MS = 120000
const INTERESTED_PREVIEW_LIMIT = 6

function timeLabel(iso) {
  return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function minutesUntil(iso) {
  return Math.round((new Date(iso).getTime() - Date.now()) / 60000)
}

function buildEventShareLink(eventId) {
  return `https://www.zonechat.com.br?event=${eventId}`
}

function makeEventIcon(isHappeningNow, isSponsored) {
  const pulse = isHappeningNow ? 'animation: zonechat-event-pulse 1.6s ease-in-out infinite;' : ''
  const bg = isSponsored ? '#ffd166' : (isHappeningNow ? '#00d4aa' : '#6c63ff')
  const ring = isSponsored ? '3px solid rgba(255,209,102,0.9)' : '2px solid rgba(255,255,255,0.85)'
  const size = isSponsored ? 34 : 30
  return L.divIcon({
    className: 'zonechat-map-event-pin',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};border:${ring};box-shadow:0 4px 14px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;font-size:${isSponsored ? 17 : 15}px;${pulse}">${isSponsored ? '⭐' : '📍'}</div>
      <style>@keyframes zonechat-event-pulse{0%,100%{box-shadow:0 0 0 0 rgba(0,212,170,0.5);}50%{box-shadow:0 0 0 8px rgba(0,212,170,0);}}</style>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  })
}

function BoundsWatcher({ onChange }) {
  const map = useMap()
  useMapEvents({ moveend: () => onChange(map.getBounds()) })
  useEffect(() => { onChange(map.getBounds()) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

function InterestedAvatars({ profiles }) {
  if (!profiles?.length) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 8 }}>
      {profiles.slice(0, INTERESTED_PREVIEW_LIMIT).map((p, i) => (
        <div
          key={p.id}
          title={p.username}
          style={{
            width: 22, height: 22, borderRadius: '50%',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 9, fontWeight: 700, color: '#fff',
            background: p.avatar_color || '#6c63ff',
            border: '1.5px solid #fff',
            marginLeft: i === 0 ? 0 : -7,
            flexShrink: 0,
          }}
        >
          {p.username?.slice(0, 2).toUpperCase()}
        </div>
      ))}
    </div>
  )
}

export default function MapEventsLayer({ profile, onOpenGroup, onEditEvent }) {
  const [viewBounds, setViewBounds] = useState(null)
  const [events, setEvents] = useState([])
  const [myInterests, setMyInterests] = useState(new Set())
  const [interestedPreviews, setInterestedPreviews] = useState({}) // event_id -> profiles[]
  const [photoUrls, setPhotoUrls] = useState({}) // event_id -> signed url
  const busyRef = useRef(new Set())
  const previewLoadedRef = useRef(new Set())
  const photoLoadedRef = useRef(new Set())

  useEffect(() => {
    if (!viewBounds) return undefined
    let cancelled = false

    async function load() {
      try {
        const nowIso = new Date().toISOString()
        const { data, error } = await supabase
          .from('map_events')
          .select('id, user_id, title, category, photo_path, is_sponsored, sponsor_name, lat, lng, starts_at, expires_at, interested_count, group_id, profiles!map_events_user_id_fkey(username, avatar_color), region_groups!map_events_group_id_fkey(id, name, bounds, scale, member_count, max_members, is_active, expires_at, topic, requires_approval)')
          .eq('status', 'active')
          .gt('expires_at', nowIso)
          .gte('lat', viewBounds.getSouth())
          .lte('lat', viewBounds.getNorth())
          .gte('lng', viewBounds.getWest())
          .lte('lng', viewBounds.getEast())
          .order('is_sponsored', { ascending: false })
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
    const stopPolling = startVisiblePolling(load, REFRESH_MS)
    return () => { cancelled = true; stopPolling() }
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
      previewLoadedRef.current.delete(eventId) // força recarregar avatares na próxima abertura
      loadInterestedPreview(eventId)
    } catch (err) {
      console.error('toggleInterest:', err)
      toast.error('Não foi possível atualizar')
    } finally {
      busyRef.current.delete(eventId)
    }
  }

  async function loadInterestedPreview(eventId) {
    if (previewLoadedRef.current.has(eventId)) return
    previewLoadedRef.current.add(eventId)
    try {
      const { data, error } = await supabase
        .from('map_event_interests')
        .select('profiles(id, username, avatar_color)')
        .eq('event_id', eventId)
        .order('created_at', { ascending: true })
        .limit(INTERESTED_PREVIEW_LIMIT)
      if (error) throw error
      const list = (data || []).map((row) => row.profiles).filter(Boolean)
      setInterestedPreviews((prev) => ({ ...prev, [eventId]: list }))
    } catch (err) {
      console.error('loadInterestedPreview:', err)
      previewLoadedRef.current.delete(eventId)
    }
  }

  async function loadEventPhoto(event) {
    if (!event.photo_path || photoLoadedRef.current.has(event.id)) return
    photoLoadedRef.current.add(event.id)
    try {
      const signedUrl = await getCachedSignedUrl(supabase, 'media', event.photo_path)
      if (!signedUrl) throw new Error('sign failed')
      setPhotoUrls((prev) => ({ ...prev, [event.id]: signedUrl }))
    } catch (err) {
      console.error('loadEventPhoto:', err)
      photoLoadedRef.current.delete(event.id)
    }
  }

  async function cancelEvent(eventId) {
    try {
      const { error } = await supabase.from('map_events').update({ status: 'cancelled' }).eq('id', eventId)
      if (error) throw error
      setEvents((prev) => prev.filter((e) => e.id !== eventId))
      toast.success('Evento cancelado')
    } catch (err) {
      console.error('cancelEvent:', err)
      toast.error('Não foi possível cancelar o evento')
    }
  }

  async function shareEvent(eventId) {
    const link = buildEventShareLink(eventId)
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Bora nessa? — ZoneChat', text: 'Marquei um evento no mapa, dá uma olhada:', url: link })
        return
      } catch { /* usuário cancelou */ }
    }
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Link do evento copiado!')
    } catch {
      toast.error('Não foi possível copiar o link')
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
      {markers.map((event) => {
        const isOwner = profile?.id && event.user_id === profile.id
        return (
          <Marker
            key={event.id}
            position={[event.lat, event.lng]}
            icon={makeEventIcon(event.isHappeningNow, event.is_sponsored)}
            eventHandlers={{ popupopen: () => { loadInterestedPreview(event.id); loadEventPhoto(event) } }}
          >
            <Popup>
              <div style={{ minWidth: 190, maxWidth: 220 }}>
                {(photoUrls[event.id] || event.photo_path) && (
                  <div style={{ margin: '-12px -20px 8px', borderRadius: '4px 4px 0 0', overflow: 'hidden', height: 110, background: '#1a1a26' }}>
                    {photoUrls[event.id] ? (
                      <img loading="lazy" decoding="async" src={photoUrls[event.id]} alt={event.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <div style={{ width: 16, height: 16, border: '2px solid rgba(255,255,255,0.2)', borderTopColor: '#fff', borderRadius: '50%' }} />
                      </div>
                    )}
                  </div>
                )}
                <p style={{ margin: 0, fontWeight: 700, fontSize: 13, display: 'flex', alignItems: 'center', gap: 5 }}>
                  {event.title}
                  {event.is_sponsored && (
                    <span style={{ fontSize: 9, fontWeight: 800, color: '#8a6d1f', background: '#ffd166', borderRadius: 99, padding: '1px 6px' }}>
                      PATROCINADO
                    </span>
                  )}
                </p>
                {event.is_sponsored && event.sponsor_name && (
                  <p style={{ margin: '2px 0 4px', fontSize: 10, color: '#a88a2e', fontWeight: 700 }}>
                    por {event.sponsor_name}
                  </p>
                )}
                <p style={{ margin: '4px 0', fontSize: 11, color: '#666' }}>
                  por {event.profiles?.username || 'alguém'} · {event.isHappeningNow ? 'rolando agora' : `em ${Math.max(0, minutesUntil(event.starts_at))} min`}
                </p>
                <p style={{ margin: '0 0 8px', fontSize: 11, color: '#666' }}>{timeLabel(event.starts_at)}</p>

                <InterestedAvatars profiles={interestedPreviews[event.id]} />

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

                <button
                  onClick={() => shareEvent(event.id)}
                  style={{
                    width: '100%', padding: '6px 0', borderRadius: 8, border: '1px solid #2a2a3d', cursor: 'pointer',
                    background: 'transparent', color: '#7a7a9a', fontSize: 12, fontWeight: 700, marginTop: 6,
                  }}
                >
                  Compartilhar evento
                </button>

                {isOwner && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <button
                      onClick={() => onEditEvent?.(event)}
                      style={{
                        flex: 1, padding: '6px 0', borderRadius: 8, border: '1px solid #2a2a3d', cursor: 'pointer',
                        background: 'transparent', color: '#e8e8f0', fontSize: 11, fontWeight: 700,
                      }}
                    >
                      Editar
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm('Cancelar esse evento? O pin some do mapa pra todo mundo.')) cancelEvent(event.id)
                      }}
                      style={{
                        flex: 1, padding: '6px 0', borderRadius: 8, border: '1px solid rgba(255,107,107,0.4)', cursor: 'pointer',
                        background: 'transparent', color: '#ff6b6b', fontSize: 11, fontWeight: 700,
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                )}
              </div>
            </Popup>
          </Marker>
        )
      })}
    </>
  )
}
