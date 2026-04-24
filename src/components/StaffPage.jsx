import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Ban, Check, Eye, Flame, ImagePlus, Map, MessageCircle, RefreshCcw, ShieldAlert, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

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

function SwipeHint({ side, active, label }) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 12,
        [side]: 12,
        zIndex: 2,
        padding: '6px 10px',
        borderRadius: 999,
        fontSize: 11,
        fontWeight: 700,
        letterSpacing: '0.02em',
        color: active ? '#08120f' : 'rgba(255,255,255,0.78)',
        background: active ? '#00d4aa' : 'rgba(8, 10, 18, 0.78)',
        border: active ? '1px solid rgba(0,212,170,0.35)' : '1px solid rgba(255,255,255,0.1)',
        transition: 'all 120ms ease',
        pointerEvents: 'none',
      }}
    >
      {label}
    </div>
  )
}

function areaCenter(bounds) {
  if (!bounds) return null
  return {
    lat: (Number(bounds.north) + Number(bounds.south)) / 2,
    lng: (Number(bounds.east) + Number(bounds.west)) / 2,
  }
}

function photoStatusMeta(status) {
  switch (status) {
    case 'approved':
      return { label: 'aprovada', tone: '#00d4aa', bg: 'rgba(0,212,170,0.12)' }
    case 'review':
      return { label: 'em revisão', tone: '#ffd166', bg: 'rgba(255,209,102,0.12)' }
    case 'rejected':
      return { label: 'rejeitada', tone: '#ff6b6b', bg: 'rgba(255,107,107,0.12)' }
    default:
      return { label: 'pendente', tone: '#74c0fc', bg: 'rgba(116,192,252,0.12)' }
  }
}

