import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, Crown, Flame, MapPin, MessageCircle, RefreshCw, Rocket, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { startVisiblePolling } from '../lib/polling'
import { SEEKING_OPTIONS, adultErrorMessage, enableAdultForProfile } from '../lib/adult'
import { isPremiumActive } from '../lib/products'
import { loadAvatars } from './BoostedStrip.jsx'
import AdultEntryForm from './AdultEntryForm.jsx'
import PremiumPassModal from './PremiumPassModal.jsx'
import ProfileBoostModal from './ProfileBoostModal.jsx'

const ACCENT = '#ff4d6d'
const GENDER_LABEL = { female: 'Mulher', male: 'Homem', other: 'Outro' }

function Pill({ active, onClick, children, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        flex: 1, minHeight: 38, borderRadius: 10, border: 0, cursor: disabled ? 'not-allowed' : 'pointer',
        background: active ? ACCENT : 'transparent',
        color: active ? '#fff' : disabled ? '#3a3a55' : '#9a9ab0',
        fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700,
        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', padding: '0 6px',
      }}
    >
      {children}
    </button>
  )
}

function PersonRow({ person, onChat }) {
  const place = person.city ? `${person.city} - ${person.state}` : person.state
  return (
    <article
      style={{
        display: 'flex', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16,
        border: `1px solid ${person.boosted ? 'rgba(255,209,102,0.45)' : '#2a2a3d'}`,
        background: person.boosted ? 'linear-gradient(90deg, rgba(255,209,102,0.08), #151520 70%)' : '#151520',
      }}
    >
      <span style={{ position: 'relative', flexShrink: 0 }}>
        <span style={{
          width: 52, height: 52, borderRadius: 999, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: person.avatar_signed_url ? '#0a0a0f' : (person.avatar_color || '#6c63ff'),
          border: person.boosted ? '2px solid #ffd166' : '2px solid transparent',
        }}>
          {person.avatar_signed_url
            ? <img loading="lazy" decoding="async" src={person.avatar_signed_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            : <span style={{ color: '#fff', fontWeight: 800, fontSize: 18, fontFamily: 'Syne, sans-serif' }}>{String(person.username || '?').slice(0, 1).toUpperCase()}</span>}
        </span>
        <span style={{ position: 'absolute', right: 1, bottom: 1, width: 13, height: 13, borderRadius: 99, background: '#00d4aa', border: '2px solid #151520' }} />
      </span>

      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 5, color: '#f4f4fb', fontSize: 15, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{person.username}</span>
          {person.age ? <span style={{ color: '#c9c9db', fontWeight: 600 }}>, {person.age}</span> : null}
          {person.is_verified && <BadgeCheck size={14} color="#6c63ff" fill="#6c63ff33" style={{ flexShrink: 0 }} />}
          {person.is_premium && <Crown size={13} color="#ffd166" style={{ flexShrink: 0 }} />}
        </p>
        <p style={{ margin: '3px 0 0', color: '#8a8aa5', fontSize: 12, fontFamily: 'DM Sans, sans-serif', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span>{GENDER_LABEL[person.gender] || 'Perfil'}</span>
          {place && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><MapPin size={11} /> {place}</span>}
          {person.boosted && <span style={{ color: '#ffd166', fontWeight: 700 }}>· Destaque</span>}
        </p>
      </div>

      <button
        type="button"
        onClick={() => onChat(person)}
        style={{
          flexShrink: 0, minHeight: 42, padding: '0 16px', borderRadius: 999, border: 0, cursor: 'pointer',
          background: ACCENT, color: '#fff', fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 800,
          display: 'inline-flex', alignItems: 'center', gap: 6,
        }}
      >
        <MessageCircle size={15} /> Chamar
      </button>
    </article>
  )
}

export default function Sala18Page({ profile, setProfile, onOpenChat }) {
  const enabled = Boolean(profile?.adult_enabled && profile?.birthdate)
  const premium = isPremiumActive(profile)
  const [gender, setGender] = useState(profile?.seeking || 'all')
  const [scope, setScope] = useState('brasil')
  const [people, setPeople] = useState([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [showPremium, setShowPremium] = useState(false)
  const [showBoost, setShowBoost] = useState(false)
  const hasPlace = Boolean(profile?.state)

  const load = useCallback(async (silent = false) => {
    if (!enabled) return
    if (!silent) setLoading(true)
    try {
      const { data, error } = await supabase.rpc('sala18_online', {
        p_scope: scope,
        p_state: profile?.state || null,
        p_city: profile?.city || null,
        p_gender: gender,
      })
      if (error) throw error
      setPeople(await loadAvatars(data || []))
    } catch (err) {
      console.error('sala18:', err)
      if (!silent) toast.error('Não foi possível carregar a sala agora')
    } finally {
      if (!silent) setLoading(false)
    }
  }, [enabled, scope, gender, profile?.state, profile?.city])

  useEffect(() => {
    load(false)
    return startVisiblePolling(() => load(true), 60 * 1000)
  }, [load])

  async function handleEnable(values) {
    setSaving(true)
    try {
      const data = await enableAdultForProfile(profile.id, values)
      setProfile?.(data)
      setGender(values.seeking || 'all')
      toast.success('Você está na Sala +18')
    } catch (err) {
      toast.error(adultErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function setVisible(next) {
    setSaving(true)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ adult_enabled: next, last_active_at: new Date().toISOString() })
        .eq('id', profile.id)
        .select('*')
        .single()
      if (error) throw error
      setProfile?.(data)
    } catch (err) {
      toast.error(adultErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function saveSeeking(value) {
    setGender(value)
    if (value === profile?.seeking) return
    const { data } = await supabase.from('profiles').update({ seeking: value }).eq('id', profile.id).select('*').single()
    if (data) setProfile?.(data)
  }

  function handleChat(person) {
    onOpenChat?.({
      id: person.id,
      username: person.username,
      avatar_color: person.avatar_color,
      avatar_url: person.avatar_url,
      avatar_signed_url: person.avatar_signed_url,
      is_guest: person.is_guest,
      intent: 'adult',
    }, 'sala18')
  }

  // ── Ainda nao entrou na sala: tela de entrada ───────────────
  if (!enabled) {
    return (
      <div style={{ minHeight: '100%', background: '#0a0a0f', padding: '20px 16px 32px' }}>
        <div style={{ maxWidth: 480, margin: '0 auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
            <span style={{ width: 40, height: 40, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,77,109,0.14)', border: '1px solid rgba(255,77,109,0.4)' }}>
              <Flame size={20} color={ACCENT} />
            </span>
            <h1 style={{ margin: 0, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontSize: 22, fontWeight: 800 }}>Sala +18</h1>
          </div>
          <p style={{ margin: '0 0 20px', color: '#9a9ab0', fontSize: 14, lineHeight: 1.55, fontFamily: 'DM Sans, sans-serif' }}>
            Veja quem está online agora procurando conversa +18 e chame no privado. Só para maiores de 18, com consentimento.
          </p>
          <AdultEntryForm
            askGender={!profile?.gender || profile.gender === 'other'}
            initialGender={profile?.gender || ''}
            initialSeeking={profile?.seeking || ''}
            busy={saving}
            submitLabel="Entrar na Sala +18"
            onSubmit={handleEnable}
          />
        </div>
      </div>
    )
  }

  const scopeOptions = [
    { id: 'city', label: profile?.city || 'Cidade', disabled: !profile?.city },
    { id: 'state', label: profile?.state || 'Estado', disabled: !hasPlace },
    { id: 'brasil', label: 'Brasil' },
  ]

  return (
    <div style={{ minHeight: '100%', background: '#0a0a0f' }}>
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '14px 16px 28px', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div style={{ minWidth: 0 }}>
            <h1 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontSize: 20, fontWeight: 800 }}>
              <Flame size={20} color={ACCENT} /> Sala +18
            </h1>
            <p style={{ margin: '2px 0 0', color: '#8a8aa5', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>
              <span style={{ color: '#00d4aa', fontWeight: 700 }}>● {people.length}</span> online agora {gender === 'female' ? '(mulheres)' : gender === 'male' ? '(homens)' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setVisible(!profile.adult_enabled)}
            disabled={saving}
            style={{ flexShrink: 0, minHeight: 36, padding: '0 12px', borderRadius: 999, cursor: 'pointer', border: '1px solid #2a2a3d', background: '#12121a', color: '#c9c9db', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700 }}
            title="Aparecer ou não na sala para outras pessoas"
          >
            Sair da sala
          </button>
        </div>

        <div style={{ display: 'flex', gap: 4, padding: 4, background: '#12121a', border: '1px solid #2a2a3d', borderRadius: 14 }}>
          {SEEKING_OPTIONS.map((opt) => (
            <Pill key={opt.value} active={gender === opt.value} onClick={() => saveSeeking(opt.value)}>{opt.label}</Pill>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 4, padding: 4, background: '#12121a', border: '1px solid #2a2a3d', borderRadius: 14 }}>
          {scopeOptions.map((opt) => (
            <Pill key={opt.id} active={scope === opt.id} disabled={opt.disabled} onClick={() => !opt.disabled && setScope(opt.id)}>{opt.label}</Pill>
          ))}
        </div>

        {/* Monetizacao clara: destaque na sala */}
        <button
          type="button"
          onClick={() => setShowBoost(true)}
          style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', cursor: 'pointer', border: '1px solid rgba(255,209,102,0.4)', background: 'rgba(255,209,102,0.07)', borderRadius: 14, padding: '10px 12px' }}
        >
          <Rocket size={18} color="#ffd166" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', color: '#ffd166', fontSize: 13, fontWeight: 800, fontFamily: 'DM Sans, sans-serif' }}>Apareça em 1º na sala</span>
            <span style={{ display: 'block', color: '#c9c9db', fontSize: 11.5, fontFamily: 'DM Sans, sans-serif' }}>30 min em destaque por R$ 2,90 · mais gente te chama</span>
          </span>
        </button>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="w-7 h-7 border-2 border-t-transparent rounded-full animate-spin" style={{ borderColor: ACCENT, borderTopColor: 'transparent' }} />
            <p className="text-zone-muted text-sm font-body">Procurando quem está online...</p>
          </div>
        ) : people.length === 0 ? (
          <article style={{ border: '1px solid #2a2a3d', borderRadius: 16, background: '#151520', padding: 18, textAlign: 'center' }}>
            <p style={{ margin: 0, color: '#f4f4fb', fontSize: 15, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>Ninguém online com esse filtro agora</p>
            <p style={{ margin: '6px 0 14px', color: '#8a8aa5', fontSize: 13, lineHeight: 1.5, fontFamily: 'DM Sans, sans-serif' }}>
              Você continua visível na sala: quem entrar te vê e pode te chamar. Deixe as notificações ligadas.
            </p>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
              {gender !== 'all' && <button type="button" className="btn-ghost text-xs" onClick={() => saveSeeking('all')}>Ver todos</button>}
              {scope !== 'brasil' && <button type="button" className="btn-ghost text-xs" onClick={() => setScope('brasil')}>Ver o Brasil</button>}
              <button type="button" className="btn-ghost text-xs" onClick={() => load(false)} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <RefreshCw size={12} /> Atualizar
              </button>
            </div>
          </article>
        ) : (
          <div style={{ display: 'grid', gap: 8 }}>
            {people.map((person) => <PersonRow key={person.id} person={person} onChat={handleChat} />)}
          </div>
        )}

        {!premium && (
          <button
            type="button"
            onClick={() => setShowPremium(true)}
            style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', cursor: 'pointer', border: '1px solid #2a2a3d', background: '#12121a', borderRadius: 14, padding: '10px 12px' }}
          >
            <Crown size={16} color="#ffa94d" style={{ flexShrink: 0 }} />
            <span style={{ color: '#9a9ab0', fontSize: 12, lineHeight: 1.45, fontFamily: 'DM Sans, sans-serif' }}>
              Grátis: 5 conversas novas sem resposta por dia. <strong style={{ color: '#ffd166' }}>Passe 24h R$ 4,90</strong> libera conversas ilimitadas e te coloca no topo.
            </span>
          </button>
        )}

        <p style={{ margin: '4px 0 0', display: 'flex', gap: 8, alignItems: 'flex-start', color: '#6f6f8a', fontSize: 11, lineHeight: 1.5, fontFamily: 'DM Sans, sans-serif' }}>
          <ShieldCheck size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          Só maiores de 18. Respeite o "não". Proibido menores, venda de conteúdo e assédio. Use denunciar e bloquear no chat.
        </p>
      </div>

      {showPremium && <PremiumPassModal profile={profile} reason="Converse com quantas pessoas quiser na Sala +18." onClose={() => setShowPremium(false)} />}
      {showBoost && <ProfileBoostModal profile={profile} onClose={() => setShowBoost(false)} />}
    </div>
  )
}
