import { useEffect, useState } from 'react'
import { Plus, Rocket } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { getCachedSignedUrl, startVisiblePolling } from '../lib/polling'

const STRIP_LIMIT = 20

function isOnline(person, presenceMap = {}) {
  if (presenceMap[person.id]) return true
  return Boolean(person.last_active_at && Date.now() - new Date(person.last_active_at).getTime() < 4 * 60 * 1000)
}

export async function loadAvatars(people) {
  const withAvatar = await Promise.all(people.map(async (person) => {
    if (!person.avatar_url) return person
    const url = await getCachedSignedUrl(supabase, 'media', person.avatar_url)
    return url ? { ...person, avatar_signed_url: url } : person
  }))
  const missing = withAvatar.filter((p) => !p.avatar_signed_url).map((p) => p.id)
  if (!missing.length) return withAvatar
  const firstPhoto = {}
  try {
    const { data } = await supabase
      .from('profile_photos')
      .select('user_id, storage_path, position')
      .in('user_id', missing)
      .eq('status', 'approved')
      .order('position', { ascending: true })
    for (const row of data || []) {
      if (row?.storage_path && !firstPhoto[row.user_id]) firstPhoto[row.user_id] = row.storage_path
    }
  } catch {
    // sem foto: usa iniciais
  }
  return Promise.all(withAvatar.map(async (person) => {
    const path = !person.avatar_signed_url && firstPhoto[person.id]
    if (!path) return person
    return { ...person, avatar_signed_url: await getCachedSignedUrl(supabase, 'media', path) }
  }))
}

// Faixa "Em destaque agora": perfis com boost ativo, filtrados pelo alcance
// do mural (cidade / estado / Brasil). O primeiro item sempre vende o boost.
export default function BoostedStrip({ scope, place, profile, presenceMap = {}, onOpenProfile, onBoost }) {
  const [people, setPeople] = useState([])
  const [loaded, setLoaded] = useState(false)
  const city = place?.city || ''
  const state = place?.state || ''

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        let query = supabase
          .from('profiles')
          .select('id, username, avatar_color, avatar_url, is_verified, is_guest, city, state, hide_city, boost_until, last_active_at')
          .gt('boost_until', new Date().toISOString())
          .order('boost_until', { ascending: false })
          .limit(STRIP_LIMIT)
        if (scope === 'city' && city) query = query.eq('state', state).ilike('city', city)
        else if (scope === 'state' && state) query = query.eq('state', state)
        const { data, error } = await query
        if (error) throw error
        const withPhotos = await loadAvatars(data || [])
        if (!cancelled) setPeople(withPhotos)
      } catch (err) {
        console.error('boosted strip:', err)
        if (!cancelled) setPeople([])
      } finally {
        if (!cancelled) setLoaded(true)
      }
    }
    load()
    const stop = startVisiblePolling(load, 3 * 60 * 1000)
    return () => { cancelled = true; stop?.() }
  }, [scope, city, state])

  const placeName = scope === 'brasil' ? 'do Brasil' : scope === 'state' ? `de ${state || 'seu estado'}` : `de ${city || 'sua cidade'}`
  const myBoostActive = Boolean(profile?.boost_until && new Date(profile.boost_until).getTime() > Date.now())
  const sorted = [...people].sort((a, b) => {
    const ao = isOnline(a, presenceMap) ? 1 : 0
    const bo = isOnline(b, presenceMap) ? 1 : 0
    if (ao !== bo) return bo - ao
    return 0
  })

  if (!loaded) return null

  // Ninguem em destaque: o espaco vazio tambem vende.
  if (sorted.length === 0) {
    return (
      <button
        type="button"
        onClick={onBoost}
        style={{
          display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', cursor: 'pointer',
          border: '1px dashed rgba(159,153,255,0.45)', background: 'rgba(159,153,255,0.06)', borderRadius: 14, padding: '10px 12px',
        }}
      >
        <span style={{ width: 40, height: 40, borderRadius: 999, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(159,153,255,0.14)', border: '2px solid rgba(159,153,255,0.6)' }}>
          <Rocket size={16} color="#c4bfff" />
        </span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: 'block', color: '#e8e8f0', fontSize: 13, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>
            Apareça aqui pra todo mundo {placeName}
          </span>
          <span style={{ display: 'block', color: '#9a9ab0', fontSize: 11.5, fontFamily: 'DM Sans, sans-serif', marginTop: 2 }}>
            Seu perfil em destaque no topo do mural · a partir de R$ 2,90
          </span>
        </span>
      </button>
    )
  }

  return (
    <div>
      <p style={{ margin: '0 0 8px', color: '#9a9ab0', fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif', display: 'flex', alignItems: 'center', gap: 5 }}>
        <Rocket size={11} color="#c4bfff" /> Em destaque agora {placeName}
      </p>
      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 4, scrollbarWidth: 'none', margin: '0 -16px', padding: '0 16px 4px' }}>
        {!myBoostActive && (
          <button type="button" onClick={onBoost} style={itemStyle}>
            <span style={{ ...ringStyle, borderStyle: 'dashed', borderColor: 'rgba(159,153,255,0.6)', background: 'rgba(159,153,255,0.08)' }}>
              <Plus size={20} color="#c4bfff" />
            </span>
            <span style={labelStyle}>Você aqui</span>
          </button>
        )}
        {sorted.map((person) => {
          const isMe = person.id === profile?.id
          const online = isOnline(person, presenceMap)
          const sub = person.hide_city || scope === 'brasil' ? person.state : person.city
          return (
            <button key={person.id} type="button" onClick={() => (isMe ? onBoost?.() : onOpenProfile?.(person))} style={itemStyle} title={person.username}>
              <span style={{ position: 'relative' }}>
                <span style={{ ...ringStyle, borderColor: '#9f99ff', boxShadow: '0 0 14px rgba(159,153,255,0.35)', background: person.avatar_signed_url ? '#0a0a0f' : (person.avatar_color || '#6c63ff') }}>
                  {person.avatar_signed_url
                    ? <img loading="lazy" decoding="async" src={person.avatar_signed_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 999 }} />
                    : <span style={{ color: '#fff', fontWeight: 800, fontSize: 16, fontFamily: 'Syne, sans-serif' }}>{String(person.username || '?').slice(0, 1).toUpperCase()}</span>}
                </span>
                {online && <span style={{ position: 'absolute', right: 1, bottom: 1, width: 12, height: 12, borderRadius: 99, background: '#00d4aa', border: '2px solid #0a0a0f' }} />}
              </span>
              <span style={labelStyle}>{isMe ? 'Você' : person.username}</span>
              {sub && <span style={{ ...labelStyle, color: '#6f6f8a', fontWeight: 500, marginTop: -2 }}>{sub}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

const itemStyle = {
  flexShrink: 0, width: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
  background: 'none', border: 0, padding: 0, cursor: 'pointer',
}

const ringStyle = {
  width: 56, height: 56, borderRadius: 999, border: '2px solid', padding: 2, boxSizing: 'border-box',
  display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden',
}

const labelStyle = {
  maxWidth: 64, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  color: '#d8d8e4', fontSize: 11, fontWeight: 600, fontFamily: 'DM Sans, sans-serif',
}
