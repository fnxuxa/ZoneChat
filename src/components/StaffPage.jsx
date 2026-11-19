import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Circle, CircleMarker, MapContainer, Rectangle, TileLayer, useMapEvents } from 'react-leaflet'
import { Activity, Ban, BadgeCheck, Check, Eye, Flame, ImagePlus, Map, MapPin, Megaphone, MessageCircle, RefreshCcw, Save, Search, ShieldAlert, Users, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getCachedSignedUrl } from '../lib/polling'
import { normalizePlaceQuery, normalizeSearchResults, queueNominatimSearch } from '../lib/placeSearch'
import 'leaflet/dist/leaflet.css'
import MapSlotPhotoReviewPanel from './MapSlotPhotoReviewPanel.jsx'
import SponsoredEventsPanel from './SponsoredEventsPanel.jsx'

const STAFF_ROLES = ['staff', 'admin', 'owner']

const REPORT_REASONS = {
  minor: 'Menor de idade',
  nudity_outside_18: 'Conteúdo +18 fora da área/chat +18',
  adult_outside_adult_zone: 'Conteúdo +18 fora da área/chat +18',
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

function fmtRelative(value) {
  if (!value) return 'agora'
  const diff = Date.now() - new Date(value).getTime()
  if (diff < 60 * 1000) return 'agora'
  if (diff < 60 * 60 * 1000) return `há ${Math.max(1, Math.floor(diff / 60000))} min`
  if (diff < 24 * 60 * 60 * 1000) return `há ${Math.max(1, Math.floor(diff / 3600000))} h`
  return `há ${Math.max(1, Math.floor(diff / 86400000))} d`
}

function initials(name) {
  return String(name || '?').slice(0, 2).toUpperCase()
}

function calcBoundsAreaKm2(bounds) {
  if (!bounds) return 0
  const latDiff = Math.max(0, Number(bounds.north) - Number(bounds.south))
  const lngDiff = Math.max(0, Number(bounds.east) - Number(bounds.west))
  const avgLat = ((Number(bounds.north) + Number(bounds.south)) / 2) * Math.PI / 180
  return latDiff * 111 * lngDiff * 111 * Math.cos(avgLat)
}

function getZoneScaleLabel(bounds) {
  const km2 = calcBoundsAreaKm2(bounds)
  if (km2 < 50) return 'bairro'
  if (km2 < 1000) return 'cidade'
  if (km2 < 50000) return 'estado'
  if (km2 < 1000000) return 'país'
  if (km2 < 10000000) return 'continente'
  return 'mundo'
}

function getZoneModeLabel(mode) {
  return mode === 'adult' ? '+18' : 'normal'
}

function fmtAnnouncementRemaining(value) {
  if (!value) return 'sem prazo'
  const ms = new Date(value).getTime() - Date.now()
  if (ms <= 0) return 'expirado'
  const totalMinutes = Math.max(1, Math.floor(ms / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours <= 0) return `expira em ${minutes}min`
  return `expira em ${hours}h ${minutes}min`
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

function getSignedMediaUrl(storagePath) {
  return getCachedSignedUrl(supabase, 'media', storagePath)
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
        <article>
          <Map size={18} />
          <span>{stats.activeZones}</span>
          <p>zonas ativas</p>
        </article>
        <article>
          <Activity size={18} />
          <span>{stats.activeGroupsCount}</span>
          <p>grupos ativos</p>
        </article>
      </section>
    </main>
  )
}

function PlaceDraftEvents({ onPick }) {
  useMapEvents({
    click(event) {
      onPick?.(event.latlng)
    },
  })

  return null
}

function PlaceDraftMap({ draft, onPick }) {
  if (!draft?.lat || !draft?.lng) return null

  const rectBounds = draft.bounds
    ? [
        [Number(draft.bounds.south), Number(draft.bounds.west)],
        [Number(draft.bounds.north), Number(draft.bounds.east)],
      ]
    : null

  return (
    <div className="staff-place-map">
      <MapContainer
        key={`${draft.lat}:${draft.lng}:${draft.label || draft.name || 'draft'}`}
        center={[Number(draft.lat), Number(draft.lng)]}
        zoom={rectBounds ? 14 : 13}
        scrollWheelZoom={false}
        style={{ width: '100%', height: '100%' }}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution="&copy; CARTO"
          subdomains="abcd"
        />
        <PlaceDraftEvents onPick={onPick} />
        {rectBounds ? (
          <Rectangle
            bounds={rectBounds}
            pathOptions={{ color: '#00d4aa', weight: 1.25, fillColor: '#00d4aa', fillOpacity: 0.08 }}
          />
        ) : null}
        <Circle center={[Number(draft.lat), Number(draft.lng)]} radius={140} pathOptions={{ color: '#6c63ff', fillColor: '#6c63ff', fillOpacity: 0.18 }} />
        <CircleMarker center={[Number(draft.lat), Number(draft.lng)]} radius={6} pathOptions={{ color: '#ffffff', weight: 2, fillColor: '#6c63ff', fillOpacity: 1 }} />
      </MapContainer>
    </div>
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

export default function StaffPage({ profile, onlineCount = 0, presenceMap = {}, onOpenChat }) {
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reports, setReports] = useState([])
  const [profiles, setProfiles] = useState([])
  const [zones, setZones] = useState([])
  const [activeGroups, setActiveGroups] = useState([])
  const [recentProfileVisits, setRecentProfileVisits] = useState([])
  const [profileMap, setProfileMap] = useState({})
  const [messageMap, setMessageMap] = useState({})
  const [photoQueue, setPhotoQueue] = useState([])
  const [verificationQueue, setVerificationQueue] = useState([])
  const [verificationsPage, setVerificationsPage] = useState(1)
  const [searchUsers, setSearchUsers] = useState('')
  const [selectedUserId, setSelectedUserId] = useState('')
  const [banReason, setBanReason] = useState('Violação dos Termos de Uso')
  const [banHours, setBanHours] = useState('')
  const [reportsPage, setReportsPage] = useState(1)
  const [pendingPhotosPage, setPendingPhotosPage] = useState(1)
  const [deepReviewPage, setDeepReviewPage] = useState(1)
  const [profilesPage, setProfilesPage] = useState(1)
  const [savedPlaces, setSavedPlaces] = useState([])
  const [placeLogs, setPlaceLogs] = useState([])
  const [placeSearch, setPlaceSearch] = useState('')
  const [placeResults, setPlaceResults] = useState([])
  const [placeSearchLoading, setPlaceSearchLoading] = useState(false)
  const [placeSearchHint, setPlaceSearchHint] = useState('')
  const [placeSearchError, setPlaceSearchError] = useState('')
  const [selectedPlaceDraft, setSelectedPlaceDraft] = useState(null)
  const [savingPlace, setSavingPlace] = useState(false)
  const [frequentPage, setFrequentPage] = useState(1)
  const [savedPlacesPage, setSavedPlacesPage] = useState(1)
  const [activeAnnouncements, setActiveAnnouncements] = useState([])
  const [announcementHistory, setAnnouncementHistory] = useState([])
  const [announcementMessage, setAnnouncementMessage] = useState('')
  const [announcementHours, setAnnouncementHours] = useState('24')
  const [publishingAnnouncement, setPublishingAnnouncement] = useState(false)
  const [polls, setPolls] = useState([])
  const [newQuestion, setNewQuestion] = useState('')
  const [newOptions, setNewOptions] = useState(['', ''])
  const [pollEndsAt, setPollEndsAt] = useState('')
  const [savingPoll, setSavingPoll] = useState(false)
  const [communityPosts, setCommunityPosts] = useState([])
  const PLACES_PER_PAGE = 6
  const reportsRef = useRef(null)
  const onlineRef = useRef(null)
  const placesRef = useRef(null)
  const photosRef = useRef(null)
  const profilesRef = useRef(null)
  const verificationsRef = useRef(null)

  const REPORTS_PER_PAGE = 8
  const PHOTOS_PER_PAGE = 6
  const USERS_PER_PAGE = 8

  const stats = useMemo(() => {
    const directOpenReports = reports.filter((report) => report.status === 'open').length
    const communityOpenReports = communityPosts.reduce((sum, post) => sum + Number(post.report_count || 0), 0)
    const openReports = directOpenReports + communityOpenReports
    const bannedUsers = profiles.filter((item) => item.is_banned).length
    const photosPending = photoQueue.filter((photo) => photo.status === 'pending' || photo.status === 'review').length
    const verificationsPending = verificationQueue.filter((v) => v.status === 'pending').length
    const onlineUsers = Object.keys(presenceMap || {}).length
    const activeZones = zones.length
    const activeGroupsCount = activeGroups.length
    return { openReports, bannedUsers, photosPending, verificationsPending, onlineUsers, activeZones, activeGroupsCount }
  }, [reports, communityPosts, profiles, photoQueue, verificationQueue, presenceMap, zones, activeGroups])

  const pendingPhotos = useMemo(
    () => photoQueue.filter((photo) => photo.status === 'pending'),
    [photoQueue],
  )

  const deepReviewPhotos = useMemo(
    () => photoQueue.filter((photo) => photo.status === 'review' || photo.status === 'rejected'),
    [photoQueue],
  )

  const pendingVerifications = useMemo(
    () => verificationQueue.filter((v) => v.status === 'pending'),
    [verificationQueue],
  )
  const verificationsTotalPages = Math.max(1, Math.ceil(pendingVerifications.length / PHOTOS_PER_PAGE))
  const visibleVerifications = useMemo(
    () => pendingVerifications.slice((verificationsPage - 1) * PHOTOS_PER_PAGE, verificationsPage * PHOTOS_PER_PAGE),
    [pendingVerifications, verificationsPage],
  )

  const activeReports = useMemo(
    () => reports.filter((r) => r.status === 'open' || r.status === 'reviewing'),
    [reports],
  )

  const reportsTotalPages = Math.max(1, Math.ceil(activeReports.length / REPORTS_PER_PAGE))
  const pendingPhotosTotalPages = Math.max(1, Math.ceil(pendingPhotos.length / PHOTOS_PER_PAGE))
  const deepReviewTotalPages = Math.max(1, Math.ceil(deepReviewPhotos.length / PHOTOS_PER_PAGE))
  const searchableProfiles = useMemo(() => {
    const query = searchUsers.trim().toLowerCase()
    if (!query) return profiles.filter(Boolean)
    return profiles.filter((user) => {
      const haystack = [
        user.username,
        user.id,
        user.role,
        user.gender,
        user.bio,
        user.is_banned ? 'banido' : '',
      ].filter(Boolean).join(' ').toLowerCase()
      return haystack.includes(query)
    })
  }, [profiles, searchUsers])

  const profilesTotalPages = Math.max(1, Math.ceil(searchableProfiles.length / USERS_PER_PAGE))

  const visibleReports = useMemo(
    () => activeReports.slice((reportsPage - 1) * REPORTS_PER_PAGE, reportsPage * REPORTS_PER_PAGE),
    [activeReports, reportsPage],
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
    () => searchableProfiles.slice((profilesPage - 1) * USERS_PER_PAGE, profilesPage * USERS_PER_PAGE),
    [profilesPage, searchableProfiles],
  )

  const frequentPlaceSearches = useMemo(() => {
    const grouped = (placeLogs || []).reduce((acc, row) => {
      const key = `${row.normalized_query || ''}:${row.selected_label || ''}:${row.selected_lat || ''}:${row.selected_lng || ''}`
      if (!acc[key]) {
        acc[key] = {
          key,
          query: row.query,
          normalized_query: row.normalized_query,
          selected_label: row.selected_label,
          selected_lat: row.selected_lat,
          selected_lng: row.selected_lng,
          selected_bounds: row.selected_bounds,
          source: row.source,
          count: 0,
          last_at: row.created_at,
        }
      }
      acc[key].count += 1
      if (new Date(row.created_at).getTime() > new Date(acc[key].last_at).getTime()) {
        acc[key].last_at = row.created_at
      }
      return acc
    }, {})

    return Object.values(grouped)
      .sort((a, b) => b.count - a.count || new Date(b.last_at).getTime() - new Date(a.last_at).getTime())
      .slice(0, 12)
  }, [placeLogs])

  const frequentTotalPages = Math.max(1, Math.ceil(frequentPlaceSearches.length / PLACES_PER_PAGE))
  const visibleFrequent = useMemo(
    () => frequentPlaceSearches.slice((frequentPage - 1) * PLACES_PER_PAGE, frequentPage * PLACES_PER_PAGE),
    [frequentPlaceSearches, frequentPage],
  )
  const savedPlacesTotalPages = Math.max(1, Math.ceil(savedPlaces.length / PLACES_PER_PAGE))
  const visibleSavedPlaces = useMemo(
    () => savedPlaces.slice((savedPlacesPage - 1) * PLACES_PER_PAGE, savedPlacesPage * PLACES_PER_PAGE),
    [savedPlaces, savedPlacesPage],
  )

  const zoneByUserId = useMemo(
    () => Object.fromEntries(zones.map((zone) => [zone.user_id, zone])),
    [zones],
  )

  const onlineProfiles = useMemo(() => {
    return Object.entries(presenceMap || {})
      .map(([userId, presence]) => {
        const profileRecord = profileMap[userId] || profiles.find((item) => item.id === userId)
        const zone = zoneByUserId[userId] || null
        return {
          id: userId,
          profile: profileRecord || null,
          zone,
          onlineAt: presence?.online_at || presence?.last_seen_at || null,
        }
      })
      .sort((a, b) => {
        const aTime = new Date(a.onlineAt || 0).getTime()
        const bTime = new Date(b.onlineAt || 0).getTime()
        return bTime - aTime
      })
  }, [presenceMap, profileMap, profiles, zoneByUserId])

  const recentEvents = useMemo(() => {
    const events = [
      ...activeReports.slice(0, 12).map((report) => ({
        id: `report:${report.id}`,
        type: 'report',
        tone: '#ff8787',
        title: `${REPORT_REASONS[report.reason] || report.reason || 'Denúncia'} aberta`,
        body: `${profileMap[report.reported_user_id]?.username || 'usuário'} foi denunciado por ${profileMap[report.reporter_id]?.username || 'outro perfil'}.`,
        at: report.created_at,
      })),
      ...pendingPhotos.slice(0, 12).map((photo) => ({
        id: `photo:${photo.id}`,
        type: 'photo',
        tone: '#74c0fc',
        title: 'Nova foto aguardando revisão',
        body: `${photo.user?.username || profileMap[photo.user_id]?.username || 'usuário'} enviou foto para moderação.`,
        at: photo.created_at,
      })),
      ...activeGroups.slice(0, 12).map((group) => ({
        id: `group:${group.id}`,
        type: 'group',
        tone: '#63e6be',
        title: 'Grupo regional ativo',
        body: `${group.name || 'Grupo'} · ${group.topic || 'geral'} · ${group.member_count || 0}/${group.max_members || 0} membros.`,
        at: group.last_activity_at || group.created_at,
      })),
      ...recentProfileVisits.slice(0, 12).map((visit) => ({
        id: `visit:${visit.id}`,
        type: 'visit',
        tone: '#ffd166',
        title: 'Visita de perfil registrada',
        body: `${profileMap[visit.viewer_id]?.username || 'alguém'} abriu o perfil de ${profileMap[visit.viewed_id]?.username || 'outro perfil'}.`,
        at: visit.created_at,
      })),
    ]

    return events
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 16)
  }, [activeGroups, activeReports, pendingPhotos, profileMap, recentProfileVisits])

  const riskyProfiles = useMemo(() => {
    const counts = {}

    reports.forEach((report) => {
      if (!report.reported_user_id) return
      counts[report.reported_user_id] = counts[report.reported_user_id] || { reports: 0, pendingPhotos: 0, rejectedPhotos: 0 }
      counts[report.reported_user_id].reports += 1
    })

    photoQueue.forEach((photo) => {
      counts[photo.user_id] = counts[photo.user_id] || { reports: 0, pendingPhotos: 0, rejectedPhotos: 0 }
      if (photo.status === 'pending' || photo.status === 'review') counts[photo.user_id].pendingPhotos += 1
      if (photo.status === 'rejected') counts[photo.user_id].rejectedPhotos += 1
    })

    return Object.entries(counts)
      .map(([userId, metrics]) => ({
        userId,
        profile: profileMap[userId] || profiles.find((item) => item.id === userId) || null,
        score: metrics.reports * 3 + metrics.pendingPhotos * 2 + metrics.rejectedPhotos * 4,
        ...metrics,
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || b.reports - a.reports)
      .slice(0, 8)
  }, [photoQueue, profileMap, profiles, reports])

  function scrollToSection(ref) {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }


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
    setVerificationsPage((page) => Math.min(page, verificationsTotalPages))
  }, [verificationsTotalPages])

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
      const nowIso = new Date().toISOString()
      const historyCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()

      const [
        reportsResult,
        profilesResult,
        zonesResult,
        groupsResult,
        photosResult,
        verificationsResult,
        profileVisitsResult,
        savedPlacesResult,
        placeLogsResult,
        activeAnnouncementsResult,
        announcementHistoryResult,
        pollsResult,
        communityPostsResult,
      ] = await Promise.all([
        supabase.from('reports').select('*').order('created_at', { ascending: false }).limit(100),
        supabase
          .from('profiles')
          .select('id, username, gender, age, bio, is_guest, avatar_color, avatar_url, premium_until, role, is_banned, ban_reason, banned_until, cooldown_until, cooldown_reason, cooldown_scope, created_at')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('zones')
          .select('user_id, zone_mode, bounds, is_active, expires_at, updated_at, created_at')
          .eq('is_active', true)
          .limit(500),
        supabase
          .from('region_groups')
          .select('id, name, creator_id, topic, member_count, max_members, is_active, expires_at, last_activity_at, created_at')
          .eq('is_active', true)
          .limit(120),
        supabase
          .from('profile_photos')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('verification_requests')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(80),
        supabase
          .from('profile_visits')
          .select('id, viewer_id, viewed_id, source, created_at')
          .order('created_at', { ascending: false })
          .limit(120),
        supabase
          .from('saved_places')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(60),
        supabase
          .from('place_search_logs')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(250),
        supabase
          .from('announcements')
          .select('*')
          .eq('is_active', true)
          .gt('expires_at', nowIso)
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('announcements')
          .select('*')
          .or(`is_active.eq.false,expires_at.lte.${nowIso}`)
          .gte('expires_at', historyCutoff)
          .order('expires_at', { ascending: false })
          .limit(30),
        supabase
          .from('polls')
          .select('*, poll_votes(count)')
          .order('created_at', { ascending: false })
          .limit(50),
        supabase.functions.invoke('admin-list-community-posts', { body: {} }),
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
          ...(verificationsResult.data || []).map((v) => v.user_id).filter(Boolean),
          ...(groupsResult.data || []).map((group) => group.creator_id).filter(Boolean),
          ...(profileVisitsResult.data || []).flatMap((visit) => [visit.viewer_id, visit.viewed_id]).filter(Boolean),
          ...((communityPostsResult.data?.posts) || []).map((post) => post.user_id).filter(Boolean),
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
      setActiveGroups((groupsResult.data || []).filter((group) => !group.expires_at || new Date(group.expires_at).getTime() > Date.now()))
      setRecentProfileVisits(profileVisitsResult.data || [])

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
      if (verificationsResult.error && !String(verificationsResult.error.message || '').includes('verification_requests')) {
        throw verificationsResult.error
      }
      if (groupsResult.error && !String(groupsResult.error.message || '').includes('region_groups')) {
        throw groupsResult.error
      }
      if (profileVisitsResult.error && !String(profileVisitsResult.error.message || '').includes('profile_visits')) {
        throw profileVisitsResult.error
      }
      if (savedPlacesResult.error && !String(savedPlacesResult.error.message || '').includes('saved_places')) {
        throw savedPlacesResult.error
      }
      if (placeLogsResult.error && !String(placeLogsResult.error.message || '').includes('place_search_logs')) {
        throw placeLogsResult.error
      }
      if (activeAnnouncementsResult.error && !String(activeAnnouncementsResult.error.message || '').includes('announcements')) {
        throw activeAnnouncementsResult.error
      }
      if (announcementHistoryResult.error && !String(announcementHistoryResult.error.message || '').includes('announcements')) {
        throw announcementHistoryResult.error
      }
      if (pollsResult.error && !String(pollsResult.error.message || '').includes('polls')) {
        throw pollsResult.error
      }
      if (communityPostsResult.error) {
        throw communityPostsResult.error
      }
      const nextPhotoRows = await Promise.all((photosResult.data || []).map(async (photo) => ({
        ...photo,
        previewUrl: await getSignedMediaUrl(photo.storage_path),
        user: nextProfileMap[photo.user_id] || null,
      })))
      setPhotoQueue(nextPhotoRows)
      const nextVerificationRows = await Promise.all((verificationsResult.data || []).map(async (v) => ({
        ...v,
        previewUrl: await getSignedMediaUrl(v.selfie_path),
        user: nextProfileMap[v.user_id] || null,
      })))
      setVerificationQueue(nextVerificationRows)
      setSavedPlaces(savedPlacesResult.data || [])
      setPlaceLogs(placeLogsResult.data || [])
      setActiveAnnouncements(activeAnnouncementsResult.data || [])
      setAnnouncementHistory(announcementHistoryResult.data || [])
      setPolls(pollsResult.data || [])
      setCommunityPosts((((communityPostsResult.data?.posts) || [])).map((post) => ({
        ...post,
        author: post.user_id ? nextProfileMap[post.user_id] || null : null,
      })))
    } catch (err) {
      console.error('staff load:', err)
      setLoadError(err?.message || 'Erro desconhecido ao carregar o painel.')
      toast.error('Não foi possível carregar o staff. Confira o SQL, as policies e a Edge Function.')
    } finally {
      setLoading(false)
    }
  }

  async function publishAnnouncement() {
    const message = announcementMessage.trim()
    const hours = Number(announcementHours)
    if (!message) {
      toast.error('Digite a mensagem do aviso.')
      return
    }
    if (!Number.isFinite(hours) || hours <= 0) {
      toast.error('Informe uma duração em horas válida.')
      return
    }

    setPublishingAnnouncement(true)
    try {
      const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
      const payload = {
        message,
        expires_at: expiresAt,
        created_by: profile?.id || null,
        is_active: true,
      }
      const { data, error } = await supabase
        .from('announcements')
        .insert(payload)
        .select('*')
        .single()
      if (error) throw error

      setActiveAnnouncements((prev) => [data, ...prev])
      setAnnouncementMessage('')
      setAnnouncementHours('24')
      toast.success('Aviso publicado.')
    } catch (err) {
      console.error('publishAnnouncement:', err)
      toast.error(err?.message || 'Não foi possível publicar o aviso.')
    } finally {
      setPublishingAnnouncement(false)
    }
  }

  async function deactivateAnnouncement(item) {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .update({ is_active: false })
        .eq('id', item.id)
        .select('*')
        .single()
      if (error) throw error

      setActiveAnnouncements((prev) => prev.filter((row) => row.id !== item.id))
      setAnnouncementHistory((prev) => [data, ...prev.filter((row) => row.id !== item.id)].slice(0, 30))
      toast.success('Aviso removido.')
    } catch (err) {
      console.error('deactivateAnnouncement:', err)
      toast.error(err?.message || 'Não foi possível remover o aviso.')
    }
  }

  async function publishPoll() {
    const question = newQuestion.trim()
    const options = newOptions.map((item) => item.trim()).filter(Boolean)
    if (!question || options.length < 2) {
      toast.error('Preencha a pergunta e pelo menos 2 opções.')
      return
    }

    setSavingPoll(true)
    try {
      const { error } = await supabase.from('polls').insert({
        question,
        options,
        ends_at: pollEndsAt || null,
      })
      if (error) throw error
      setNewQuestion('')
      setNewOptions(['', ''])
      setPollEndsAt('')
      await loadData()
      toast.success('Enquete publicada.')
    } catch (err) {
      console.error('publishPoll:', err)
      if (String(err?.message || '').includes('row-level security')) {
        toast.error('Falta aplicar o SQL de RLS das enquetes no Supabase.')
      } else {
        toast.error(err?.message || 'Não foi possível publicar a enquete.')
      }
    } finally {
      setSavingPoll(false)
    }
  }

  async function closePoll(pollId) {
    try {
      const { error } = await supabase.from('polls').update({ is_active: false }).eq('id', pollId)
      if (error) throw error
      setPolls((prev) => prev.map((item) => (item.id === pollId ? { ...item, is_active: false } : item)))
      toast.success('Enquete encerrada.')
    } catch (err) {
      console.error('closePoll:', err)
      toast.error('Não foi possível encerrar a enquete.')
    }
  }

  async function deletePoll(pollId) {
    if (!window.confirm('Excluir esta enquete?')) return
    try {
      const { error } = await supabase.from('polls').delete().eq('id', pollId)
      if (error) throw error
      setPolls((prev) => prev.filter((item) => item.id !== pollId))
      toast.success('Enquete excluída.')
    } catch (err) {
      console.error('deletePoll:', err)
      toast.error('Não foi possível excluir a enquete.')
    }
  }

  async function updateCommunityPostVisibility(postId, isVisible) {
    try {
      const { error } = await supabase.functions.invoke('admin-moderate-community-post', {
        body: {
          postId,
          action: isVisible ? 'restore' : 'hide',
          reason: isVisible ? 'Post restaurado no staff' : 'Post ocultado no staff',
        },
      })
      if (error) throw error
      setCommunityPosts((prev) => prev.map((item) => (item.id === postId ? { ...item, is_visible: isVisible } : item)))
      toast.success(isVisible ? 'Post restaurado.' : 'Post ocultado.')
    } catch (err) {
      console.error('updateCommunityPostVisibility:', err)
      toast.error('Não foi possível atualizar o post.')
    }
  }

  async function deleteCommunityPost(postId) {
    if (!window.confirm('Excluir este post da comunidade?')) return
    try {
      const { error } = await supabase.functions.invoke('admin-moderate-community-post', {
        body: {
          postId,
          action: 'delete',
          reason: 'Post excluido no staff',
        },
      })
      if (error) throw error
      setCommunityPosts((prev) => prev.filter((item) => item.id !== postId))
      toast.success('Post excluído.')
    } catch (err) {
      console.error('deleteCommunityPost:', err)
      toast.error('Não foi possível excluir o post.')
    }
  }

  async function banCommunityPostAuthor(post) {
    if (!post?.id || !post?.user_id) {
      toast.error('Post sem autor valido para banimento.')
      return
    }

    if (!window.confirm(`Banir ${post.author?.username || post.user_id} por este post da comunidade?`)) return

    try {
      const hours = Number(banHours)
      const bannedUntil = Number.isFinite(hours) && hours > 0
        ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
        : null
      const reason = banReason || 'Post inadequado na comunidade'

      const { data, error } = await supabase.functions.invoke('admin-moderate-community-post', {
        body: {
          postId: post.id,
          action: 'ban_author',
          reason,
          bannedUntil,
        },
      })
      if (error) throw error

      setCommunityPosts((prev) => prev.map((item) => (
        item.id === post.id ? { ...item, is_visible: false } : item
      )))
      setProfiles((prev) => prev.map((item) => (
        item.id === post.user_id
          ? { ...item, is_banned: true, ban_reason: reason, banned_until: bannedUntil }
          : item
      )))
      setProfileMap((prev) => ({
        ...prev,
        [post.user_id]: {
          ...(prev[post.user_id] || {}),
          is_banned: true,
          ban_reason: reason,
          banned_until: bannedUntil,
        },
      }))
      setZones((prev) => prev.filter((zone) => zone.user_id !== post.user_id))
      toast.success('Autor banido e post ocultado.')
      if (data?.authBanWarning) toast.info('Perfil banido. O Auth retornou aviso, mas o app ja bloqueia o perfil.')
    } catch (err) {
      console.error('banCommunityPostAuthor:', err)
      toast.error(err?.context?.error || err?.message || 'Nao foi possivel banir o autor.')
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

  async function reviewVerification(requestId, userId, nextStatus, reason = '') {
    try {
      const updates = {
        status: nextStatus,
        reviewer_note: reason || null,
        reviewed_at: new Date().toISOString(),
      }
      const { error } = await supabase.from('verification_requests').update(updates).eq('id', requestId)
      if (error) throw error

      if (nextStatus === 'approved') {
        const { error: profileError } = await supabase.from('profiles').update({ is_verified: true }).eq('id', userId)
        if (profileError) throw profileError
        setProfileMap((prev) => (prev[userId] ? { ...prev, [userId]: { ...prev[userId], is_verified: true } } : prev))
      }

      setVerificationQueue((prev) => prev.map((v) => (v.id === requestId ? { ...v, ...updates } : v)))
      toast.success(nextStatus === 'approved' ? 'Conta verificada' : 'Verificação recusada')
    } catch (err) {
      console.error('reviewVerification:', err)
      toast.error(err?.message?.includes('verification_requests') ? 'Recurso ainda não configurado no banco' : 'Não foi possível atualizar a verificação')
    }
  }

  async function handlePlaceSearch() {
    const query = placeSearch.trim()
    if (!query) {
      setPlaceResults([])
      setPlaceSearchError('')
      setPlaceSearchHint('')
      return
    }

    setPlaceSearchLoading(true)
    setPlaceSearchError('')
    setPlaceSearchHint('Buscando na API para conferência...')

    try {
      setPlaceSearchHint('Buscando no OpenStreetMap...')
      const { results, cached } = await queueNominatimSearch(query)
      setPlaceResults(results)
      setPlaceSearchHint(cached ? 'Resultado em cache' : results.length ? 'Confira no mapa antes de salvar' : '')
      if (!results.length) {
        setPlaceSearchError('Nenhum local encontrado. Tente bairro, cidade ou ponto conhecido.')
      }
    } catch (err) {
      console.error('handlePlaceSearch:', err)
      setPlaceSearchError(err?.message || 'Não foi possível buscar esse local.')
      setPlaceSearchHint('')
    } finally {
      setPlaceSearchLoading(false)
    }
  }

  function selectPlaceDraft(result) {
    if (!result) return
    const firstName = String(result.name || result.label || '').split(',')[0]?.trim()
    setSelectedPlaceDraft({
      id: result.id,
      name: firstName || result.label,
      label: result.label,
      lat: Number(result.lat),
      lng: Number(result.lng),
      bounds: result.bounds || null,
      source: result.source || 'api',
      searchText: normalizePlaceQuery([placeSearch.trim(), result.label, firstName].filter(Boolean).join(' ')),
    })
    setPlaceSearchHint(result.source === 'saved' ? 'Local salvo selecionado' : 'Clique no mapa para ajustar o ponto antes de salvar')
  }

  function hydrateDraftFromLog(item) {
    if (!item?.selected_lat || !item?.selected_lng) {
      setPlaceSearch(item?.query || '')
      setPlaceSearchHint('Busca frequente sem coordenada salva. Pesquise novamente para conferir no mapa.')
      return
    }

    setPlaceSearch(item.query || item.selected_label || '')
    setSelectedPlaceDraft({
      id: item.key,
      name: String(item.selected_label || item.query || '').split(',')[0]?.trim() || item.query,
      label: item.selected_label || item.query,
      lat: Number(item.selected_lat),
      lng: Number(item.selected_lng),
      bounds: item.selected_bounds || null,
      source: item.source || 'api',
      searchText: normalizePlaceQuery([item.query, item.selected_label].filter(Boolean).join(' ')),
    })
    setPlaceSearchHint('Busca frequente carregada para conferência no mapa')
  }

  function updateDraftPoint(latlng) {
    setSelectedPlaceDraft((current) => (
      current
        ? { ...current, lat: Number(latlng.lat), lng: Number(latlng.lng), bounds: null }
        : current
    ))
  }

  async function saveSelectedPlace() {
    if (!selectedPlaceDraft?.label || !selectedPlaceDraft?.lat || !selectedPlaceDraft?.lng) {
      toast.error('Escolha um local e ajuste o ponto no mapa antes de salvar.')
      return
    }

    setSavingPlace(true)
    try {
      const normalizedName = normalizePlaceQuery(selectedPlaceDraft.name || selectedPlaceDraft.label)
      const searchText = normalizePlaceQuery(selectedPlaceDraft.searchText || selectedPlaceDraft.label)
      const payload = {
        name: selectedPlaceDraft.name || selectedPlaceDraft.label,
        label: selectedPlaceDraft.label,
        normalized_name: normalizedName,
        search_text: searchText,
        lat: Number(selectedPlaceDraft.lat),
        lng: Number(selectedPlaceDraft.lng),
        bounds: selectedPlaceDraft.bounds || null,
        source: 'manual',
        is_active: true,
        created_by: profile.id,
      }

      const { data, error } = await supabase
        .from('saved_places')
        .upsert(payload, { onConflict: 'normalized_name' })
        .select('*')
        .single()
      if (error) throw error

      setSavedPlaces((prev) => [data, ...prev.filter((item) => item.id !== data.id)])
      setSelectedPlaceDraft({
        id: data.id,
        name: data.name,
        label: data.label,
        lat: data.lat,
        lng: data.lng,
        bounds: data.bounds || null,
        source: 'saved',
        searchText: data.search_text,
      })
      setPlaceSearchHint('Local salvo no banco do app')
      toast.success('Local salvo com sucesso')
    } catch (err) {
      console.error('saveSelectedPlace:', err)
      toast.error(err?.message || 'Não foi possível salvar esse local')
    } finally {
      setSavingPlace(false)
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
        <button type="button" className="staff-stat-card" onClick={() => scrollToSection(reportsRef)}>
          <ShieldAlert size={18} />
          <span>{stats.openReports}</span>
          <p>denúncias abertas</p>
        </button>
        <button type="button" className="staff-stat-card" onClick={() => scrollToSection(photosRef)}>
          <ImagePlus size={18} />
          <span>{stats.photosPending}</span>
          <p>fotos para revisar</p>
        </button>
        <button type="button" className="staff-stat-card" onClick={() => scrollToSection(verificationsRef)}>
          <BadgeCheck size={18} />
          <span>{stats.verificationsPending}</span>
          <p>verificações pendentes</p>
        </button>
        <button type="button" className="staff-stat-card" onClick={() => scrollToSection(onlineRef)}>
          <Users size={18} />
          <span>{stats.onlineUsers || onlineCount}</span>
          <p>online agora</p>
        </button>
        <button type="button" className="staff-stat-card" onClick={() => scrollToSection(profilesRef)}>
          <Ban size={18} />
          <span>{stats.bannedUsers}</span>
          <p>contas banidas</p>
        </button>
      </section>

      <section className="staff-grid staff-grid--ops">
        <div ref={onlineRef} className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Presença</p>
              <h2>Online agora</h2>
            </div>
            <span className="staff-status" style={{ color: '#00d4aa', background: 'rgba(0,212,170,0.12)' }}>
              {onlineProfiles.length} presentes
            </span>
          </div>
          <div className="staff-list">
            {onlineProfiles.length === 0 ? (
              <div className="staff-empty">Nenhum usuário presente no canal realtime agora.</div>
            ) : onlineProfiles.map((entry) => {
              const user = entry.profile
              const zone = entry.zone
              return (
                <article key={entry.id} className="staff-user staff-user--online">
                  <div className="staff-avatar" style={{ background: user?.avatar_color || '#6c63ff' }}>
                    {initials(user?.username)}
                  </div>
                  <div>
                    <h3>{user?.username || entry.id}</h3>
                    <p>
                      online {fmtRelative(entry.onlineAt)}
                      {user?.role ? ` · role ${user.role}` : ''}
                      {user?.is_guest ? ' · convidado' : ''}
                    </p>
                    <div className="staff-report__meta">
                      <span className="staff-status" style={{ color: '#00d4aa', background: 'rgba(0,212,170,0.12)' }}>online</span>
                      {zone ? <span>{getZoneScaleLabel(zone.bounds)}</span> : <span>sem zona ativa</span>}
                      {zone ? <span>{getZoneModeLabel(zone.zone_mode)}</span> : null}
                      {user?.is_banned ? <span style={{ color: '#ffb8b8' }}>banido</span> : null}
                    </div>
                    <span>{entry.id}</span>
                  </div>
                  <div className="staff-user__actions">
                    <button onClick={() => {
                      setSelectedUserId(entry.id)
                      scrollToSection(profilesRef)
                    }}>
                      <Eye size={13} />
                      Focar perfil
                    </button>
                    <button onClick={() => onOpenChat?.(user || { id: entry.id, username: entry.id, avatar_color: '#6c63ff' })}>
                      <MessageCircle size={13} />
                      Chat
                    </button>
                  </div>
                </article>
              )
            })}
          </div>
        </div>

        <aside className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Operação</p>
              <h2>Atalhos rápidos</h2>
            </div>
          </div>
          <div className="staff-quick-actions">
            <button className="staff-button" onClick={() => scrollToSection(reportsRef)}>Ver denúncias</button>
            <button className="staff-button" onClick={() => scrollToSection(photosRef)}>Ver fotos</button>
            <button className="staff-button" onClick={() => scrollToSection(placesRef)}>Ver locais</button>
            <button className="staff-button" onClick={() => scrollToSection(profilesRef)}>Ver perfis</button>
          </div>
          <p className="staff-hint">
            Use os atalhos para pular direto para a fila que precisa de ação.
          </p>
        </aside>

        <aside className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Saúde</p>
              <h2>Resumo do app</h2>
            </div>
          </div>
          <div className="staff-health">
            <div><strong>{stats.activeZones}</strong><span>zonas ativas</span></div>
            <div><strong>{stats.activeGroupsCount}</strong><span>grupos ativos</span></div>
            <div><strong>{recentProfileVisits.length}</strong><span>visitas recentes</span></div>
            <div><strong>{activeAnnouncements.length}</strong><span>avisos no ar</span></div>
          </div>
        </aside>
      </section>

      <section className="staff-grid staff-grid--ops">
        <div className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Atividade</p>
              <h2>Eventos recentes</h2>
            </div>
          </div>
          <div className="staff-list">
            {recentEvents.length === 0 ? (
              <div className="staff-empty">Sem atividade recente suficiente para exibir.</div>
            ) : recentEvents.map((event) => (
              <article key={event.id} className="staff-report staff-report--event">
                <div className="staff-report__top">
                  <span className="staff-status" style={{ color: event.tone, background: `${event.tone}22` }}>
                    {event.type}
                  </span>
                  <span>{fmtRelative(event.at)}</span>
                </div>
                <h3>{event.title}</h3>
                <p>{event.body}</p>
              </article>
            ))}
          </div>
        </div>

        <div className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Risco</p>
              <h2>Perfis para priorizar</h2>
            </div>
          </div>
          <div className="staff-list">
            {riskyProfiles.length === 0 ? (
              <div className="staff-empty">Nenhum perfil acumulou sinais suficientes ainda.</div>
            ) : riskyProfiles.map((item) => (
              <article key={item.userId} className="staff-report">
                <div className="staff-report__top">
                  <span className="staff-status" style={{ color: '#ff8787', background: 'rgba(255,135,135,0.12)' }}>
                    score {item.score}
                  </span>
                  <span>{item.profile?.username || item.userId}</span>
                </div>
                <p>{item.reports} denúncia(s) · {item.pendingPhotos} foto(s) pendente(s) · {item.rejectedPhotos} rejeitada(s)</p>
                <div className="staff-row">
                  <button onClick={() => {
                    setSelectedUserId(item.userId)
                    scrollToSection(profilesRef)
                  }}>
                    <Eye size={13} />
                    Abrir no painel
                  </button>
                  <button onClick={() => onOpenChat?.(item.profile || { id: item.userId, username: item.userId, avatar_color: '#6c63ff' })}>
                    <MessageCircle size={13} />
                    Chat
                  </button>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="staff-panel">
        <div className="staff-panel__head">
          <div>
            <p>Avisos</p>
            <h2>Avisos do sistema</h2>
          </div>
          <Megaphone size={18} />
        </div>

        <div className="staff-row" style={{ alignItems: 'stretch', flexWrap: 'wrap' }}>
          <label className="staff-field" style={{ flex: '1 1 460px', marginBottom: 0 }}>
            Mensagem
            <input
              value={announcementMessage}
              onChange={(event) => setAnnouncementMessage(event.target.value)}
              placeholder="Ex.: Hoje às 21h tem mais gente online nas áreas do Brasil."
              maxLength={220}
            />
          </label>
          <label className="staff-field" style={{ width: 160, marginBottom: 0 }}>
            Duração (h)
            <input
              value={announcementHours}
              onChange={(event) => setAnnouncementHours(event.target.value)}
              inputMode="numeric"
              placeholder="24"
            />
          </label>
          <button className="staff-button" onClick={publishAnnouncement} disabled={publishingAnnouncement} style={{ alignSelf: 'flex-end' }}>
            <Megaphone size={15} />
            {publishingAnnouncement ? 'Publicando...' : 'Publicar aviso'}
          </button>
        </div>

        <div className="staff-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginTop: 18 }}>
          <div className="staff-report">
            <div className="staff-panel__head" style={{ marginBottom: 12 }}>
              <div>
                <p>Ativos</p>
                <h2 style={{ fontSize: 18 }}>No ticker</h2>
              </div>
              <span className="staff-status" style={{ color: '#00d4aa', background: 'rgba(0,212,170,0.12)' }}>
                {activeAnnouncements.length} ativos
              </span>
            </div>
            <div className="staff-list">
              {activeAnnouncements.length === 0 ? (
                <div className="staff-empty">Nenhum aviso ativo.</div>
              ) : activeAnnouncements.map((item) => (
                <article key={item.id} className="staff-report" style={{ marginBottom: 0 }}>
                  <div className="staff-report__top">
                    <span className="staff-status" style={{ color: '#00d4aa', background: 'rgba(0,212,170,0.12)' }}>ativo</span>
                    <span>{fmtAnnouncementRemaining(item.expires_at)}</span>
                  </div>
                  <p style={{ marginBottom: 12 }}>{item.message}</p>
                  <div className="staff-row">
                    <button className="danger" onClick={() => deactivateAnnouncement(item)}>Remover</button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="staff-report">
            <div className="staff-panel__head" style={{ marginBottom: 12 }}>
              <div>
                <p>Histórico</p>
                <h2 style={{ fontSize: 18 }}>Últimas 48h</h2>
              </div>
              <span className="staff-status" style={{ color: '#ffd166', background: 'rgba(255,209,102,0.12)' }}>
                {announcementHistory.length} registros
              </span>
            </div>
            <div className="staff-list">
              {announcementHistory.length === 0 ? (
                <div className="staff-empty">Nenhum aviso expirado nas últimas 48h.</div>
              ) : announcementHistory.map((item) => (
                <article key={item.id} className="staff-report" style={{ marginBottom: 0 }}>
                  <div className="staff-report__top">
                    <span className={`staff-status ${item.is_active ? '' : 'staff-status--dismissed'}`}>
                      {item.is_active ? 'ativo' : 'encerrado'}
                    </span>
                    <span>expirou {fmtDate(item.expires_at)}</span>
                  </div>
                  <p style={{ marginBottom: 0 }}>{item.message}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="staff-grid staff-grid--ops">
        <div className="staff-panel">
          <div className="staff-panel__head">
            <div>
              <p>Enquetes</p>
              <h2>Publicar e moderar</h2>
            </div>
          </div>
          <div className="staff-list">
            <label className="staff-field">
              Pergunta
              <input value={newQuestion} onChange={(event) => setNewQuestion(event.target.value)} placeholder="Ex.: Qual área está mais animada hoje?" />
            </label>
            {newOptions.map((option, index) => (
              <label key={`poll-option-${index}`} className="staff-field" style={{ marginBottom: 0 }}>
                Opção {index + 1}
                <div className="staff-row" style={{ flexWrap: 'nowrap' }}>
                  <input
                    value={option}
                    onChange={(event) => setNewOptions((prev) => prev.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))}
                    placeholder={`Opção ${index + 1}`}
                  />
                  {newOptions.length > 2 && (
                    <button type="button" className="danger" onClick={() => setNewOptions((prev) => prev.filter((_, itemIndex) => itemIndex !== index))}>
                      ×
                    </button>
                  )}
                </div>
              </label>
            ))}
            <div className="staff-row">
              {newOptions.length < 4 && (
                <button type="button" onClick={() => setNewOptions((prev) => [...prev, ''])}>+ Opção</button>
              )}
            </div>
            <label className="staff-field">
              Encerra em
              <input type="datetime-local" value={pollEndsAt} onChange={(event) => setPollEndsAt(event.target.value)} />
            </label>
            <button className="staff-button" onClick={publishPoll} disabled={savingPoll}>
              {savingPoll ? 'Publicando...' : 'Publicar enquete'}
            </button>
          </div>
        </div>

        <div className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Lista</p>
              <h2>Enquetes existentes</h2>
            </div>
          </div>
          <div className="staff-list">
            {polls.length === 0 ? (
              <div className="staff-empty">Nenhuma enquete encontrada.</div>
            ) : polls.map((poll) => {
              const voteCount = Array.isArray(poll.poll_votes)
                ? Number(poll.poll_votes[0]?.count || 0)
                : Number(poll.poll_votes?.count || 0)
              return (
                <article key={poll.id} className="staff-report">
                  <div className="staff-report__top">
                    <span className="staff-status" style={{ color: poll.is_active ? '#00d4aa' : '#c5c5d6', background: poll.is_active ? 'rgba(0,212,170,0.12)' : 'rgba(122,122,154,0.14)' }}>
                      {poll.is_active ? 'ativa' : 'encerrada'}
                    </span>
                    <span>{voteCount} voto(s)</span>
                    <span>{fmtDate(poll.created_at)}</span>
                  </div>
                  <h3>{poll.question}</h3>
                  <p>{(poll.options || []).join(' · ')}</p>
                  <div className="staff-row">
                    {poll.is_active && <button onClick={() => closePoll(poll.id)}>Encerrar</button>}
                    <button className="danger" onClick={() => deletePoll(poll.id)}>Excluir</button>
                  </div>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className="staff-panel">
        <div className="staff-panel__head">
          <div>
            <p>Comunidade</p>
            <h2>Mural da comunidade</h2>
          </div>
        </div>
        <div className="staff-list">
          {communityPosts.length === 0 ? (
            <div className="staff-empty">Nenhum post da comunidade encontrado.</div>
          ) : communityPosts.map((post) => {
            const reportCount = Number(post.report_count || 0)
            return (
              <article key={post.id} className="staff-report">
                <div className="staff-report__top">
                  <span className="staff-status" style={{ color: post.is_visible === false ? '#c5c5d6' : '#00d4aa', background: post.is_visible === false ? 'rgba(122,122,154,0.14)' : 'rgba(0,212,170,0.12)' }}>
                    {post.is_visible === false ? 'oculto' : 'visível'}
                  </span>
                  {reportCount > 0 && (
                    <span className="staff-status" style={{ color: '#ff8787', background: 'rgba(255,135,135,0.12)' }}>
                      {reportCount} denúncia(s)
                    </span>
                  )}
                  <span>{fmtDate(post.created_at)}</span>
                </div>
                <p style={{ margin: '0 0 8px', color: '#cfd2ff', fontSize: 12 }}>
                  Autor: <strong>{post.author?.username || post.user_id || 'nao encontrado'}</strong>
                  {post.author?.is_guest ? ' · convidado' : ''}
                  {post.user_id ? ` · ${post.user_id.slice(0, 8)}` : ''}
                </p>
                <h3>{post.city || 'Sem cidade'}</h3>
                <p>{post.content}</p>
                {post.image_url ? (
                  <img loading="lazy" decoding="async" src={post.image_url} alt={post.city || 'post da comunidade'} style={{ width: '100%', maxHeight: 280, objectFit: 'cover', borderRadius: 10, marginTop: 8 }} />
                ) : null}
                <div className="staff-row" style={{ marginTop: 10 }}>
                  {post.user_id && (
                    <button className="danger" onClick={() => banCommunityPostAuthor(post)}>
                      Banir autor
                    </button>
                  )}
                  {post.is_visible === false ? (
                    <button onClick={() => updateCommunityPostVisibility(post.id, true)}>Restaurar</button>
                  ) : (
                    <button onClick={() => updateCommunityPostVisibility(post.id, false)}>Ocultar</button>
                  )}
                  <button className="danger" onClick={() => deleteCommunityPost(post.id)}>Excluir</button>
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section className="staff-grid">
        <div ref={reportsRef} className="staff-panel staff-panel--wide">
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
            {activeReports.length === 0 ? (
              <div className="staff-empty">Nenhuma denúncia aberta. ✓</div>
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

        <div ref={placesRef} className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Locais salvos</p>
              <h2>Curadoria da busca no mapa</h2>
            </div>
            <MapPin size={18} />
          </div>

          <div className="staff-place-grid">
            <section className="staff-place-column">
              <div className="staff-field" style={{ marginBottom: 0 }}>
                Buscar na API para conferir e salvar
              </div>
              <div className="staff-place-search">
                <input
                  value={placeSearch}
                  onChange={(event) => setPlaceSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      handlePlaceSearch()
                    }
                  }}
                  placeholder="Ex.: Santa Mônica, Uberlândia"
                />
                <button className="staff-button" onClick={handlePlaceSearch} disabled={placeSearchLoading}>
                  <Search size={14} />
                  {placeSearchLoading ? 'Buscando...' : 'Buscar'}
                </button>
              </div>
              {(placeSearchHint || placeSearchError) && (
                <p className="staff-hint" style={{ color: placeSearchError ? '#ffb8b8' : undefined }}>
                  {placeSearchError || placeSearchHint}
                </p>
              )}

              <div className="staff-list">
                {placeResults.length === 0 ? (
                  <div className="staff-empty">Pesquise um lugar na API, confira o ponto no mapa e salve para o app usar o banco antes da API.</div>
                ) : placeResults.map((result) => (
                  <button
                    key={result.id}
                    type="button"
                    className="staff-place-result"
                    onClick={() => selectPlaceDraft(result)}
                  >
                    <div>
                      <strong>{result.label}</strong>
                      <span>{result.source === 'saved' ? 'já salvo no app' : 'resultado da API'}</span>
                    </div>
                    <span className="staff-status" style={{ color: result.source === 'saved' ? '#00d4aa' : '#74c0fc', background: result.source === 'saved' ? 'rgba(0,212,170,0.12)' : 'rgba(116,192,252,0.12)' }}>
                      {result.source === 'saved' ? 'salvo' : 'api'}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            <section className="staff-place-column">
              <div className="staff-panel__head" style={{ marginBottom: 8 }}>
                <div>
                  <p>Conferência manual</p>
                  <h2 style={{ fontSize: 16 }}>Ajuste o ponto antes de salvar</h2>
                </div>
                {selectedPlaceDraft ? (
                  <button className="staff-button" onClick={saveSelectedPlace} disabled={savingPlace}>
                    <Save size={14} />
                    {savingPlace ? 'Salvando...' : 'Salvar local'}
                  </button>
                ) : null}
              </div>

              {selectedPlaceDraft ? (
                <>
                  <div className="staff-report" style={{ paddingBottom: 10 }}>
                    <div className="staff-report__top">
                      <span className="staff-status" style={{ color: '#74c0fc', background: 'rgba(116,192,252,0.12)' }}>
                        {selectedPlaceDraft.source === 'saved' ? 'salvo' : 'api'}
                      </span>
                      <span>{selectedPlaceDraft.lat.toFixed(5)}, {selectedPlaceDraft.lng.toFixed(5)}</span>
                    </div>
                    <h3>{selectedPlaceDraft.label}</h3>
                    <p>Clique no mapa para reposicionar. O ponto salvo no banco passa a responder antes da API.</p>
                  </div>
                  <PlaceDraftMap draft={selectedPlaceDraft} onPick={updateDraftPoint} />
                </>
              ) : (
                <div className="staff-empty">Escolha um resultado da API ou uma busca frequente para conferir e salvar.</div>
              )}
            </section>
          </div>

          <div className="staff-place-grid" style={{ marginTop: 14 }}>
            <section className="staff-place-column">
              <div className="staff-panel__head" style={{ marginBottom: 8 }}>
                <div>
                  <p>Buscas frequentes</p>
                  <h2 style={{ fontSize: 16 }}>O que os usuários mais procuram</h2>
                </div>
              </div>
              <div className="staff-list">
                {frequentPlaceSearches.length === 0 ? (
                  <div className="staff-empty">Nenhuma busca frequente registrada ainda.</div>
                ) : visibleFrequent.map((item) => (
                  <article key={item.key} className="staff-report">
                    <div className="staff-report__top">
                      <span className="staff-status" style={{ color: '#ffd166', background: 'rgba(255,209,102,0.12)' }}>{item.count}x</span>
                      <span>{fmtDate(item.last_at)}</span>
                    </div>
                    <h3>{item.query}</h3>
                    <p>{item.selected_label || 'Sem resultado escolhido ainda'}</p>
                    <div className="staff-row">
                      <button onClick={() => hydrateDraftFromLog(item)}>
                        <MapPin size={13} />
                        Conferir no mapa
                      </button>
                      {item.selected_label ? (
                        <button onClick={() => {
                          setPlaceSearch(item.query || item.selected_label)
                          setPlaceResults([])
                          setPlaceSearchHint('Busca frequente carregada. Você pode salvar direto ou pesquisar de novo.')
                          hydrateDraftFromLog(item)
                        }}>
                          <Save size={13} />
                          Preparar para salvar
                        </button>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
              <PaginationControls page={frequentPage} totalPages={frequentTotalPages} onPageChange={setFrequentPage} />
            </section>

            <section className="staff-place-column">
              <div className="staff-panel__head" style={{ marginBottom: 8 }}>
                <div>
                  <p>Banco do app</p>
                  <h2 style={{ fontSize: 16 }}>Locais já curados</h2>
                </div>
              </div>
              <div className="staff-list">
                {savedPlaces.length === 0 ? (
                  <div className="staff-empty">Nenhum local salvo ainda.</div>
                ) : visibleSavedPlaces.map((place) => (
                  <article key={place.id} className="staff-report">
                    <div className="staff-report__top">
                      <span className="staff-status" style={{ color: '#00d4aa', background: 'rgba(0,212,170,0.12)' }}>salvo</span>
                      <span>{fmtDate(place.created_at)}</span>
                    </div>
                    <h3>{place.label || place.name}</h3>
                    <p>{place.name}</p>
                    <div className="staff-report__meta">
                      <span>{Number(place.lat).toFixed(5)}, {Number(place.lng).toFixed(5)}</span>
                    </div>
                    <div className="staff-row">
                      <button onClick={() => setSelectedPlaceDraft({
                        id: place.id,
                        name: place.name,
                        label: place.label || place.name,
                        lat: Number(place.lat),
                        lng: Number(place.lng),
                        bounds: place.bounds || null,
                        source: 'saved',
                        searchText: place.search_text,
                      })}>
                        <MapPin size={13} />
                        Conferir no mapa
                      </button>
                    </div>
                  </article>
                ))}
              </div>
              <PaginationControls page={savedPlacesPage} totalPages={savedPlacesTotalPages} onPageChange={setSavedPlacesPage} />
            </section>
          </div>
        </div>

        <div ref={photosRef} className="staff-panel staff-panel--wide">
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
                              <img loading="lazy" decoding="async" src={photo.previewUrl} alt={`foto ${photo.position}`} className="w-full aspect-[4/5] object-cover" />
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
                              <img loading="lazy" decoding="async" src={photo.previewUrl} alt={`foto ${photo.position}`} className="w-full aspect-[4/5] object-cover" />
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

        <MapSlotPhotoReviewPanel profile={profile} />

        <SponsoredEventsPanel />

        <div ref={verificationsRef} className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Selo de verificação</p>
              <h2>Selfies aguardando aprovação</h2>
            </div>
          </div>

          <div className="space-y-6">
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-zone-text text-sm font-semibold">Fila de verificação</p>
                  <p className="text-zone-muted text-xs">Compare a selfie com a foto de perfil e a bio antes de aprovar.</p>
                </div>
                <span className="staff-status" style={{ color: '#6c63ff', background: 'rgba(108,99,255,0.12)' }}>
                  {pendingVerifications.length} pendentes
                </span>
              </div>
              {pendingVerifications.length === 0 ? (
                <div className="staff-empty">Nenhuma selfie pendente.</div>
              ) : (
                <>
                <div className="staff-list">
                  {visibleVerifications.map((request) => {
                    const user = request.user || profileMap[request.user_id]
                    return (
                      <article key={request.id} className="staff-report">
                        <div className="flex flex-col gap-4 md:flex-row">
                          <div className="w-full max-w-[220px] rounded-xl overflow-hidden border border-zone-border bg-zone-surface">
                            {request.previewUrl ? (
                              <img loading="lazy" decoding="async" src={request.previewUrl} alt="selfie de verificação" className="w-full aspect-[4/5] object-cover" />
                            ) : (
                              <div className="w-full aspect-[4/5] grid place-items-center text-zone-muted text-xs font-body">
                                sem preview
                              </div>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="staff-report__top">
                              <span className="staff-status" style={{ color: '#6c63ff', background: 'rgba(108,99,255,0.12)' }}>
                                selfie enviada
                              </span>
                              <span>{fmtDate(request.created_at)}</span>
                            </div>
                            <h3>{user?.username || request.user_id}</h3>
                            <p>
                              {user?.gender || 'sem gênero'}
                              {user?.age ? ` · ${user.age} anos` : ''}
                              {user?.bio ? ` · ${user.bio}` : ''}
                            </p>
                            {user?.avatar_url && (
                              <div className="staff-message">
                                <span>foto de perfil atual</span>
                                <p>compare com a selfie ao lado antes de aprovar</p>
                              </div>
                            )}
                            <div className="staff-row">
                              <button onClick={() => onOpenChat?.(user)} disabled={!user}>
                                <MessageCircle size={13} />
                                Chat
                              </button>
                              <button onClick={() => reviewVerification(request.id, request.user_id, 'approved', 'Selfie confere com o perfil')}>
                                <Check size={13} />
                                Aprovar
                              </button>
                              <button onClick={() => reviewVerification(request.id, request.user_id, 'rejected', 'Selfie não confere com a foto de perfil')}>
                                <X size={13} />
                                Recusar
                              </button>
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })}
                </div>
                <PaginationControls page={verificationsPage} totalPages={verificationsTotalPages} onPageChange={setVerificationsPage} />
                </>
              )}
            </section>
          </div>
        </div>

        <div ref={profilesRef} className="staff-panel staff-panel--wide">
          <div className="staff-panel__head">
            <div>
              <p>Perfis</p>
              <h2>Usuários recentes</h2>
            </div>
          </div>
          <label className="staff-field">
            Buscar perfil
            <input
              value={searchUsers}
              onChange={(event) => {
                setSearchUsers(event.target.value)
                setProfilesPage(1)
              }}
              placeholder="username, id, role, bio..."
            />
          </label>
          <div className="staff-users">
            {visibleProfiles.length === 0 ? (
              <div className="staff-empty">Nenhum perfil encontrado com esse filtro.</div>
            ) : visibleProfiles.map((user) => (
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
