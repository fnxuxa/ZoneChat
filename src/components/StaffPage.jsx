import { useEffect, useMemo, useState } from 'react'
import { Ban, Flame, Map, MessageCircle, RefreshCcw, ShieldAlert, Users } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { toast } from 'sonner'

const STAFF_ROLES = ['staff', 'admin', 'owner']

const REPORT_REASONS = {
  minor: 'Menor de idade',
  nudity_outside_18: 'Nudez fora dos chats +18',
  harassment: 'Assédio ou ameaça',
  spam: 'Spam ou golpe',
  illegal: 'Conteúdo ilegal',
  chat: 'Conversa problemática',
  other: 'Outro',
}

function isStaff(profile) {
  return STAFF_ROLES.includes(profile?.role)
}

function fmtDate(value) {
  if (!value) return 'sem data'
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

function initials(name) {
  return String(name || '?').slice(0, 2).toUpperCase()
}

function areaCenter(bounds) {
  if (!bounds) return null
  return {
    lat: (Number(bounds.north) + Number(bounds.south)) / 2,
    lng: (Number(bounds.east) + Number(bounds.west)) / 2,
  }
}

function MiniHeatmap({ zones }) {
  const points = zones
    .map(z => areaCenter(z.bounds))
    .filter(Boolean)
    .map(p => ({
      x: ((p.lng + 180) / 360) * 100,
      y: ((90 - p.lat) / 180) * 100,
    }))

  return (
    <div className="staff-map" aria-label="Minimapa de atividade por zonas">
      <div className="staff-map__grid" />
      {points.map((p, index) => (
        <span
          key={`${p.x}-${p.y}-${index}`}
          className="staff-map__heat"
          style={{
            left: `${Math.max(3, Math.min(97, p.x))}%`,
            top: `${Math.max(4, Math.min(96, p.y))}%`,
          }}
        />
      ))}
      <div className="staff-map__label">zonas ativas</div>
    </div>
  )
}

function AccessDenied({ profile }) {
  return (
    <main className="staff-page staff-page--center">
      <section className="staff-denied">
        <ShieldAlert size={30} />
        <h1>Acesso restrito</h1>
        <p>
          A página `/staff` só abre para perfis com `role` igual a `staff`, `admin` ou `owner`.
        </p>
        <p className="staff-denied__hint">
          Perfil atual: {profile?.username || 'sem perfil'} · role: {profile?.role || 'user'}
        </p>
      </section>
    </main>
  )
}

export default function StaffPage({ profile, onlineCount = 0, onOpenChat }) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reports, setReports] = useState([])
  const [profiles, setProfiles] = useState([])
  const [zones, setZones] = useState([])
  const [profileMap, setProfileMap] = useState({})
  const [messageMap, setMessageMap] = useState({})
  const [selectedUserId, setSelectedUserId] = useState('')
  const [banReason, setBanReason] = useState('Violação dos Termos de Uso')
  const [banHours, setBanHours] = useState('')

  const stats = useMemo(() => {
    const openReports = reports.filter(r => r.status === 'open').length
    const bannedUsers = profiles.filter(p => p.is_banned).length
    return { openReports, bannedUsers }
  }, [reports, profiles])

  useEffect(() => {
    document.title = 'Staff | ZoneChat'
    let robots = document.head.querySelector('meta[name="robots"]')
    if (!robots) {
      robots = document.createElement('meta')
      robots.setAttribute('name', 'robots')
      document.head.appendChild(robots)
    }
    robots.setAttribute('content', 'noindex, nofollow')
  }, [])

  useEffect(() => {
    if (!isStaff(profile)) return
    loadData()
  }, [profile?.id])

  async function loadData() {
    setLoading(true)
    setLoadError('')
    try {
      const [reportsResult, profilesResult, zonesResult] = await Promise.all([
        supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase
          .from('profiles')
          .select('id, username, gender, is_guest, avatar_color, avatar_url, premium_until, role, is_banned, ban_reason, banned_until, cooldown_until, cooldown_reason, cooldown_scope, created_at')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('zones')
          .select('user_id, bounds, is_active, expires_at, updated_at, created_at')
          .eq('is_active', true)
          .limit(500),
      ])

      if (reportsResult.error) throw reportsResult.error

      let nextProfiles = profilesResult.data || []
      if (profilesResult.error) {
        const fallback = await supabase
          .from('profiles')
          .select('id, username, gender, is_guest, avatar_color, avatar_url, premium_until, created_at')
          .order('created_at', { ascending: false })
          .limit(120)
        if (fallback.error) throw fallback.error
        nextProfiles = fallback.data || []
      }

      const nextReports = reportsResult.data || []
      const relatedIds = [...new Set(nextReports.flatMap(r => [r.reporter_id, r.reported_user_id]).filter(Boolean))]
      let relatedProfiles = []
      if (relatedIds.length) {
        const related = await supabase
          .from('profiles')
          .select('id, username, gender, is_guest, avatar_color, avatar_url, role, is_banned')
          .in('id', relatedIds)
        relatedProfiles = related.data || []
      }

      const allProfiles = [...nextProfiles, ...relatedProfiles]
      setProfileMap(Object.fromEntries(allProfiles.map(p => [p.id, p])))
      setProfiles(nextProfiles)
      setReports(nextReports)
      setZones((zonesResult.data || []).filter(z => !z.expires_at || new Date(z.expires_at).getTime() > Date.now()))

      const messageIds = [...new Set(nextReports.map(r => r.message_id).filter(Boolean))]
      if (messageIds.length) {
        const [directMessages, groupMessages] = await Promise.all([
          supabase.from('messages').select('id, sender_id, type, content, created_at').in('id', messageIds),
          supabase.from('group_messages').select('id, sender_id, type, content, created_at, group_id').in('id', messageIds),
        ])
        const messages = [...(directMessages.data || []), ...(groupMessages.data || [])]
        setMessageMap(Object.fromEntries(messages.map(m => [m.id, m])))
      } else {
        setMessageMap({})
      }
    } catch (err) {
      console.error('staff load:', err)
      setLoadError(err?.message || 'Erro desconhecido ao carregar o painel.')
      toast.error('Não foi possível carregar o staff. Confira o SQL e as políticas RLS.')
    } finally {
      setLoading(false)
    }
  }

  async function updateReportStatus(report, status) {
    try {
      const updates = {
        status,
        resolved_by: profile.id,
        resolved_at: new Date().toISOString(),
      }
      let { error } = await supabase.from('reports').update(updates).eq('id', report.id)
      if (error && String(error.message || '').includes('resolved_')) {
        ;({ error } = await supabase.from('reports').update({ status }).eq('id', report.id))
      }
      if (error) throw error
      setReports(prev => prev.map(r => r.id === report.id ? { ...r, status } : r))
      toast.success('Denúncia atualizada')
    } catch (err) {
      console.error('updateReportStatus:', err)
      toast.error('Não foi possível atualizar a denúncia')
    }
  }

  async function banUser(userId = selectedUserId, reason = banReason) {
    if (!userId) {
      toast.error('Selecione um usuário para banir')
      return
    }

    try {
      const hours = Number(banHours)
      const bannedUntil = Number.isFinite(hours) && hours > 0
        ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
        : null
      const { data, error } = await supabase.functions.invoke('admin-ban-user', {
        body: {
          targetUserId: userId,
          reason,
          bannedUntil,
        },
      })
      if (error) throw error
      setProfiles(prev => prev.map(p => p.id === userId ? { ...p, is_banned: true, ban_reason: reason, banned_until: bannedUntil } : p))
      setProfileMap(prev => ({ ...prev, [userId]: { ...(prev[userId] || {}), is_banned: true, ban_reason: reason, banned_until: bannedUntil } }))
      setZones(prev => prev.filter(z => z.user_id !== userId))
      toast.success('Usuário banido')
      if (data?.authBanWarning) toast.info('Perfil banido. Banimento no Auth retornou aviso, mas o app já bloqueia o perfil.')
    } catch (err) {
      console.error('banUser:', err)
      toast.error(err?.context?.error || err?.message || 'Não foi possível banir pelo backend.')
    }
  }

  async function unbanUser(userId) {
    try {
      const { error } = await supabase.functions.invoke('admin-unban-user', {
        body: { targetUserId: userId },
      })
      if (error) throw error
      setProfiles(prev => prev.map(p => p.id === userId ? { ...p, is_banned: false, ban_reason: null, banned_until: null } : p))
      setProfileMap(prev => ({ ...prev, [userId]: { ...(prev[userId] || {}), is_banned: false, ban_reason: null, banned_until: null } }))
      toast.success('Usuário desbanido')
    } catch (err) {
      console.error('unbanUser:', err)
      toast.error(err?.context?.error || err?.message || 'Não foi possível remover o banimento pelo backend.')
    }
  }

  async function applyCooldown(userId, scope, hours, reason) {
    try {
      const until = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
      const { error } = await supabase
        .from('profiles')
        .update({ cooldown_scope: scope, cooldown_reason: reason, cooldown_until: until })
        .eq('id', userId)
      if (error) throw error
      setProfiles(prev => prev.map(p => p.id === userId ? { ...p, cooldown_scope: scope, cooldown_reason: reason, cooldown_until: until } : p))
      toast.success('Cooldown aplicado')
    } catch (err) {
      console.error('applyCooldown:', err)
      toast.error('Não foi possível aplicar cooldown. Rode o SQL de modos/cooldown.')
    }
  }

  async function clearCooldown(userId) {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ cooldown_scope: null, cooldown_reason: null, cooldown_until: null })
        .eq('id', userId)
      if (error) throw error
      setProfiles(prev => prev.map(p => p.id === userId ? { ...p, cooldown_scope: null, cooldown_reason: null, cooldown_until: null } : p))
      toast.success('Cooldown removido')
    } catch (err) {
      console.error('clearCooldown:', err)
      toast.error('Não foi possível remover cooldown')
    }
  }

  if (!isStaff(profile)) return <AccessDenied profile={profile} />

  return (
    <main className="staff-page">
      <header className="staff-header">
        <div>
          <p>ZoneChat staff</p>
          <h1>Moderação e administração</h1>
        </div>
        <div className="staff-header__actions">
          <button onClick={loadData} className="staff-button">
            <RefreshCcw size={15} />
            Atualizar
          </button>
          <a href="/" className="staff-button staff-button--ghost">Voltar ao app</a>
        </div>
      </header>

      <section className="staff-stats">
        <article>
          <ShieldAlert size={18} />
          <span>{stats.openReports}</span>
          <p>denúncias abertas</p>
        </article>
        <article>
          <Users size={18} />
          <span>{onlineCount}</span>
          <p>online agora</p>
        </article>
        <article>
          <Map size={18} />
          <span>{zones.length}</span>
          <p>zonas ativas</p>
        </article>
        <article>
          <Ban size={18} />
          <span>{stats.bannedUsers}</span>
          <p>contas banidas</p>
        </article>
      </section>

      <section className="staff-grid">
        <div className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Denúncias</p>
              <h2>Fila de moderação</h2>
            </div>
            {loading && <span className="staff-loading">carregando</span>}
          </div>

          <div className="staff-list">
            {loadError && (
              <div className="staff-error">
                <strong>Erro ao carregar dados</strong>
                <span>{loadError}</span>
              </div>
            )}
            {reports.length === 0 ? (
              <div className="staff-empty">Nenhuma denúncia encontrada.</div>
            ) : reports.map(report => {
              const reporter = profileMap[report.reporter_id]
              const reported = profileMap[report.reported_user_id]
              const message = messageMap[report.message_id]
              return (
                <article key={report.id} className="staff-report">
                  <div className="staff-report__top">
                    <span className={`staff-status staff-status--${report.status || 'open'}`}>
                      {report.status || 'open'}
                    </span>
                    <span>{fmtDate(report.created_at)}</span>
                  </div>
                  <h3>{REPORT_REASONS[report.reason] || report.reason || 'Outro motivo'}</h3>
                  <p>
                    Denunciado: <strong>{reported?.username || report.reported_user_id || 'não informado'}</strong>
                    {' '}· por {reporter?.username || report.reporter_id || 'não informado'}
                  </p>
                  {message && (
                    <div className="staff-message">
                      <span>{message.type || 'text'} · {fmtDate(message.created_at)}</span>
                      <p>{message.content || 'Mídia ou mensagem sem texto'}</p>
                    </div>
                  )}
                  <div className="staff-report__meta">
                    {report.conversation_id && <span>conversa: {report.conversation_id.slice(0, 8)}</span>}
                    {report.group_id && <span>grupo: {report.group_id.slice(0, 8)}</span>}
                    {report.message_id && <span>mensagem: {report.message_id.slice(0, 8)}</span>}
                  </div>
                  <div className="staff-row">
                    <button onClick={() => updateReportStatus(report, 'reviewing')}>Analisar</button>
                    <button onClick={() => updateReportStatus(report, 'resolved')}>Resolver</button>
                    <button onClick={() => updateReportStatus(report, 'dismissed')}>Ignorar</button>
                    {report.reported_user_id && (
                      <button className="danger" onClick={() => banUser(report.reported_user_id, `Denúncia: ${REPORT_REASONS[report.reason] || report.reason}`)}>
                        Banir perfil
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </div>

        <aside className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Mapa</p>
              <h2>Atividade agregada</h2>
            </div>
            <Flame size={18} />
          </div>
          <MiniHeatmap zones={zones} />
          <p className="staff-hint">
            O mapa usa centros das zonas ativas. Não mostra localização exata nem pin individual.
          </p>
        </aside>

        <aside className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Banimento</p>
              <h2>Ação rápida</h2>
            </div>
          </div>
          <label className="staff-field">
            ID do usuário
            <input value={selectedUserId} onChange={e => setSelectedUserId(e.target.value)} placeholder="uuid do perfil" />
          </label>
          <label className="staff-field">
            Motivo
            <textarea value={banReason} onChange={e => setBanReason(e.target.value)} rows={3} />
          </label>
          <label className="staff-field">
            Duração em horas
            <input
              value={banHours}
              onChange={e => setBanHours(e.target.value)}
              inputMode="numeric"
              placeholder="vazio = permanente"
            />
          </label>
          <button className="staff-button staff-button--danger" onClick={() => banUser()}>
            <Ban size={15} />
            Banir conta
          </button>
          <p className="staff-hint">
            O banimento agora roda por Edge Function com service role: bloqueia o perfil, registra auditoria, derruba zonas ativas e tenta aplicar banimento no Auth. IP só fica confiável depois de salvar hash de IP no backend.
          </p>
        </aside>

        <div className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Perfis</p>
              <h2>Usuários recentes</h2>
            </div>
          </div>
          <div className="staff-users">
            {profiles.filter(Boolean).map(user => (
              <article key={user.id} className="staff-user">
                <div className="staff-avatar" style={{ background: user.avatar_color || '#6c63ff' }}>
                  {initials(user.username)}
                </div>
                <div>
                  <h3>{user.username || 'sem nome'}</h3>
                  <p>{user.is_guest ? 'convidado' : 'conta'} · {user.gender || 'sem gênero'} · {fmtDate(user.created_at)}</p>
                  <span>{user.id}</span>
                  {user.is_banned && (
                    <strong>
                      Banido: {user.ban_reason || 'sem motivo'} {user.banned_until ? `até ${fmtDate(user.banned_until)}` : 'permanente'}
                    </strong>
                  )}
                  {user.cooldown_until && new Date(user.cooldown_until).getTime() > Date.now() && (
                    <strong>Cooldown {user.cooldown_scope}: {user.cooldown_reason || 'sem motivo'} até {fmtDate(user.cooldown_until)}</strong>
                  )}
                </div>
                <div className="staff-user__actions">
                  <button onClick={() => onOpenChat?.(user)}>
                    <MessageCircle size={13} />
                    Chat
                  </button>
                  <button onClick={() => applyCooldown(user.id, 'adult', 24, 'Uso +18 fora da área +18')}>CD +18</button>
                  <button onClick={() => applyCooldown(user.id, 'chat', 24, 'Cooldown de chat')}>CD chat</button>
                  {user.cooldown_until && <button onClick={() => clearCooldown(user.id)}>Sem CD</button>}
                  {user.is_banned ? (
                    <button onClick={() => unbanUser(user.id)}>Desbanir</button>
                  ) : (
                    <button className="danger" onClick={() => banUser(user.id)}>Banir</button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
