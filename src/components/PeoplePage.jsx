import { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Users, RefreshCw, MessageCircle, Zap, MapPin, ChevronRight, Send, Crown, Search, SlidersHorizontal, BadgeCheck, Shuffle, X as XIcon, Rocket, Lock } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { toast } from 'sonner'
import PublicProfileModal from './PublicProfileModal.jsx'
import RandomMatchCard from './RandomMatchCard.jsx'

async function resolveCoverUrl(storagePath) {
  if (!storagePath) return null
  const { data } = await supabase.storage.from('media').createSignedUrl(storagePath, 3600)
  return data?.signedUrl || null
}

async function resolveDisplayAvatarUrl(userId, avatarUrlValue) {
  if (avatarUrlValue) {
    const { data } = await supabase.storage.from('media').createSignedUrl(avatarUrlValue, 3600)
    if (data?.signedUrl) return data.signedUrl
  }
  if (!userId) return null
  try {
    const { data: photo } = await supabase
      .from('profile_photos')
      .select('storage_path')
      .eq('user_id', userId)
      .eq('status', 'approved')
      .order('position', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (!photo?.storage_path) return null
    const { data: signed } = await supabase.storage.from('media').createSignedUrl(photo.storage_path, 3600)
    return signed?.signedUrl || null
  } catch {
    return null
  }
}

function isActiveRecord(record) {
  return record?.is_active !== false && (!record.expires_at || new Date(record.expires_at).getTime() > Date.now())
}

const TOPIC_LABELS = {
  geral: 'Geral',
  eventos: 'Eventos',
  amizade: 'Amizade',
  ajuda: 'Ajuda',
  compra_venda: 'Compra/venda',
  adulto: '+18',
}

const SCALE_COLORS = {
  Bairro: '#00d4aa',
  Cidade: '#6c63ff',
  Estado: '#ffa94d',
  País: '#ff6b6b',
  Continente: '#f06595',
  Mundo: '#888780',
}

function formatPresence(person, presenceMap = {}) {
  if (presenceMap[person.id]) return { label: 'online agora', color: '#00d4aa' }
  if (person.last_seen_at) {
    const delta = Date.now() - new Date(person.last_seen_at).getTime()
    if (delta <= 5 * 60 * 1000) return { label: 'ativo há 5 min', color: '#74c0fc' }
  }
  if (person.passedHereToday) return { label: 'passou por aqui hoje', color: '#ffa94d' }
  return { label: 'zona ativa', color: '#7a7a9a' }
}

function OverlapBar({ pct, scaleLabel, scaleColor }) {
  const color = scaleColor || (pct >= 0.8 ? '#00d4aa' : pct >= 0.5 ? '#6c63ff' : '#ffa94d')
  return (
    <div className="mt-1.5">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-1.5">
          <span className="text-zone-muted text-[10px] font-body">área em comum</span>
          {scaleLabel && (
            <span
              style={{
                fontSize: 9,
                fontFamily: 'DM Sans, sans-serif',
                fontWeight: 500,
                background: (scaleColor || '#6c63ff') + '25',
                color: scaleColor || '#6c63ff',
                borderRadius: 99,
                padding: '1px 5px',
              }}
            >
              {scaleLabel}
            </span>
          )}
        </div>
        <span className="font-mono text-[10px] font-medium" style={{ color }}>
          {Math.round(pct * 100)}%
        </span>
      </div>
      <div className="h-1 bg-zone-surface rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${Math.round(pct * 100)}%`, background: color }}
        />
      </div>
    </div>
  )
}

function PersonCard({ person, onChat, onInvite, onOpenProfile, presenceMap }) {
  const initials = person.username?.slice(0, 2).toUpperCase() || '??'
  const genderLabel = person.gender === 'male' ? 'H' : person.gender === 'female' ? 'M' : '-'
  const scaleColor = SCALE_COLORS[person.scaleLabel] || person.scaleColor || '#7a7a9a'
  const presence = formatPresence(person, presenceMap)

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 p-3 rounded-xl bg-zone-surface border hover:border-zone-ghost transition-all duration-200"
      style={{
        borderColor: person.isBoosted ? 'rgba(159, 153, 255, 0.4)' : person.isPremiumHighlight ? 'rgba(255, 209, 102, 0.3)' : undefined,
        background: person.isBoosted
          ? 'linear-gradient(180deg, rgba(159,153,255,0.09), rgba(26,26,38,0.96))'
          : person.isPremiumHighlight ? 'linear-gradient(180deg, rgba(255,209,102,0.06), rgba(26,26,38,0.96))' : undefined,
        boxShadow: person.isBoosted ? '0 10px 30px rgba(159, 153, 255, 0.10)' : person.isPremiumHighlight ? '0 10px 30px rgba(255, 209, 102, 0.06)' : undefined,
      }}
    >
      <div className="relative flex-shrink-0 cursor-pointer" onClick={() => onOpenProfile(person)}>
       <div
  className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-display font-bold text-white overflow-hidden"
  style={{ background: person.avatar_signed_url ? '#0a0a0f' : (person.avatar_color || '#6c63ff') }}
>
  {person.avatar_signed_url ? (
    <img src={person.avatar_signed_url} alt={person.username} className="w-full h-full object-cover" />
  ) : initials}
</div>
        <div
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-zone-muted rounded-full border-2 border-zone-card"
          title="Zona ativa, não necessariamente online"
        />
      </div>
      <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onOpenProfile(person)}>
        <div className="flex items-center gap-1.5">
          <span className="text-zone-text text-sm font-body font-medium truncate">{person.username}</span>
          {person.is_verified && <BadgeCheck className="w-3.5 h-3.5 text-[#6c63ff] flex-shrink-0" fill="#6c63ff33" title="Verificado" />}
          <span className="text-zone-muted text-[10px] font-mono bg-zone-card px-1.5 py-0.5 rounded">{genderLabel}</span>
          {person.isBoosted && (
            <span className="text-[9px] font-body font-bold text-[#c4bfff] bg-[#9f99ff]/15 border border-[#9f99ff]/30 rounded-full px-1.5 py-0.5 inline-flex items-center gap-1">
              <Rocket className="w-2.5 h-2.5" />
              em alta
            </span>
          )}
          {person.isPremiumHighlight && !person.isBoosted && (
            <span className="text-[9px] font-body font-bold text-[#ffd166] bg-[#ffd166]/10 border border-[#ffd166]/20 rounded-full px-1.5 py-0.5 inline-flex items-center gap-1">
              <Crown className="w-2.5 h-2.5" />
              destaque
            </span>
          )}
          {(person.intent === 'adult' || person.zone_mode === 'adult') && (
            <span className="text-[9px] font-body font-bold text-[#ffb8b8] bg-[#ff4d5e]/15 border border-[#ff4d5e]/30 rounded-full px-1.5 py-0.5">+18</span>
          )}
        </div>
        <div className="mt-1 text-[10px] font-body" style={{ color: presence.color }}>
          {presence.label}
        </div>
        {typeof person.overlap === 'number' && (
          <OverlapBar pct={person.overlap} scaleLabel={person.scaleLabel} scaleColor={scaleColor} />
        )}
      </div>
      <div className="flex items-center gap-1.5 flex-shrink-0">
        <button
          onClick={() => onInvite(person)}
          className="w-9 h-9 bg-zone-surface hover:bg-zone-card border border-zone-border rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95"
          title="Convidar para grupo"
        >
          <Send className="w-4 h-4 text-zone-muted" />
        </button>
        <button
          onClick={() => onChat(person, 'people_discovery')}
          className="w-9 h-9 bg-zone-accent/10 hover:bg-zone-accent/20 border border-zone-accent/30 rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95"
          title="Abrir chat"
        >
          <MessageCircle className="w-4 h-4 text-zone-accent" />
        </button>
      </div>
    </motion.div>
  )
}