async function getSignedMediaUrl(storagePath) {
  if (!storagePath) return null
  const { data, error } = await supabase.storage.from('media').createSignedUrl(storagePath, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

function MiniHeatmap({ zones }) {
  const points = zones
    .map((zone) => areaCenter(zone.bounds))
    .filter(Boolean)
    .map((point) => ({
      x: ((point.lng + 180) / 360) * 100,
      y: ((90 - point.lat) / 180) * 100,
    }))

  return (
    <div className="staff-map" aria-label="Minimapa de atividade por zonas">
      <div className="staff-map__grid" />
      {points.map((point, index) => (
        <span
          key={`${point.x}-${point.y}-${index}`}
          className="staff-map__heat"
          style={{
            left: `${Math.max(3, Math.min(97, point.x))}%`,
            top: `${Math.max(4, Math.min(96, point.y))}%`,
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
        <p>A página `/staff` só abre para perfis com `role` igual a `staff`, `admin` ou `owner`.</p>
        <p className="staff-denied__hint">
          Perfil atual: {profile?.username || 'sem perfil'} · role: {profile?.role || 'user'}
        </p>
      </section>
    </main>
  )
}

function PaginationControls({ page, totalPages, onPageChange }) {
  if (totalPages <= 1) return null

  return (
    <div className="staff-row" style={{ justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
      <span className="text-zone-muted text-xs">Página {page} de {totalPages}</span>
      <div className="staff-row">
        <button onClick={() => onPageChange(Math.max(1, page - 1))} disabled={page <= 1}>
          Anterior
        </button>
        <button onClick={() => onPageChange(Math.min(totalPages, page + 1))} disabled={page >= totalPages}>
          Próxima
        </button>
      </div>
    </div>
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
  const [photoQueue, setPhotoQueue] = useState([])
  const [selectedUserId, setSelectedUserId] = useState('')
  const [banReason, setBanReason] = useState('Violação dos Termos de Uso')
  const [banHours, setBanHours] = useState('')
  const [reportsPage, setReportsPage] = useState(1)
  const [pendingPhotosPage, setPendingPhotosPage] = useState(1)
  const [deepReviewPage, setDeepReviewPage] = useState(1)
  const [profilesPage, setProfilesPage] = useState(1)

  const REPORTS_PER_PAGE = 8
  const PHOTOS_PER_PAGE = 6
  const USERS_PER_PAGE = 8

  const stats = useMemo(() => {
    const openReports = reports.filter((report) => report.status === 'open').length
    const bannedUsers = profiles.filter((item) => item.is_banned).length
    const photosPending = photoQueue.filter((photo) => photo.status === 'pending' || photo.status === 'review').length
    return { openReports, bannedUsers, photosPending }
  }, [reports, profiles, photoQueue])

  const pendingPhotos = useMemo(
    () => photoQueue.filter((photo) => photo.status === 'pending'),
    [photoQueue],
  )

  const deepReviewPhotos = useMemo(
    () => photoQueue.filter((photo) => photo.status === 'review' || photo.status === 'rejected'),
    [photoQueue],
  )

  const reportsTotalPages = Math.max(1, Math.ceil(reports.length / REPORTS_PER_PAGE))
  const pendingPhotosTotalPages = Math.max(1, Math.ceil(pendingPhotos.length / PHOTOS_PER_PAGE))
  const deepReviewTotalPages = Math.max(1, Math.ceil(deepReviewPhotos.length / PHOTOS_PER_PAGE))
  const profilesTotalPages = Math.max(1, Math.ceil(profiles.filter(Boolean).length / USERS_PER_PAGE))

  const visibleReports = useMemo(
    () => reports.slice((reportsPage - 1) * REPORTS_PER_PAGE, reportsPage * REPORTS_PER_PAGE),
    [reports, reportsPage],
  )

  const visiblePendingPhotos = useMemo(
    () => pendingPhotos.slice((pendingPhotosPage - 1) * PHOTOS_PER_PAGE, pendingPhotosPage * PHOTOS_PER_PAGE),
    [pendingPhotos, pendingPhotosPage],
  )

  const visibleDeepReviewPhotos = useMemo(
    () => deepReviewPhotos.slice((deepReviewPage - 1) * PHOTOS_PER_PAGE, deepReviewPage * PHOTOS_PER_PAGE),
    [deepReviewPhotos, deepReviewPage],
  )

  const visibleProfiles = useMemo(
    () => profiles.filter(Boolean).slice((profilesPage - 1) * USERS_PER_PAGE, profilesPage * USERS_PER_PAGE),
    [profiles, profilesPage],
  )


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

  useEffect(() => {
    setReportsPage((page) => Math.min(page, reportsTotalPages))
  }, [reportsTotalPages])

  useEffect(() => {
    setPendingPhotosPage((page) => Math.min(page, pendingPhotosTotalPages))
  }, [pendingPhotosTotalPages])

  useEffect(() => {
    setDeepReviewPage((page) => Math.min(page, deepReviewTotalPages))
  }, [deepReviewTotalPages])

  useEffect(() => {
    setProfilesPage((page) => Math.min(page, profilesTotalPages))
  }, [profilesTotalPages])

  async function loadData() {
    setLoading(true)
    setLoadError('')
    try {
      const [reportsResult, profilesResult, zonesResult, photosResult] = await Promise.all([
        supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase
          .from('profiles')
          .select('id, username, gender, age, bio, is_guest, avatar_color, avatar_url, premium_until, role, is_banned, ban_reason, banned_until, cooldown_until, cooldown_reason, cooldown_scope, created_at')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('zones')
          .select('user_id, bounds, is_active, expires_at, updated_at, created_at')
          .eq('is_active', true)
          .limit(500),
        supabase
          .from('profile_photos')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80),
      ])

      if (reportsResult.error) throw reportsResult.error

      let nextProfiles = profilesResult.data || []
      if (profilesResult.error) {
        const fallback = await supabase
          .from('profiles')
          .select('id, username, gender, age, bio, is_guest, avatar_color, avatar_url, premium_until, created_at')
          .order('created_at', { ascending: false })
          .limit(120)
        if (fallback.error) throw fallback.error
        nextProfiles = fallback.data || []
      }

      const nextReports = reportsResult.data || []
      const relatedIds = [
        ...new Set([
          ...nextReports.flatMap((report) => [report.reporter_id, report.reported_user_id]).filter(Boolean),
          ...(photosResult.data || []).map((photo) => photo.user_id).filter(Boolean),
        ]),
      ]

      let relatedProfiles = []
      if (relatedIds.length) {
        const related = await supabase
          .from('profiles')
          .select('id, username, gender, age, bio, is_guest, avatar_color, avatar_url, role, is_banned')
          .in('id', relatedIds)
        relatedProfiles = related.data || []
      }

      const allProfiles = [...nextProfiles, ...relatedProfiles]
      const nextProfileMap = Object.fromEntries(allProfiles.map((item) => [item.id, item]))
      setProfileMap(nextProfileMap)
      setProfiles(nextProfiles)
      setReports(nextReports)
      setZones((zonesResult.data || []).filter((zone) => !zone.expires_at || new Date(zone.expires_at).getTime() > Date.now()))

      const messageIds = [...new Set(nextReports.map((report) => report.message_id).filter(Boolean))]
      if (messageIds.length) {
        const [directMessages, groupMessages] = await Promise.all([
          supabase.from('messages').select('id, sender_id, type, content, created_at').in('id', messageIds),
          supabase.from('group_messages').select('id, sender_id, type, content, created_at, group_id').in('id', messageIds),
        ])
        const messages = [...(directMessages.data || []), ...(groupMessages.data || [])]
        setMessageMap(Object.fromEntries(messages.map((message) => [message.id, message])))
      } else {
        setMessageMap({})
      }

      if (photosResult.error && !String(photosResult.error.message || '').includes('profile_photos')) {
        throw photosResult.error
      }
      const nextPhotoRows = await Promise.all((photosResult.data || []).map(async (photo) => ({
        ...photo,
        previewUrl: await getSignedMediaUrl(photo.storage_path),
        user: nextProfileMap[photo.user_id] || null,
      })))
      setPhotoQueue(nextPhotoRows)
    } catch (err) {
      console.error('staff load:', err)
      setLoadError(err?.message || 'Erro desconhecido ao carregar o painel.')
      toast.error('Não foi possível carregar o staff. Confira o SQL, as policies e a Edge Function.')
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
      setReports((prev) => prev.map((item) => (item.id === report.id ? { ...item, status } : item)))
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

      setProfiles((prev) => prev.map((item) => (
        item.id === userId
          ? { ...item, is_banned: true, ban_reason: reason, banned_until: bannedUntil }
          : item
      )))
      setProfileMap((prev) => ({
        ...prev,
        [userId]: { ...(prev[userId] || {}), is_banned: true, ban_reason: reason, banned_until: bannedUntil },
      }))
      setZones((prev) => prev.filter((zone) => zone.user_id !== userId))
      toast.success('Usuário banido')
      if (data?.authBanWarning) toast.info('Perfil banido. O Auth retornou aviso, mas o app já bloqueia o perfil.')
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

      setProfiles((prev) => prev.map((item) => (
        item.id === userId
          ? { ...item, is_banned: false, ban_reason: null, banned_until: null }
          : item
      )))
      setProfileMap((prev) => ({
        ...prev,
        [userId]: { ...(prev[userId] || {}), is_banned: false, ban_reason: null, banned_until: null },
      }))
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

      setProfiles((prev) => prev.map((item) => (
        item.id === userId
          ? { ...item, cooldown_scope: scope, cooldown_reason: reason, cooldown_until: until }
          : item
      )))
      setProfileMap((prev) => ({
        ...prev,
        [userId]: { ...(prev[userId] || {}), cooldown_scope: scope, cooldown_reason: reason, cooldown_until: until },
      }))
      toast.success('Cooldown aplicado')
    } catch (err) {
      console.error('applyCooldown:', err)
      toast.error('Não foi possível aplicar cooldown. Rode o SQL de modos e cooldown.')
    }
  }

  async function clearCooldown(userId) {
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ cooldown_scope: null, cooldown_reason: null, cooldown_until: null })
        .eq('id', userId)
      if (error) throw error

      setProfiles((prev) => prev.map((item) => (
        item.id === userId
          ? { ...item, cooldown_scope: null, cooldown_reason: null, cooldown_until: null }
          : item
      )))
      setProfileMap((prev) => ({
        ...prev,
        [userId]: { ...(prev[userId] || {}), cooldown_scope: null, cooldown_reason: null, cooldown_until: null },
      }))
      toast.success('Cooldown removido')
    } catch (err) {
      console.error('clearCooldown:', err)
      toast.error('Não foi possível remover cooldown')
    }
  }

  async function reviewProfilePhoto(photoId, nextStatus, reason = '') {
    try {
      const updates = {
        status: nextStatus,
        review_required: nextStatus === 'review',
        review_reason: reason || null,
        reviewed_by: profile.id,
        reviewed_at: new Date().toISOString(),
      }
      const { error } = await supabase.from('profile_photos').update(updates).eq('id', photoId)
      if (error) throw error

      setPhotoQueue((prev) => prev.map((photo) => (
        photo.id === photoId
          ? { ...photo, ...updates }
          : photo
      )))
      toast.success(`Foto ${nextStatus === 'approved' ? 'aprovada' : nextStatus === 'rejected' ? 'rejeitada' : 'marcada para revisão'}`)
    } catch (err) {
      console.error('reviewProfilePhoto:', err)
      toast.error('Não foi possível atualizar a foto')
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
          <ImagePlus size={18} />
          <span>{stats.photosPending}</span>
          <p>fotos para revisar</p>
        </article>
        <article>
          <Users size={18} />
          <span>{onlineCount}</span>
          <p>online agora</p>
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
            ) : visibleReports.map((report) => {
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
            <PaginationControls page={reportsPage} totalPages={reportsTotalPages} onPageChange={setReportsPage} />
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
            <input value={selectedUserId} onChange={(event) => setSelectedUserId(event.target.value)} placeholder="uuid do perfil" />
          </label>
          <label className="staff-field">
            Motivo
            <textarea value={banReason} onChange={(event) => setBanReason(event.target.value)} rows={3} />
          </label>
          <label className="staff-field">
            Duração em horas
            <input
              value={banHours}
              onChange={(event) => setBanHours(event.target.value)}
              inputMode="numeric"
              placeholder="vazio = permanente"
            />
          </label>
          <button className="staff-button staff-button--danger" onClick={() => banUser()}>
            <Ban size={15} />
            Banir conta
          </button>
          <p className="staff-hint">
            O banimento roda por Edge Function com service role: bloqueia o perfil, registra auditoria, derruba zonas ativas e tenta aplicar banimento no Auth.
          </p>
        </aside>

        <div className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Fotos do perfil</p>
              <h2>Revisão manual estilo fila</h2>
            </div>
          </div>

          <div className="space-y-6">
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-zone-text text-sm font-semibold">Fila principal</p>
                  <p className="text-zone-muted text-xs">Arraste para a direita para aprovar. Arraste para a esquerda para mandar para análise profunda.</p>
                </div>
                <span className="staff-status" style={{ color: '#74c0fc', background: 'rgba(116,192,252,0.12)' }}>
                  {pendingPhotos.length} pendentes
                </span>
              </div>
              {pendingPhotos.length === 0 ? (
                <div className="staff-empty">Nenhuma foto pendente na fila principal.</div>
              ) : (
                <>
                <div className="grid gap-4 lg:grid-cols-2">
                  {visiblePendingPhotos.map((photo) => {
                    const user = photo.user || profileMap[photo.user_id]
                    const status = photoStatusMeta(photo.status)
                    return (
                      <article key={photo.id} className="staff-report">
                        <div className="flex flex-col gap-4">
                          <motion.div
                            drag="x"
                            dragConstraints={{ left: 0, right: 0 }}
                            dragElastic={0.18}
                            onDragEnd={(_, info) => {
                              if (info.offset.x > 120) {
                                reviewProfilePhoto(photo.id, 'approved', 'Aprovada por gesto no staff')
                                return
                              }
                              if (info.offset.x < -120) {
                                reviewProfilePhoto(photo.id, 'review', 'Separada para análise profunda no staff')
                              }
                            }}
                            className="relative mx-auto w-full max-w-[280px] cursor-grab active:cursor-grabbing rounded-xl overflow-hidden border border-zone-border bg-zone-surface"
                          >
                            <SwipeHint side="left" active={false} label="análise profunda" />
                            <SwipeHint side="right" active={false} label="aprovar" />
                            {photo.previewUrl ? (
                              <img src={photo.previewUrl} alt={`foto ${photo.position}`} className="w-full aspect-[4/5] object-cover" />
                            ) : (
                              <div className="w-full aspect-[4/5] grid place-items-center text-zone-muted text-xs font-body">
                                sem preview
                              </div>
                            )}
                          </motion.div>

                          <div className="flex-1 min-w-0">
                            <div className="staff-report__top">
                              <span className="staff-status" style={{ color: status.tone, background: status.bg }}>
                                {status.label}
                              </span>
                              <span>slot {photo.position}</span>
                              <span>{fmtDate(photo.created_at)}</span>
                            </div>
                            <h3>{user?.username || photo.user_id}</h3>
                            <p>
                              {user?.gender || 'sem gênero'}
                              {user?.age ? ` · ${user.age} anos` : ''}
                              {user?.bio ? ` · ${user.bio}` : ''}
                            </p>
                            <div className="staff-report__meta">
                              <span>manual</span>
                              <span>aprovação obrigatória</span>
                            </div>
                            {photo.moderation_summary && (
                              <div className="staff-message">
                                <span>status da fila</span>
                                <p>{photo.moderation_summary}</p>
                              </div>
                            )}
                            <div className="staff-row">
                              <button onClick={() => onOpenChat?.(user)} disabled={!user}>
                                <MessageCircle size={13} />
                                Chat
                              </button>
                              <button onClick={() => reviewProfilePhoto(photo.id, 'approved', 'Aprovada no staff')}>
                                <Check size={13} />
                                Aprovar
                              </button>
                              <button onClick={() => reviewProfilePhoto(photo.id, 'review', 'Separada para análise profunda no staff')}>
                                <Eye size={13} />
                                Análise profunda
                              </button>
                              <button onClick={() => applyCooldown(photo.user_id, 'all', 24, 'Foto de perfil sinalizada na moderação manual')}>
                                CD 24h
                              </button>
                              <button className="danger" onClick={() => banUser(photo.user_id, 'Foto de perfil imprópria')}>
                                Banir
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
                <PaginationControls page={pendingPhotosPage} totalPages={pendingPhotosTotalPages} onPageChange={setPendingPhotosPage} />
                </>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-zone-text text-sm font-semibold">Análise profunda</p>
                  <p className="text-zone-muted text-xs">Essas fotos já ficam recusadas para o público e aguardam sua decisão final.</p>
                </div>
                <span className="staff-status" style={{ color: '#ffd166', background: 'rgba(255,209,102,0.12)' }}>
                  {deepReviewPhotos.length} em análise
                </span>
              </div>
              {deepReviewPhotos.length === 0 ? (
                <div className="staff-empty">Nenhuma foto separada para análise profunda.</div>
              ) : (
                <>
                <div className="staff-list">
                  {visibleDeepReviewPhotos.map((photo) => {
                    const user = photo.user || profileMap[photo.user_id]
                    const status = photoStatusMeta(photo.status)
                    return (
                      <article key={photo.id} className="staff-report">
                        <div className="flex flex-col gap-4 md:flex-row">
                          <div className="w-full max-w-[220px] rounded-xl overflow-hidden border border-zone-border bg-zone-surface">
                            {photo.previewUrl ? (
                              <img src={photo.previewUrl} alt={`foto ${photo.position}`} className="w-full aspect-[4/5] object-cover" />
                            ) : (
                              <div className="w-full aspect-[4/5] grid place-items-center text-zone-muted text-xs font-body">
                                sem preview
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="staff-report__top">
                              <span className="staff-status" style={{ color: status.tone, background: status.bg }}>
                                {status.label}
                              </span>
                              <span>slot {photo.position}</span>
                              <span>{fmtDate(photo.created_at)}</span>
                            </div>
                            <h3>{user?.username || photo.user_id}</h3>
                            <p>
                              {user?.gender || 'sem gênero'}
                              {user?.age ? ` · ${user.age} anos` : ''}
                              {user?.bio ? ` · ${user.bio}` : ''}
                            </p>
                            {photo.review_reason && (
                              <div className="staff-message">
                                <span>motivo interno</span>
                                <p>{photo.review_reason}</p>
                              </div>
                            )}
                            <div className="staff-row">
                              <button onClick={() => onOpenChat?.(user)} disabled={!user}>
                                <MessageCircle size={13} />
                                Chat
                              </button>
                              <button onClick={() => reviewProfilePhoto(photo.id, 'approved', 'Aprovada após análise profunda')}>
                                <Check size={13} />
                                Aprovar
                              </button>
                              <button onClick={() => reviewProfilePhoto(photo.id, 'rejected', 'Recusada após análise profunda')}>
                                <X size={13} />
                                Recusar
                              </button>
                              <button onClick={() => applyCooldown(photo.user_id, 'all', 24, 'Foto de perfil separada para análise profunda')}>
                                CD 24h
                              </button>
                              <button className="danger" onClick={() => banUser(photo.user_id, 'Foto de perfil grave na análise profunda')}>
                                Banir
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
                <PaginationControls page={deepReviewPage} totalPages={deepReviewTotalPages} onPageChange={setDeepReviewPage} />
                </>
              )}
            </section>
          </div>
        </div>

        <div className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Perfis</p>
              <h2>Usuários recentes</h2>
            </div>
          </div>
          <div className="staff-users">
            {visibleProfiles.map((user) => (
              <article key={user.id} className="staff-user">
                <div className="staff-avatar" style={{ background: user.avatar_color || '#6c63ff' }}>
                  {initials(user.username)}
                </div>
                <div>
                  <h3>{user.username || 'sem nome'}</h3>
                  <p>{user.is_guest ? 'convidado' : 'conta'} · {user.gender || 'sem gênero'} · {fmtDate(user.created_at)}</p>
                  <span>{user.id}</span>
                  {user.bio && <p>{user.bio}</p>}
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
          <PaginationControls page={profilesPage} totalPages={profilesTotalPages} onPageChange={setProfilesPage} />
        </div>
      </section>
    </main>
  )
}