function GroupCard({ group, onOpenGroup }) {
  const normalizedScale = group.scale ? group.scale.charAt(0).toUpperCase() + group.scale.slice(1) : 'Mundo'
  const scaleColor = SCALE_COLORS[normalizedScale] || '#7a7a9a'
  const pct = Math.round((group.member_count / group.max_members) * 100)
  const isFull = group.member_count >= group.max_members
  const [coverUrl, setCoverUrl] = useState(null)

  useEffect(() => {
    let cancelled = false
    if (group.cover_photo_path) {
      resolveCoverUrl(group.cover_photo_path).then((url) => { if (!cancelled) setCoverUrl(url) })
    } else {
      setCoverUrl(null)
    }
    return () => { cancelled = true }
  }, [group.cover_photo_path])

  return (
    <motion.button
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => onOpenGroup(group)}
      className="w-full flex items-center gap-3 p-3 rounded-xl bg-zone-surface border border-zone-border hover:border-zone-ghost transition-all duration-200 text-left"
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 overflow-hidden"
        style={{ background: scaleColor + '20', border: `1px solid ${scaleColor}40` }}
      >
        {coverUrl ? (
          <img src={coverUrl} alt="" className="w-full h-full object-cover" />
        ) : (
          <Users className="w-5 h-5" style={{ color: scaleColor }} />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="text-zone-text text-sm font-body font-medium truncate">{group.name}</span>
          <span
            style={{
              fontSize: 9,
              fontFamily: 'DM Sans, sans-serif',
              fontWeight: 500,
              background: scaleColor + '25',
              color: scaleColor,
              borderRadius: 99,
              padding: '1px 5px',
              flexShrink: 0,
            }}
          >
            {group.scale}
          </span>
          <span className="text-[9px] font-body font-semibold text-[#74c0fc] bg-[#378ADD]/10 border border-[#378ADD]/20 rounded-full px-1.5 py-0.5 flex-shrink-0">
            {TOPIC_LABELS[group.topic] || TOPIC_LABELS.geral}
          </span>
          {group.requires_approval && (
            <span title="Aprovação do criador" className="flex-shrink-0 text-[#ffd166]">
              <Lock className="w-3 h-3" />
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex-1 h-1 bg-zone-card rounded-full overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${pct}%`, background: isFull ? '#ff6b6b' : scaleColor }} />
          </div>
          <span className="text-zone-muted text-[10px] font-mono flex-shrink-0">
            {group.member_count}/{group.max_members}
          </span>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-zone-muted flex-shrink-0" />
    </motion.button>
  )
}

export default function PeoplePage({ profile, myZone, myZoneMode = 'normal', nearbyPeople, loading, onOpenChat, onRefresh, onOpenGroup, presenceMap = {}, todayAreaCount = 0, initialTab = 'people' }) {
  const [tab, setTab] = useState(initialTab)
  const [peopleQuery, setPeopleQuery] = useState('')
  const [groups, setGroups] = useState([])
  const [loadingGroups, setLoadingGroups] = useState(false)
  const [inviteTarget, setInviteTarget] = useState(null)
  const [myGroups, setMyGroups] = useState([])
  const [loadingInvites, setLoadingInvites] = useState(false)
  const [pendingInvites, setPendingInvites] = useState([])
  const [profileViewTarget, setProfileViewTarget] = useState(null)
  const [discoveryMode, setDiscoveryMode] = useState('area')
  const [onlineUsers, setOnlineUsers] = useState([])
  const [loadingOnline, setLoadingOnline] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [genderFilter, setGenderFilter] = useState('all')
  const [minAge, setMinAge] = useState('')
  const [maxAge, setMaxAge] = useState('')

  useEffect(() => {
    if (tab === 'groups' && myZone) {
      fetchGroups()
      fetchInvites()
    }
  }, [tab, myZone])

  useEffect(() => {
    setTab(initialTab)
  }, [initialTab])

  const filteredPeople = (discoveryMode === 'online' ? onlineUsers : nearbyPeople)
    .filter((person) => {
      if (!(person.username || '').toLowerCase().includes(peopleQuery.trim().toLowerCase())) return false
      if (genderFilter !== 'all' && person.gender !== genderFilter) return false
      if (minAge && (!person.age || person.age < Number(minAge))) return false
      if (maxAge && (!person.age || person.age > Number(maxAge))) return false
      return true
    })
    // Boost pago vai pro topo, acima até do destaque premium — é o que o
    // usuário está pagando por resultado imediato.
    .sort((a, b) => Number(Boolean(b.isBoosted)) - Number(Boolean(a.isBoosted)))
  const activeFilterCount = (genderFilter !== 'all' ? 1 : 0) + (minAge ? 1 : 0) + (maxAge ? 1 : 0)

  async function fetchGroups() {
    if (!myZone) return
    setLoadingGroups(true)
    try {
      const { data } = await supabase
        .from('region_groups')
        .select('*')
        .eq('is_active', true)
        .order('member_count', { ascending: false })

      const filtered = (data || []).filter(g => {
        if (!isActiveRecord(g) || !g.bounds) return false
        const latN = Math.min(myZone.north, g.bounds.north)
        const latS = Math.max(myZone.south, g.bounds.south)
        const lngE = Math.min(myZone.east, g.bounds.east)
        const lngW = Math.max(myZone.west, g.bounds.west)
        return latN > latS && lngE > lngW
      })
      setGroups(filtered)
    } catch (err) {
      console.error('fetchGroups:', err)
    } finally {
      setLoadingGroups(false)
    }
  }

  async function fetchInvites() {
    try {
      const { data } = await supabase
        .from('group_invites')
        .select('id, group_id, inviter_id, status, region_groups(*)')
        .eq('invitee_id', profile.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
      setPendingInvites((data || []).filter(invite => invite.region_groups && isActiveRecord(invite.region_groups)))
    } catch {
      setPendingInvites([])
    }
  }

  // Descoberta global: qualquer pessoa online agora no app, sem depender de
  // overlap de zona. Serve pra quando a área do usuário está vazia.
  async function fetchOnlineUsers() {
    const onlineIds = Object.keys(presenceMap).filter((id) => id !== profile.id)
    if (onlineIds.length === 0) {
      setOnlineUsers([])
      return
    }
    setLoadingOnline(true)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, username, avatar_color, avatar_url, gender, age, is_verified, is_premium, plan, premium_until, boost_until')
        .in('id', onlineIds.slice(0, 60))
      if (error) throw error

      const withAvatars = await Promise.all((data || []).map(async (person) => ({
        ...person,
        avatar_signed_url: await resolveDisplayAvatarUrl(person.id, person.avatar_url),
        isPremiumHighlight: Boolean(
          person.is_premium || person.plan === 'premium' || person.plan === 'premium_pass' ||
          (person.premium_until && new Date(person.premium_until).getTime() > Date.now())
        ),
        isBoosted: Boolean(person.boost_until && new Date(person.boost_until).getTime() > Date.now()),
      })))
      setOnlineUsers(withAvatars)
    } catch (err) {
      console.error('fetchOnlineUsers:', err)
      setOnlineUsers([])
    } finally {
      setLoadingOnline(false)
    }
  }

  useEffect(() => {
    if (tab === 'people' && discoveryMode === 'online') fetchOnlineUsers()
  }, [tab, discoveryMode, presenceMap])

  async function openInvite(person) {
    setInviteTarget(person)
    setLoadingInvites(true)
    try {
      const { data } = await supabase
        .from('region_groups')
        .select('id, name, topic, member_count, max_members, expires_at, is_active')
        .eq('creator_id', profile.id)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
      setMyGroups((data || []).filter(isActiveRecord))
    } catch (err) {
      console.error('openInvite:', err)
      setMyGroups([])
    } finally {
      setLoadingInvites(false)
    }
  }

  async function sendInvite(group) {
    if (!inviteTarget) return
    try {
      const { error } = await supabase.from('group_invites').upsert({
        group_id: group.id,
        inviter_id: profile.id,
        invitee_id: inviteTarget.id,
        status: 'pending',
        updated_at: new Date().toISOString(),
      }, { onConflict: 'group_id,invitee_id' })
      if (error) throw error
      toast.success(`Convite enviado para ${inviteTarget.username}`)
      setInviteTarget(null)
    } catch (err) {
      console.error('sendInvite:', err)
      toast.error('Não foi possível enviar convite. Rode o SQL de convites.')
    }
  }

  async function answerInvite(invite, status) {
    try {
      if (status === 'accepted') {
        const { error: memberError } = await supabase
          .from('region_group_members')
          .upsert({ group_id: invite.group_id, user_id: profile.id }, { onConflict: 'group_id,user_id' })
        if (memberError) throw memberError
      }
      const { error } = await supabase
        .from('group_invites')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', invite.id)
      if (error) throw error
      toast.success(status === 'accepted' ? 'Convite aceito' : 'Convite recusado')
      fetchInvites()
      fetchGroups()
      if (status === 'accepted') onOpenGroup(invite.region_groups)
    } catch (err) {
      console.error('answerInvite:', err)
      toast.error('Não foi possível responder ao convite')
    }
  }

  return (
    <div className="h-full flex flex-col bg-zone-bg">
      <div className="flex items-center justify-between px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-zone-accent/10 border border-zone-accent/20 rounded-lg flex items-center justify-center flex-shrink-0">
            <Users className="w-3.5 h-3.5 text-zone-accent" />
          </div>
          <div className="min-w-0">
            <p className="text-zone-text text-sm font-body font-medium truncate">
              {tab === 'people'
                ? discoveryMode === 'random'
                  ? 'Papo aleatório'
                  : discoveryMode === 'online'
                    ? `${onlineUsers.length} pessoa${onlineUsers.length !== 1 ? 's' : ''} online agora`
                    : `${nearbyPeople.length} pessoa${nearbyPeople.length !== 1 ? 's' : ''} na área${myZoneMode === 'adult' ? ' +18' : ''}`
                : `${groups.length} grupo${groups.length !== 1 ? 's' : ''} na área`}
            </p>
            {tab === 'people' && (
              <p className="text-zone-muted text-[10px] font-body mt-0.5 truncate">
                {discoveryMode === 'random' ? 'Conecta com qualquer pessoa esperando, na hora.' : discoveryMode === 'online' ? 'Qualquer pessoa ativa no app agora, de qualquer lugar.' : 'Mostra zonas ativas, mesmo se a pessoa saiu do app.'}
              </p>
            )}
          </div>
        </div>
        {!(tab === 'people' && discoveryMode === 'random') && (
        <button
          onClick={() => tab === 'people' ? (discoveryMode === 'online' ? fetchOnlineUsers() : onRefresh()) : fetchGroups()}
          disabled={loading || loadingGroups || loadingOnline}
          className="p-2 text-zone-muted hover:text-zone-text transition-colors flex-shrink-0"
          title="Atualizar lista"
        >
          <RefreshCw className={`w-4 h-4 ${(loading || loadingGroups || loadingOnline) ? 'animate-spin' : ''}`} />
        </button>
        )}
      </div>

      {myZone && todayAreaCount > 0 && (
        <div className="px-4 py-2 border-b border-zone-border bg-zone-surface/60 flex items-center gap-2 flex-shrink-0">
          <div className="w-1.5 h-1.5 rounded-full bg-zone-teal online-dot" />
          <p className="text-zone-muted text-[11px] font-body">
            {todayAreaCount} pessoa{todayAreaCount !== 1 ? 's' : ''} passou{todayAreaCount !== 1 ? 'ram' : ''} por essa área hoje.
          </p>
        </div>
      )}

      <div className="flex bg-zone-surface border-b border-zone-border flex-shrink-0">
        {[
          { id: 'people', label: 'Pessoas' },
          { id: 'groups', label: 'Grupos' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-2.5 text-xs font-body font-medium transition-all duration-200 border-b-2 ${
              tab === t.id
                ? 'text-zone-accent border-zone-accent'
                : 'text-zone-muted border-transparent hover:text-zone-text'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'people' && (
        <div className="flex items-center gap-1.5 px-4 py-2.5 border-b border-zone-border bg-zone-surface/50 flex-shrink-0 flex-wrap">
          {[
            { id: 'area', label: 'Por área' },
            { id: 'online', label: 'Online agora' },
            { id: 'random', label: 'Aleatório' },
          ].map((m) => (
            <button
              key={m.id}
              onClick={() => setDiscoveryMode(m.id)}
              className={`px-3 py-1.5 rounded-full text-[11px] font-body font-semibold transition-all duration-200 flex items-center gap-1 ${
                discoveryMode === m.id
                  ? 'bg-zone-accent text-white'
                  : 'bg-zone-card text-zone-muted border border-zone-border hover:text-zone-text'
              }`}
            >
              {m.id === 'random' && <Shuffle className="w-3 h-3" />}
              {m.label}
            </button>
          ))}
          {discoveryMode !== 'random' && (
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`px-3 py-1.5 rounded-full text-[11px] font-body font-semibold transition-all duration-200 flex items-center gap-1 ${
              showFilters || activeFilterCount > 0
                ? 'bg-zone-accent/15 text-zone-accent border border-zone-accent/40'
                : 'bg-zone-card text-zone-muted border border-zone-border hover:text-zone-text'
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" />
            Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
          )}
          {discoveryMode === 'online' && (
            <span className="text-zone-muted text-[10px] font-body ml-1">qualquer lugar, sem depender da sua área</span>
          )}
        </div>
      )}

      {tab === 'people' && showFilters && discoveryMode !== 'random' && (
        <div className="px-4 py-3 border-b border-zone-border bg-zone-surface/70 flex-shrink-0 space-y-3">
          <div>
            <p className="text-zone-muted text-[10px] font-body font-semibold uppercase tracking-wide mb-1.5">Gênero</p>
            <div className="flex gap-1.5">
              {[
                { id: 'all', label: 'Todos' },
                { id: 'male', label: 'Homens' },
                { id: 'female', label: 'Mulheres' },
              ].map((g) => (
                <button
                  key={g.id}
                  onClick={() => setGenderFilter(g.id)}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-body font-medium transition-colors ${
                    genderFilter === g.id
                      ? 'bg-zone-accent text-white'
                      : 'bg-zone-card text-zone-muted border border-zone-border hover:text-zone-text'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-zone-muted text-[10px] font-body font-semibold uppercase tracking-wide mb-1.5">Idade</p>
            <div className="flex items-center gap-2">
              <input
                type="number"
                inputMode="numeric"
                min="18"
                max="99"
                value={minAge}
                onChange={(e) => setMinAge(e.target.value)}
                placeholder="mín"
                className="w-16 bg-zone-card border border-zone-border rounded-lg px-2 py-1.5 text-xs font-body text-zone-text placeholder:text-zone-muted outline-none focus:border-zone-accent"
              />
              <span className="text-zone-muted text-xs">até</span>
              <input
                type="number"
                inputMode="numeric"
                min="18"
                max="99"
                value={maxAge}
                onChange={(e) => setMaxAge(e.target.value)}
                placeholder="máx"
                className="w-16 bg-zone-card border border-zone-border rounded-lg px-2 py-1.5 text-xs font-body text-zone-text placeholder:text-zone-muted outline-none focus:border-zone-accent"
              />
              {activeFilterCount > 0 && (
                <button
                  onClick={() => { setGenderFilter('all'); setMinAge(''); setMaxAge('') }}
                  className="text-zone-muted text-[11px] font-body ml-auto flex items-center gap-1 hover:text-zone-text"
                >
                  <XIcon className="w-3 h-3" />
                  limpar
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'people' && discoveryMode !== 'random' && (myZone || discoveryMode === 'online') && (
        <div className="px-4 py-3 border-b border-zone-border bg-zone-surface/70 flex-shrink-0">
          <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-zone-border bg-zone-card">
            <Search className="w-4 h-4 text-zone-muted flex-shrink-0" />
            <input
              type="text"
              value={peopleQuery}
              onChange={(e) => setPeopleQuery(e.target.value)}
              placeholder="Buscar usuário na sua área"
              className="flex-1 bg-transparent outline-none text-sm font-body text-zone-text placeholder:text-zone-muted"
            />
          </label>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4">
        {tab === 'people' && discoveryMode === 'random' ? (
          <RandomMatchCard profile={profile} onOpenChat={onOpenChat} />
        ) : !myZone && discoveryMode === 'area' ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
            <div className="w-16 h-16 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
              <MapPin className="w-8 h-8 text-zone-muted" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-medium">Nenhuma zona selecionada</p>
              <p className="text-zone-muted text-xs font-body mt-1">Vá para o Mapa, toque na mira e arraste para selecionar sua área</p>
            </div>
          </div>
        ) : tab === 'people' ? (
          (discoveryMode === 'online' ? loadingOnline : loading) ? (
            <div className="flex flex-col items-center justify-center h-full gap-3">
              <div className="w-8 h-8 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
              <p className="text-zone-muted text-sm font-body">{discoveryMode === 'online' ? 'Buscando quem está online...' : 'Calculando sobreposições...'}</p>
            </div>
          ) : filteredPeople.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
              <div className="w-16 h-16 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
                <Zap className="w-8 h-8 text-zone-muted" />
              </div>
              <div>
                <p className="text-zone-text text-sm font-body font-medium">
                  {peopleQuery.trim() ? 'Nenhum usuário encontrado' : discoveryMode === 'online' ? 'Ninguém mais online agora' : 'Ninguém na sua área ainda'}
                </p>
                <p className="text-zone-muted text-xs font-body mt-1">
                  {peopleQuery.trim() ? 'Tente buscar por outro nome de usuário.' : discoveryMode === 'online' ? 'Volta daqui a pouco, o app tem gente entrando o dia todo.' : 'Tente uma área maior ou aguarde outros usuários'}
                </p>
                {!peopleQuery.trim() && discoveryMode === 'area' && todayAreaCount > 0 && (
                  <p className="text-zone-teal text-[11px] font-body mt-2">
                    {todayAreaCount} pessoa{todayAreaCount !== 1 ? 's' : ''} passou{todayAreaCount !== 1 ? 'ram' : ''} por essa área hoje.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredPeople.map((person, i) => (
                <motion.div key={person.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                  <PersonCard person={person} presenceMap={presenceMap} onChat={onOpenChat} onInvite={openInvite} onOpenProfile={setProfileViewTarget} />
                </motion.div>
              ))}
            </div>
          )
        ) : loadingGroups ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <div className="w-8 h-8 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-zone-muted text-sm font-body">Buscando grupos...</p>
          </div>
        ) : groups.length === 0 && pendingInvites.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
            <div className="w-16 h-16 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
              <Users className="w-8 h-8 text-zone-muted" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-medium">Nenhum grupo nessa área</p>
              <p className="text-zone-muted text-xs font-body mt-1">Crie um grupo no mapa tocando no ícone azul de pessoas</p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {pendingInvites.length > 0 && (
              <div className="space-y-2">
                <p className="text-zone-muted text-[11px] font-body font-semibold uppercase tracking-wide px-1">Convites pendentes</p>
                {pendingInvites.map(invite => (
                  <div key={invite.id} className="p-3 rounded-xl bg-zone-accent/10 border border-zone-accent/20">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-zone-text text-sm font-body font-medium truncate">{invite.region_groups.name}</p>
                        <p className="text-zone-muted text-[11px] font-body">
                          {TOPIC_LABELS[invite.region_groups.topic] || 'Geral'} - {invite.region_groups.member_count}/{invite.region_groups.max_members}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <button onClick={() => answerInvite(invite, 'declined')} className="px-2.5 py-1.5 rounded-lg text-xs font-body text-zone-muted border border-zone-border">Recusar</button>
                        <button onClick={() => answerInvite(invite, 'accepted')} className="px-2.5 py-1.5 rounded-lg text-xs font-body text-white bg-zone-accent">Entrar</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {groups.map((group, i) => (
              <motion.div key={group.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
                <GroupCard group={group} onOpenGroup={onOpenGroup} />
              </motion.div>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence>
        {inviteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-black/70 flex items-end sm:items-center justify-center p-4"
          >
            <motion.div
              initial={{ y: 18, scale: 0.98 }}
              animate={{ y: 0, scale: 1 }}
              exit={{ y: 18, scale: 0.98 }}
              className="w-full max-w-sm bg-zone-card border border-zone-border rounded-2xl p-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 mb-3">
                <div>
                  <p className="text-zone-text text-sm font-body font-semibold">Convidar para grupo</p>
                  <p className="text-zone-muted text-xs font-body mt-0.5">{inviteTarget.username}</p>
                </div>
                <button onClick={() => setInviteTarget(null)} className="text-zone-muted hover:text-zone-text px-1">x</button>
              </div>
              {loadingInvites ? (
                <div className="py-8 flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                </div>
              ) : myGroups.length === 0 ? (
                <div className="py-6 text-center">
                  <p className="text-zone-text text-sm font-body font-medium">Você ainda não tem grupo ativo</p>
                  <p className="text-zone-muted text-xs font-body mt-1">Crie um grupo pelo mapa para enviar convites.</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {myGroups.map(group => (
                    <button
                      key={group.id}
                      onClick={() => sendInvite(group)}
                      className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-zone-surface border border-zone-border text-left hover:border-[#378ADD]/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-zone-text text-sm font-body font-medium truncate">{group.name}</p>
                        <p className="text-zone-muted text-[11px] font-body">{TOPIC_LABELS[group.topic] || 'Geral'} - {group.member_count}/{group.max_members}</p>
                      </div>
                      <Send className="w-4 h-4 text-[#74c0fc] flex-shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {profileViewTarget && (
        <PublicProfileModal
          userId={profileViewTarget.id}
          viewerId={profile.id}
          fallback={profileViewTarget}
          presenceMap={presenceMap}
          onClose={() => setProfileViewTarget(null)}
          onOpenChat={(person) => { setProfileViewTarget(null); onOpenChat(person, 'people_discovery') }}
        />
      )}
    </div>
  )
}
