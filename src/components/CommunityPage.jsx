import { useCallback, useEffect, useRef, useState } from 'react'
import {
  BadgeCheck, ChevronDown, Clock, Crown, Flag, Flame, Heart, Image as ImageIcon,
  MapPin, MessageCircle, Plane, Rocket, Send, Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { compressImageFile } from '../lib/imageCompress'
import { isLikelyNsfw } from '../lib/nsfwCheck'
import { startVisiblePolling, getCachedSignedUrl } from '../lib/polling'
import { sendPushNotification } from '../lib/pushNotifications'
import { formatPlace } from '../lib/brLocations'
import { isPremiumActive, POST_PRODUCTS } from '../lib/products'
import PublicProfileModal from './PublicProfileModal.jsx'
import PremiumPassModal from './PremiumPassModal.jsx'
import PostBoostModal from './PostBoostModal.jsx'
import { CityPickerModal } from './CityPicker.jsx'
import BoostedStrip from './BoostedStrip.jsx'
import ProfileBoostModal from './ProfileBoostModal.jsx'

const COMMUNITY_ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const COMMUNITY_MAX_IMAGE_SIZE = 5 * 1024 * 1024
const PAGE_SIZE = 15
const POST_COLUMNS = 'id, user_id, content, city, state, tag, likes, reply_count, created_at, expires_at, boosted_until, national_until, image_url, is_nsfw'
const LEGACY_POST_COLUMNS = 'id, user_id, content, city, likes, created_at, image_url'

export const POST_TAGS = [
  { id: 'geral', label: 'Geral' },
  { id: 'role', label: 'Rolê' },
  { id: 'pergunta', label: 'Pergunta' },
  { id: 'desabafo', label: 'Desabafo' },
  { id: 'compra_venda', label: 'Compra e venda' },
  { id: 'adulto', label: '+18' },
]
const TAG_LABEL = Object.fromEntries(POST_TAGS.map((tag) => [tag.id, tag.label]))

const SCOPES = [{ id: 'city' }, { id: 'state' }, { id: 'brasil' }]

function sanitizeFileName(name) {
  const safe = String(name || 'imagem')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return safe || 'imagem'
}

function escapeLike(value) {
  return String(value || '').replace(/[\\%_]/g, (char) => `\\${char}`)
}

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h}h`
  return `há ${Math.floor(h / 24)} dia(s)`
}

function timeLeft(dateStr) {
  if (!dateStr) return ''
  const diff = new Date(dateStr).getTime() - Date.now()
  if (diff <= 0) return 'expirado'
  const h = Math.floor(diff / 3600000)
  if (h >= 1) return `some em ${h}h`
  return `some em ${Math.max(1, Math.floor(diff / 60000))} min`
}

function isFuture(dateStr) {
  return Boolean(dateStr && new Date(dateStr).getTime() > Date.now())
}

function samePlace(a, b) {
  return Boolean(a?.city && b?.city && a.city.toLowerCase() === b.city.toLowerCase() && (a.state || '') === (b.state || ''))
}

function isMissingColumnError(error) {
  const message = String(error?.message || '')
  return error?.code === '42703' || error?.code === 'PGRST204' || /column .* does not exist|could not find the .* column/i.test(message)
}

function Avatar({ author, size = 28 }) {
  return (
    <span
      style={{
        width: size, height: size, borderRadius: 999,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        background: author?.avatar_signed_url ? '#0a0a0f' : (author?.avatar_color || '#6c63ff'),
        color: '#fff', fontSize: size * 0.4, fontWeight: 800, flexShrink: 0, overflow: 'hidden',
      }}
    >
      {author?.avatar_signed_url
        ? <img loading="lazy" decoding="async" src={author.avatar_signed_url} alt={author?.username || 'avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        : String(author?.username || '?').slice(0, 2).toUpperCase()}
    </span>
  )
}

function Chip({ active, onClick, children, tone = 'accent' }) {
  const colors = tone === 'amber'
    ? { on: 'rgba(255,209,102,0.14)', border: 'rgba(255,209,102,0.45)', text: '#ffd166' }
    : { on: 'rgba(108,99,255,0.16)', border: 'rgba(108,99,255,0.5)', text: '#c9c5ff' }
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        flexShrink: 0,
        border: `1px solid ${active ? colors.border : '#2a2a3d'}`,
        background: active ? colors.on : 'transparent',
        color: active ? colors.text : '#9a9ab0',
        borderRadius: 999, padding: '6px 11px',
        fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700, cursor: 'pointer',
        display: 'inline-flex', alignItems: 'center', gap: 5,
      }}
    >
      {children}
    </button>
  )
}

function PollCard({ poll, votes, currentUserId, canVote, onVote, onNavigateToLogin }) {
  const userVote = votes.find((item) => item.user_id === currentUserId)?.option_index ?? null
  const totalVotes = votes.length
  const endsAtText = poll.ends_at ? ` · encerra em ${Math.ceil((new Date(poll.ends_at) - Date.now()) / 3600000)}h` : ''

  return (
    <article style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#151520', padding: 14 }}>
      <p style={{ margin: 0, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>
        {poll.question}
      </p>
      <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
        {(poll.options || []).map((option, index) => {
          const count = votes.filter((item) => item.option_index === index).length
          const percent = Math.round((count / totalVotes) * 100) || 0

          if (userVote !== null) {
            const isMine = userVote === index
            return (
              <div key={`${poll.id}-${index}`} style={{ position: 'relative', overflow: 'hidden', borderRadius: 10, border: `1px solid ${isMine ? 'rgba(108,99,255,0.5)' : '#2a2a3d'}`, background: '#101019', padding: '9px 10px' }}>
                <div style={{ position: 'absolute', inset: 0, width: `${percent}%`, background: 'rgba(108,99,255,0.16)' }} />
                <div style={{ position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ color: isMine ? '#9f99ff' : '#e8e8f0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>{option}</span>
                  <span style={{ color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>{percent}%</span>
                </div>
              </div>
            )
          }

          return (
            <button
              key={`${poll.id}-${index}`}
              type="button"
              onClick={() => { if (canVote) onVote(poll.id, index) }}
              disabled={!canVote}
              style={{
                width: '100%', borderRadius: 10,
                border: '1px solid rgba(108,99,255,0.2)', background: 'rgba(108,99,255,0.1)',
                color: canVote ? '#e8e8f0' : '#7a7a9a', padding: '10px 12px', textAlign: 'left',
                cursor: canVote ? 'pointer' : 'not-allowed', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700,
              }}
            >
              {option}
            </button>
          )
        })}
      </div>

      {!canVote && userVote === null && (
        <p style={{ color: '#ffa94d', fontSize: 11, margin: '10px 0 0', fontFamily: 'DM Sans, sans-serif' }}>
          Crie uma conta para votar →
          <button type="button" onClick={onNavigateToLogin} style={{ marginLeft: 6, background: 'none', border: 0, color: '#9f99ff', cursor: 'pointer', fontWeight: 700 }}>
            Entrar
          </button>
        </p>
      )}

      <p style={{ margin: '10px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
        {totalVotes} voto(s){endsAtText}
      </p>
    </article>
  )
}

function RepliesSection({ post, state, draft, onDraftChange, onSubmit, onOpenProfile, canReply }) {
  return (
    <div style={{ marginTop: 10, borderTop: '1px solid #242436', paddingTop: 10, display: 'grid', gap: 8 }}>
      {state?.loading && <p style={{ margin: 0, color: '#7a7a9a', fontSize: 12 }}>Carregando respostas...</p>}
      {!state?.loading && (state?.items || []).length === 0 && (
        <p style={{ margin: 0, color: '#7a7a9a', fontSize: 12 }}>Ninguém respondeu ainda. Seja o primeiro.</p>
      )}
      {(state?.items || []).map((reply) => (
        <div key={reply.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <button type="button" onClick={() => reply.author?.id && onOpenProfile(reply.author)} style={{ background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>
            <Avatar author={reply.author} size={22} />
          </button>
          <div style={{ minWidth: 0, flex: 1, background: '#101019', border: '1px solid #242436', borderRadius: 10, padding: '6px 9px' }}>
            <p style={{ margin: 0, color: '#c9c5ff', fontSize: 11, fontWeight: 700 }}>
              {reply.author?.username || 'usuário'} <span style={{ color: '#7a7a9a', fontWeight: 400 }}>· {timeAgo(reply.created_at)}</span>
            </p>
            <p style={{ margin: '2px 0 0', color: '#e8e8f0', fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{reply.content}</p>
          </div>
        </div>
      ))}
      {canReply && (
        <form
          onSubmit={(event) => { event.preventDefault(); onSubmit(post) }}
          style={{ display: 'flex', gap: 8, alignItems: 'center' }}
        >
          <input
            value={draft || ''}
            onChange={(event) => onDraftChange(post.id, event.target.value.slice(0, 280))}
            placeholder="Responder..."
            style={{ flex: 1, minWidth: 0, minHeight: 36, border: '1px solid #2a2a3d', borderRadius: 999, background: '#0a0a0f', color: '#e8e8f0', padding: '0 12px', fontFamily: 'DM Sans, sans-serif', fontSize: 12, outline: 'none' }}
          />
          <button
            type="submit"
            disabled={!String(draft || '').trim() || state?.sending}
            style={{ width: 36, height: 36, borderRadius: 999, border: 0, background: '#6c63ff', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', opacity: String(draft || '').trim() ? 1 : 0.5 }}
          >
            <Send size={14} />
          </button>
        </form>
      )}
    </div>
  )
}

export default function CommunityPage({ profile, setProfile, presenceMap = {}, onNavigateToLogin, onOpenChat, tutorialHighlightComposer = false }) {
  const myPlace = profile?.city ? { city: profile.city, state: profile.state || '' } : null
  const premium = isPremiumActive(profile)

  const [profileViewTarget, setProfileViewTarget] = useState(null)
  const [tab, setTab] = useState('mural')
  const [scope, setScope] = useState(myPlace ? 'city' : 'brasil')
  const [viewPlace, setViewPlace] = useState(myPlace)
  const [sort, setSort] = useState('recent')
  const [tagFilter, setTagFilter] = useState('all')
  const [posts, setPosts] = useState([])
  const [pinnedPosts, setPinnedPosts] = useState([])
  const [legacySchema, setLegacySchema] = useState(false)
  const [loadingPosts, setLoadingPosts] = useState(true)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [content, setContent] = useState('')
  const [postTag, setPostTag] = useState('geral')
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
  const [imageNsfw, setImageNsfw] = useState(false)
  const [nsfwLocked, setNsfwLocked] = useState(false)
  const [checkingImage, setCheckingImage] = useState(false)
  const [revealedIds, setRevealedIds] = useState(() => new Set())
  const [submitting, setSubmitting] = useState(false)
  const [likedIds, setLikedIds] = useState(() => new Set())
  const [ranking, setRanking] = useState([])
  const [rankingLoading, setRankingLoading] = useState(true)
  const [activePolls, setActivePolls] = useState([])
  const [pollVotesMap, setPollVotesMap] = useState({})
  const [pollLoading, setPollLoading] = useState(true)
  const [historyPolls, setHistoryPolls] = useState([])
  const [showHistory, setShowHistory] = useState(false)
  const [authUserId, setAuthUserId] = useState(null)
  const [reportedIds, setReportedIds] = useState(() => new Set())
  const [repliesState, setRepliesState] = useState({})
  const [replyDrafts, setReplyDrafts] = useState({})
  const [cityPickerMode, setCityPickerMode] = useState(null) // 'mine' | 'visit' | null
  const [savingCity, setSavingCity] = useState(false)
  const [premiumReason, setPremiumReason] = useState(null)
  const [boostTarget, setBoostTarget] = useState(null)
  const [showProfileBoost, setShowProfileBoost] = useState(false)
  const fileInputRef = useRef(null)
  const fetchSeqRef = useRef(0)

  const activeUserId = authUserId || profile?.id || null
  // Modo turista vale para Cidade e Estado: o lugar visitado continua sendo a
  // base do feed ate a pessoa voltar pra cidade dela.
  const touring = Boolean(viewPlace && (!myPlace || !samePlace(viewPlace, myPlace)))
  const touringFeed = touring && scope !== 'brasil'

  useEffect(() => {
    let cancelled = false
    supabase.auth.getUser().then(({ data }) => { if (!cancelled) setAuthUserId(data?.user?.id || null) })
    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUserId(session?.user?.id || null)
    })
    return () => {
      cancelled = true
      authListener?.subscription?.unsubscribe()
    }
  }, [])

  // Quando o usuario define a cidade pela primeira vez, abre o feed dela.
  useEffect(() => {
    if (!profile?.city) return
    setViewPlace((current) => current || { city: profile.city, state: profile.state || '' })
    setScope((current) => (current === 'brasil' && !viewPlace ? 'city' : current))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.city, profile?.state])

  async function hydrateAuthors(rows) {
    if (!rows.length) return rows
    const authorIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))]
    if (!authorIds.length) return rows

    const { data: authors, error } = await supabase
      .from('profiles')
      .select('id, username, is_guest, role, avatar_color, avatar_url, is_verified, premium_until, hide_city')
      .in('id', authorIds)
    if (error) {
      console.error('community authors:', error)
      return rows
    }

    // 1) Assina avatar_url de quem tem (cacheado em getCachedSignedUrl).
    const withAvatar = await Promise.all((authors || []).map(async (author) => {
      if (!author.avatar_url) return author
      const signedUrl = await getCachedSignedUrl(supabase, 'media', author.avatar_url)
      return signedUrl ? { ...author, avatar_signed_url: signedUrl } : author
    }))

    // 2) Quem ficou sem foto: UMA query em profile_photos para todos (em vez de 1 por autor).
    const missingIds = withAvatar.filter((author) => !author.avatar_signed_url).map((author) => author.id)
    const firstPhotoByUser = {}
    if (missingIds.length) {
      try {
        const { data: photos } = await supabase
          .from('profile_photos')
          .select('user_id, storage_path, position')
          .in('user_id', missingIds)
          .eq('status', 'approved')
          .order('position', { ascending: true })
        for (const photo of photos || []) {
          if (photo?.storage_path && !firstPhotoByUser[photo.user_id]) firstPhotoByUser[photo.user_id] = photo.storage_path
        }
      } catch {
        // sem fallback de foto: segue com iniciais
      }
    }

    const resolvedAuthors = await Promise.all(withAvatar.map(async (author) => {
      const path = !author.avatar_signed_url && firstPhotoByUser[author.id]
      if (!path) return author
      const signedUrl = await getCachedSignedUrl(supabase, 'media', path)
      return { ...author, avatar_signed_url: signedUrl || null }
    }))

    const authorMap = Object.fromEntries(resolvedAuthors.map((author) => [author.id, author]))
    return rows.map((row) => ({ ...row, author: row.user_id ? authorMap[row.user_id] || null : null }))
  }

  function applyFilters(query) {
    let next = query.eq('is_visible', true)
    if (legacySchema) {
      if (scope === 'city' && viewPlace?.city) next = next.ilike('city', escapeLike(viewPlace.city))
      return next
    }
    next = next.or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    if (scope === 'city' && viewPlace?.city) next = next.eq('state', viewPlace.state).ilike('city', escapeLike(viewPlace.city))
    if (scope === 'state' && (viewPlace?.state || myPlace?.state)) next = next.eq('state', viewPlace?.state || myPlace?.state)
    if (tagFilter === 'all') next = next.neq('tag', 'adulto')
    else next = next.eq('tag', tagFilter)
    return next
  }

  const fetchPosts = useCallback(async (nextPage = 1, append = false, silent = false) => {
    const seq = ++fetchSeqRef.current
    if (!append && !silent) setLoadingPosts(true)
    try {
      const cols = legacySchema ? LEGACY_POST_COLUMNS : POST_COLUMNS
      let main = applyFilters(supabase.from('community_posts').select(cols))
      if (sort === 'hot' && !legacySchema) {
        main = main.order('likes', { ascending: false }).order('reply_count', { ascending: false })
      }
      main = main.order('created_at', { ascending: false }).range((nextPage - 1) * PAGE_SIZE, nextPage * PAGE_SIZE - 1)

      let pinnedQuery = null
      if (!legacySchema && nextPage === 1) {
        const pinField = scope === 'brasil' ? 'national_until' : 'boosted_until'
        pinnedQuery = applyFilters(supabase.from('community_posts').select(POST_COLUMNS))
          .gt(pinField, new Date().toISOString())
          .order(pinField, { ascending: false })
          .limit(3)
      }

      const [mainResult, pinnedResult] = await Promise.all([main, pinnedQuery || Promise.resolve({ data: [] })])

      if (mainResult.error) {
        if (!legacySchema && isMissingColumnError(mainResult.error)) {
          console.warn('Mural rodando em modo legado. Rode supabase/mural-cidades.sql.')
          setLegacySchema(true)
          return
        }
        throw mainResult.error
      }

      const pinnedRows = pinnedResult?.error ? [] : (pinnedResult?.data || [])
      const pinnedIds = new Set(pinnedRows.map((row) => row.id))
      const [rows, pinned] = await Promise.all([
        hydrateAuthors((mainResult.data || []).filter((row) => !pinnedIds.has(row.id))),
        nextPage === 1 ? hydrateAuthors(pinnedRows) : Promise.resolve(null),
      ])
      if (seq !== fetchSeqRef.current) return

      setHasMore((mainResult.data || []).length >= PAGE_SIZE)
      if (pinned) setPinnedPosts(pinned)
      setPosts((prev) => (append ? [...prev, ...rows.filter((row) => !prev.some((item) => item.id === row.id))] : rows))
    } catch (err) {
      console.error('community posts:', err)
      if (!append && seq === fetchSeqRef.current) setPosts([])
    } finally {
      if (!append && !silent && seq === fetchSeqRef.current) setLoadingPosts(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, viewPlace?.city, viewPlace?.state, sort, tagFilter, legacySchema])

  useEffect(() => {
    setPage(1)
    fetchPosts(1, false)
  }, [fetchPosts])

  useEffect(() => {
    if (page === 1) return
    fetchPosts(page, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page])

  // Realtime: so recarrega se o post novo pertence ao feed aberto, e no maximo
  // 1x a cada 15s (evita que cada post do Brasil gere requests em todos os clientes).
  useEffect(() => {
    let timer = null
    let lastRun = 0
    const matchesFeed = (row) => {
      if (!row || row.user_id === activeUserId) return false
      if (scope === 'brasil' || legacySchema) return true
      if (scope === 'state') return row.state === (viewPlace?.state || myPlace?.state)
      return samePlace(row, viewPlace)
    }
    const channel = supabase.channel('community_posts_feed')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_posts' }, (payload) => {
        if (!matchesFeed(payload?.new) || timer) return
        const wait = Math.max(0, 15000 - (Date.now() - lastRun))
        timer = setTimeout(() => {
          timer = null
          lastRun = Date.now()
          if (document.visibilityState === 'visible') fetchPosts(1, false, true)
        }, wait)
      })
      .subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      channel.unsubscribe()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPosts, activeUserId])

  useEffect(() => startVisiblePolling(() => fetchPosts(1, false, true), 3 * 60 * 1000), [fetchPosts])

  useEffect(() => {
    if (!activeUserId) {
      setLikedIds(new Set())
      return
    }
    let cancelled = false
    supabase.from('community_likes').select('post_id').eq('user_id', activeUserId).then(({ data }) => {
      if (!cancelled) setLikedIds(new Set((data || []).map((item) => item.post_id)))
    })
    return () => { cancelled = true }
  }, [activeUserId])

  // Enquetes e ranking estao fora da tela (PLANO.md): so carregam se a aba existir.
  useEffect(() => {
    if (tab !== 'ranking') return undefined
    fetchRanking()
    return startVisiblePolling(fetchRanking, 5 * 60 * 1000)
  }, [tab])

  useEffect(() => {
    if (tab !== 'polls') return
    fetchPolls()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, tab])

  async function fetchRanking() {
    setRankingLoading(true)
    try {
      const { data, error } = await supabase.rpc('ranking_cidades')
      if (error) throw error
      setRanking(data || [])
    } catch (err) {
      console.error('ranking cidades:', err)
      setRanking([])
    } finally {
      setRankingLoading(false)
    }
  }

  async function fetchPolls() {
    setPollLoading(true)
    try {
      const nowIso = new Date().toISOString()
      const [activeResult, historyResult] = await Promise.all([
        supabase.from('polls').select('id, question, options, ends_at').eq('is_active', true)
          .or(`ends_at.is.null,ends_at.gt.${nowIso}`).order('created_at', { ascending: false }),
        supabase.from('polls').select('id, question, options, ends_at, is_active').eq('is_active', false)
          .order('created_at', { ascending: false }).limit(20),
      ])
      if (activeResult.error) throw activeResult.error
      if (historyResult.error) throw historyResult.error

      const nextPolls = activeResult.data || []
      setActivePolls(nextPolls)
      setHistoryPolls(historyResult.data || [])

      const nextVotesMap = {}
      await Promise.all(nextPolls.concat(historyResult.data || []).map(async (poll) => {
        const { data } = await supabase.from('poll_votes').select('option_index, user_id').eq('poll_id', poll.id)
        nextVotesMap[poll.id] = data || []
      }))
      setPollVotesMap(nextVotesMap)
    } catch (err) {
      console.error('community polls:', err)
      setActivePolls([])
      setHistoryPolls([])
      setPollVotesMap({})
    } finally {
      setPollLoading(false)
    }
  }

  async function saveMyCity(place) {
    if (!profile?.id) return
    setSavingCity(true)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update({ city: place.city, state: place.state })
        .eq('id', profile.id)
        .select('*')
        .single()
      if (error) throw error
      setProfile?.(data)
      setViewPlace(place)
      setScope('city')
      setCityPickerMode(null)
      toast.success(`Sua cidade agora é ${formatPlace(place.city, place.state)}`)
    } catch (err) {
      const message = String(err?.message || '')
      if (message.includes('city_change_cooldown')) {
        setCityPickerMode(null)
        setPremiumReason('Grátis: 1 troca de cidade a cada 7 dias. Com Premium você troca quando quiser.')
      } else if (isMissingColumnError(err)) {
        toast.error('Banco desatualizado: rode supabase/mural-cidades.sql')
      } else {
        toast.error(message || 'Não foi possível salvar sua cidade')
      }
    } finally {
      setSavingCity(false)
    }
  }

  function visitPlace(place) {
    setViewPlace(place)
    setScope('city')
    setCityPickerMode(null)
  }

  // Para onde vai o post:
  // - aba Brasil: gratis para todos. Leva a cidade da pessoa (para tambem
  //   aparecer no mural local), ou nenhuma cidade se ela nao escolheu uma.
  // - Cidade/Estado em modo turista: cidade visitada (Premium).
  // - Cidade/Estado normal: cidade da pessoa (gratis).
  function resolvePostTarget() {
    if (scope === 'brasil') return myPlace || { city: null, state: null }
    if (touring) return viewPlace
    return myPlace
  }

  async function handleSubmitPost() {
    if (!content.trim() || submitting) return
    const target = resolvePostTarget()
    if (!legacySchema && !target) {
      setCityPickerMode('mine')
      toast.info('Escolha sua cidade para postar')
      return
    }
    if (!legacySchema && target?.city && !(myPlace && samePlace(target, myPlace)) && !premium) {
      setPremiumReason(`Postar em ${formatPlace(target.city, target.state)} é Premium. Na sua cidade é sempre grátis.`)
      return
    }

    setSubmitting(true)
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError
      const postUserId = authData?.user?.id || profile?.id || null
      if (!postUserId) throw new Error('Entre como convidado ou faça login para publicar.')

      let uploadedUrl = null
      if (imageFile) {
        const upImage = await compressImageFile(imageFile)
        const filePath = `posts/${postUserId}/${Date.now()}_${sanitizeFileName(upImage.name)}`
        const { error: uploadError } = await supabase.storage.from('community-images').upload(filePath, upImage, { upsert: false, cacheControl: '31536000' })
        if (uploadError) throw uploadError
        const { data } = supabase.storage.from('community-images').getPublicUrl(filePath)
        uploadedUrl = data?.publicUrl || null
      }

      const payload = legacySchema
        ? { content: content.trim(), city: target?.city || null, user_id: postUserId, image_url: uploadedUrl }
        : {
          content: content.trim(),
          city: target.city,
          state: target.state,
          tag: postTag,
          user_id: postUserId,
          image_url: uploadedUrl,
          is_nsfw: Boolean(uploadedUrl && imageNsfw) || postTag === 'adulto',
        }

      const { data: insertedPost, error } = await supabase
        .from('community_posts')
        .insert(payload)
        .select(legacySchema ? LEGACY_POST_COLUMNS : POST_COLUMNS)
        .single()
      if (error) {
        if (error.code === '42501' || String(error.message || '').includes('row-level security')) {
          setPremiumReason('Você atingiu o limite de posts por hora ou tentou postar fora da sua cidade sem Premium.')
          return
        }
        throw error
      }

      if (insertedPost) {
        const [hydratedPost] = await hydrateAuthors([insertedPost])
        setPosts((prev) => [hydratedPost || insertedPost, ...prev.filter((item) => item.id !== insertedPost.id)])
      }

      setContent('')
      setPostTag('geral')
      clearImage()
      toast.success('Publicado no mural')
    } catch (err) {
      console.error('submit community post:', err)
      toast.error(err?.message || 'Não foi possível publicar.')
    } finally {
      setSubmitting(false)
    }
  }

  function clearImage() {
    setImageFile(null)
    setImageNsfw(false)
    setNsfwLocked(false)
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImagePreview('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  function handleOpenChatWithAuthor(post) {
    const author = post.author
    if (!author?.id) {
      toast.error('Esse usuário não está mais disponível.')
      return
    }
    if (activeUserId && activeUserId === author.id) {
      toast.info('Esse post é seu')
      return
    }
    onOpenChat?.({
      id: author.id,
      username: author.username,
      avatar_color: author.avatar_color,
      avatar_url: author.avatar_url,
      avatar_signed_url: author.avatar_signed_url,
      is_guest: author.is_guest,
    }, 'community_post')
  }

  // Toque na faixa de destaque: registra a visita (vira o "resultado do
  // boost" no perfil de quem pagou) e abre o perfil publico.
  function openBoostedProfile(person) {
    if (activeUserId && person?.id && person.id !== activeUserId) {
      supabase.from('profile_visits').insert({ viewer_id: activeUserId, viewed_id: person.id, source: 'boost_strip' })
        .then(({ error }) => { if (error) console.error('boost visit:', error) })
    }
    setProfileViewTarget({ ...person, _fromBoost: true })
  }

  function updatePostEverywhere(postId, updater) {
    setPosts((prev) => prev.map((item) => (item.id === postId ? updater(item) : item)))
    setPinnedPosts((prev) => prev.map((item) => (item.id === postId ? updater(item) : item)))
  }

  async function handleToggleLike(post) {
    if (!activeUserId) {
      toast.info('Crie uma conta para curtir')
      return
    }
    const isLiked = likedIds.has(post.id)
    try {
      const { error } = isLiked
        ? await supabase.from('community_likes').delete().eq('post_id', post.id).eq('user_id', activeUserId)
        : await supabase.from('community_likes').insert({ post_id: post.id, user_id: activeUserId })
      if (error) throw error
      setLikedIds((prev) => {
        const next = new Set(prev)
        if (isLiked) next.delete(post.id)
        else next.add(post.id)
        return next
      })
      updatePostEverywhere(post.id, (item) => ({ ...item, likes: Math.max(0, Number(item.likes || 0) + (isLiked ? -1 : 1)) }))
    } catch (err) {
      console.error('toggle community like:', err)
      toast.error('Não foi possível curtir agora')
    }
  }

  async function submitCommunityReport(postId) {
    if (!activeUserId) {
      toast.info('Crie uma conta para denunciar')
      return
    }
    const targetPost = [...posts, ...pinnedPosts].find((item) => item.id === postId)
    if (targetPost?.user_id && targetPost.user_id === activeUserId) {
      toast.info('Você não pode denunciar o próprio post')
      return
    }
    try {
      const { data, error } = await supabase.functions.invoke('submit-community-report', { body: { postId } })
      if (error) throw error
      setReportedIds((prev) => new Set(prev).add(postId))
      toast[data?.alreadyReported ? 'info' : 'success'](data?.alreadyReported ? 'Você já denunciou esse post' : 'Denúncia enviada')
    } catch (err) {
      console.error('submit community report:', err)
      toast.error(err?.context?.error || err?.message || 'Não foi possível denunciar agora')
    }
  }

  async function toggleReplies(post) {
    if (repliesState[post.id]?.open) {
      setRepliesState((prev) => ({ ...prev, [post.id]: { ...prev[post.id], open: false } }))
      return
    }
    setRepliesState((prev) => ({ ...prev, [post.id]: { ...(prev[post.id] || {}), open: true, loading: true } }))
    try {
      const { data, error } = await supabase
        .from('community_replies')
        .select('id, post_id, user_id, content, created_at')
        .eq('post_id', post.id)
        .order('created_at', { ascending: true })
        .limit(100)
      if (error) throw error
      const items = await hydrateAuthors(data || [])
      setRepliesState((prev) => ({ ...prev, [post.id]: { ...prev[post.id], loading: false, items } }))
    } catch (err) {
      console.error('community replies:', err)
      setRepliesState((prev) => ({ ...prev, [post.id]: { ...prev[post.id], loading: false, items: [] } }))
      if (isMissingColumnError(err) || String(err?.message || '').includes('community_replies')) {
        toast.error('Respostas indisponíveis: rode supabase/mural-cidades.sql')
      }
    }
  }

  async function submitReply(post) {
    const text = String(replyDrafts[post.id] || '').trim()
    if (!text || !activeUserId) return
    setRepliesState((prev) => ({ ...prev, [post.id]: { ...prev[post.id], sending: true } }))
    try {
      const { data, error } = await supabase
        .from('community_replies')
        .insert({ post_id: post.id, user_id: activeUserId, content: text })
        .select('id, post_id, user_id, content, created_at')
        .single()
      if (error) throw error
      const [hydrated] = await hydrateAuthors([data])
      setRepliesState((prev) => ({
        ...prev,
        [post.id]: { ...prev[post.id], sending: false, items: [...(prev[post.id]?.items || []), hydrated || data] },
      }))
      setReplyDrafts((prev) => ({ ...prev, [post.id]: '' }))
      updatePostEverywhere(post.id, (item) => ({ ...item, reply_count: Number(item.reply_count || 0) + 1 }))

      if (post.user_id && post.user_id !== activeUserId) {
        sendPushNotification({
          recipientIds: [post.user_id],
          title: 'Nova resposta no seu post',
          body: `${profile?.username || 'Alguém'}: ${text.slice(0, 120)}`,
          kind: 'community_reply',
          senderId: activeUserId,
          tag: `zonechat-reply-${post.id}`,
          url: '/',
        }).catch(() => {})
      }
    } catch (err) {
      console.error('submit reply:', err)
      setRepliesState((prev) => ({ ...prev, [post.id]: { ...prev[post.id], sending: false } }))
      toast.error(String(err?.message || '').includes('row-level security')
        ? 'Calma! Muitas respostas seguidas ou o post já expirou.'
        : 'Não foi possível responder agora')
    }
  }

  async function handleVote(pollId, optionIndex) {
    const poll = activePolls.find((item) => item.id === pollId)
    if (!poll || !authUserId) return
    try {
      const { error } = await supabase.from('poll_votes').insert({ poll_id: poll.id, user_id: authUserId, option_index: optionIndex })
      if (error) throw error
      setPollVotesMap((prev) => ({ ...prev, [poll.id]: [...(prev[poll.id] || []), { option_index: optionIndex, user_id: authUserId }] }))
    } catch (err) {
      console.error('community vote:', err)
      toast.error(err?.message || 'Não foi possível votar agora')
    }
  }

  function handleFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!COMMUNITY_ALLOWED_IMAGE_TYPES.has(file.type)) {
      toast.error('Use JPG, PNG, WEBP ou GIF.')
      event.target.value = ''
      return
    }
    if (file.size > COMMUNITY_MAX_IMAGE_SIZE) {
      toast.error('A imagem precisa ter no máximo 5 MB.')
      event.target.value = ''
      return
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImageFile(file)
    setImagePreview(URL.createObjectURL(file))
    setImageNsfw(false)
    setNsfwLocked(false)
    setCheckingImage(true)
    isLikelyNsfw(file).then((flagged) => {
      if (flagged) {
        setImageNsfw(true)
        setNsfwLocked(true)
        toast.info('Imagem sensível detectada: o post será publicado com aviso +18 e borrado.')
      }
    }).finally(() => setCheckingImage(false))
  }

  const rankingMax = ranking[0]?.count || 1
  const postTarget = resolvePostTarget()
  const baseState = viewPlace?.state || myPlace?.state || ''
  const scopeLabels = {
    city: viewPlace?.city || myPlace?.city || 'Cidade',
    state: baseState || 'Estado',
    brasil: 'Brasil',
  }

  // Texto do campo acompanha a aba: cidade, estado ou Brasil.
  const composerPlaceholder = scope === 'brasil'
    ? 'O que tá rolando no Brasil?'
    : scope === 'state'
      ? `O que tá rolando em ${baseState || 'seu estado'}?`
      : `O que tá rolando em ${viewPlace?.city || myPlace?.city || 'sua cidade'}?`

  const composerHint = !postTarget
    ? 'Escolha sua cidade para postar'
    : scope === 'brasil'
      ? `Posta no Brasil · aparece só ${postTarget.state || 'sem local'}`
      : touringFeed
        ? `Posta em ${formatPlace(postTarget.city, postTarget.state)}${premium ? '' : ' · Premium'}`
        : `Posta em ${formatPlace(postTarget.city, postTarget.state)}${profile?.hide_city ? ' · cidade oculta' : ''}`

  // Privacidade: no feed Brasil, e para quem escolheu esconder a cidade,
  // o post mostra so o estado (UF), nunca a cidade.
  function postPlaceLabel(post) {
    const hideCity = scope === 'brasil' || post.author?.hide_city
    if (hideCity) return post.state || ''
    return post.city ? formatPlace(post.city, post.state) : (post.state || '')
  }

  function renderPost(post, { pinned = false } = {}) {
    const placeText = postPlaceLabel(post)
    const isMine = post.user_id && post.user_id === activeUserId
    const authorPremium = isPremiumActive(post.author)
    const showDestaque = pinned || isFuture(scope === 'brasil' ? post.national_until : post.boosted_until)
    const repliesOpen = repliesState[post.id]?.open
    const blurImage = post.is_nsfw && !revealedIds.has(post.id)

    return (
      <article
        key={post.id}
        style={{
          border: `1px solid ${showDestaque ? 'rgba(255,209,102,0.45)' : '#2a2a3d'}`,
          borderRadius: 16,
          background: showDestaque ? 'linear-gradient(180deg, rgba(255,209,102,0.06), #151520 60%)' : '#151520',
          padding: 14,
        }}
      >
        {showDestaque && (
          <p style={{ margin: '0 0 8px', display: 'inline-flex', alignItems: 'center', gap: 5, color: '#ffd166', fontSize: 10, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>
            <Sparkles size={11} /> Destaque · impulsionado
          </p>
        )}
        <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, cursor: post.author?.id ? 'pointer' : 'default' }} onClick={() => post.author?.id && setProfileViewTarget(post.author)}>
            <Avatar author={post.author} />
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, color: '#f4f4fb', fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
                {post.author?.username || 'Usuário removido'}
                {post.author?.is_verified && <BadgeCheck size={13} color="#6c63ff" fill="#6c63ff33" style={{ flexShrink: 0 }} />}
                {authorPremium && <Crown size={12} color="#ffd166" style={{ flexShrink: 0 }} />}
              </p>
              <p style={{ margin: 0, color: '#7a7a9a', fontSize: 11 }}>
                {timeAgo(post.created_at)}
                {placeText && <> · <MapPin size={10} style={{ display: 'inline', verticalAlign: '-1px' }} /> {placeText}</>}
              </p>
            </div>
          </div>
          {post.tag && post.tag !== 'geral' && (
            <span style={{ flexShrink: 0, borderRadius: 999, padding: '3px 8px', background: post.tag === 'adulto' ? 'rgba(255,77,77,0.12)' : 'rgba(108,99,255,0.12)', color: post.tag === 'adulto' ? '#ff7a7a' : '#9f99ff', fontSize: 10, fontWeight: 700 }}>
              {TAG_LABEL[post.tag] || post.tag}
            </span>
          )}
        </div>

        <p style={{ margin: 0, color: '#e8e8f0', fontSize: 14, lineHeight: 1.6, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{post.content}</p>

        {post.image_url && (
          <div style={{ marginTop: 10, borderRadius: 12, overflow: 'hidden', background: '#0f0f18', border: '1px solid #242436', position: 'relative' }}>
            <img
              loading="lazy" decoding="async" src={post.image_url} alt="imagem do post"
              style={{ display: 'block', width: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', background: '#0f0f18', filter: blurImage ? 'blur(28px)' : 'none', transform: blurImage ? 'scale(1.1)' : 'none' }}
            />
            {blurImage && (
              <button
                type="button"
                onClick={() => setRevealedIds((prev) => new Set(prev).add(post.id))}
                style={{ position: 'absolute', inset: 0, width: '100%', border: 0, background: 'rgba(10,10,15,0.45)', color: '#fff', cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, fontFamily: 'DM Sans, sans-serif' }}
              >
                <span style={{ border: '2px solid #ff4d4d', color: '#ff4d4d', borderRadius: 8, padding: '2px 10px', fontWeight: 800, fontSize: 16 }}>+18</span>
                <span style={{ fontSize: 12 }}>Conteúdo sensível. Toque para ver (apenas maiores de 18).</span>
              </button>
            )}
          </div>
        )}

        <div style={{ marginTop: 10, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={() => handleToggleLike(post)} className="btn-ghost text-xs" style={{ display: 'inline-flex', gap: 5, alignItems: 'center' }}>
            <Heart size={13} fill={likedIds.has(post.id) ? '#ff6b6b' : 'none'} color={likedIds.has(post.id) ? '#ff6b6b' : 'currentColor'} />
            {post.likes || 0}
          </button>
          {!legacySchema && (
            <button type="button" onClick={() => toggleReplies(post)} className="btn-ghost text-xs" style={{ display: 'inline-flex', gap: 5, alignItems: 'center', color: repliesOpen ? '#c9c5ff' : undefined }}>
              <MessageCircle size={13} />
              {post.reply_count || 0} {Number(post.reply_count) === 1 ? 'resposta' : 'respostas'}
            </button>
          )}
          {post.author?.id && !isMine && (
            <button
              type="button"
              onClick={() => handleOpenChatWithAuthor(post)}
              className="text-xs"
              style={{ display: 'inline-flex', gap: 5, alignItems: 'center', border: '1px solid rgba(108,99,255,0.35)', background: 'rgba(108,99,255,0.14)', color: '#9f99ff', borderRadius: 999, padding: '6px 10px', fontWeight: 700, cursor: 'pointer' }}
            >
              <Send size={12} />
              Chamar no privado
            </button>
          )}
          {isMine && !legacySchema && POST_PRODUCTS.length > 0 && (
            <button
              type="button"
              onClick={() => setBoostTarget(post)}
              className="text-xs"
              style={{ display: 'inline-flex', gap: 5, alignItems: 'center', border: '1px solid rgba(255,209,102,0.4)', background: 'rgba(255,209,102,0.1)', color: '#ffd166', borderRadius: 999, padding: '6px 10px', fontWeight: 700, cursor: 'pointer' }}
            >
              <Rocket size={12} />
              Impulsionar
            </button>
          )}
          <span style={{ flex: 1 }} />
          {post.expires_at && (
            <span style={{ color: '#5f5f7a', fontSize: 10, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <Clock size={10} /> {timeLeft(post.expires_at)}
            </span>
          )}
          {!isMine && (
            <button type="button" onClick={() => submitCommunityReport(post.id)} title="Denunciar" aria-label="Denunciar post" style={{ background: 'none', border: 0, color: reportedIds.has(post.id) ? '#ff6b6b' : '#5f5f7a', cursor: 'pointer', width: 36, height: 36, margin: '-8px -8px -8px 0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Flag size={13} />
            </button>
          )}
        </div>

        {repliesOpen && (
          <RepliesSection
            post={post}
            state={repliesState[post.id]}
            draft={replyDrafts[post.id]}
            onDraftChange={(postId, value) => setReplyDrafts((prev) => ({ ...prev, [postId]: value }))}
            onSubmit={submitReply}
            onOpenProfile={setProfileViewTarget}
            canReply={Boolean(activeUserId)}
          />
        )}
      </article>
    )
  }

  return (
    <div style={{ height: '100%', minHeight: '100%', display: 'flex', flexDirection: 'column', background: '#0a0a0f' }}>
      <div className="px-4 pt-3 border-b border-zone-border bg-zone-surface/60" style={{ flexShrink: 0 }}>
        <div className="flex gap-4">
          {[['mural', 'Mural']].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              style={{
                border: 0, borderBottom: tab === id ? '2px solid #6c63ff' : '2px solid transparent',
                background: 'transparent', color: tab === id ? '#e8e8f0' : '#7a7a9a',
                padding: '8px 2px 9px', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {tab === 'mural' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, maxWidth: 640, margin: '0 auto' }}>
            {/* Local + alcance */}
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
              {touring ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid rgba(255,209,102,0.4)', background: 'rgba(255,209,102,0.08)', borderRadius: 14, padding: '10px 12px' }}>
                  <Plane size={18} color="#ffd166" style={{ flexShrink: 0 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, color: '#ffd166', fontSize: 10, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }}>Modo turista</p>
                    <button
                      type="button"
                      onClick={() => setCityPickerMode('visit')}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, maxWidth: '100%', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{formatPlace(viewPlace.city, viewPlace.state)}</span>
                      <ChevronDown size={14} color="#7a7a9a" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => (myPlace ? visitPlace(myPlace) : setCityPickerMode('mine'))}
                    className="text-xs"
                    style={{ flexShrink: 0, border: '1px solid #2a2a3d', background: '#12121a', color: '#e8e8f0', borderRadius: 999, padding: '6px 10px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    {myPlace ? `Voltar pra ${myPlace.city}` : 'Definir minha cidade'}
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setCityPickerMode('mine')}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, background: 'none', border: 0, padding: 0, cursor: 'pointer', color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 18 }}
                  >
                    <MapPin size={16} color="#6c63ff" />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {myPlace ? formatPlace(myPlace.city, myPlace.state) : 'Escolha sua cidade'}
                    </span>
                    <ChevronDown size={16} color="#7a7a9a" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCityPickerMode('visit')}
                    className="text-xs"
                    style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 5, border: '1px solid rgba(255,209,102,0.35)', background: 'rgba(255,209,102,0.08)', color: '#ffd166', borderRadius: 999, padding: '6px 10px', fontWeight: 700, cursor: 'pointer' }}
                  >
                    <Plane size={12} />
                    Modo turista
                  </button>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, padding: 4, background: '#12121a', border: '1px solid #2a2a3d', borderRadius: 12 }}>
                {SCOPES.map((item) => {
                  const disabled = item.id !== 'brasil' && !(viewPlace || myPlace) && !legacySchema
                  const active = scope === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        if (item.id !== 'brasil' && !viewPlace) setViewPlace(myPlace)
                        setScope(item.id)
                      }}
                      style={{
                        minWidth: 0, border: 0, borderRadius: 9, padding: '8px 6px',
                        background: active ? (touringFeed ? '#b8902f' : '#6c63ff') : 'transparent',
                        color: active ? '#fff' : disabled ? '#3a3a55' : '#9a9ab0',
                        fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer',
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                      }}
                    >
                      {scopeLabels[item.id]}
                    </button>
                  )
                })}
              </div>

              {!legacySchema && (
                <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2, scrollbarWidth: 'none' }}>
                  <Chip active={sort === 'hot'} tone="amber" onClick={() => setSort(sort === 'hot' ? 'recent' : 'hot')}>
                    <Flame size={12} /> Em alta
                  </Chip>
                  <Chip active={tagFilter === 'all'} onClick={() => setTagFilter('all')}>Tudo</Chip>
                  {POST_TAGS.map((tag) => (
                    <Chip key={tag.id} active={tagFilter === tag.id} onClick={() => setTagFilter(tag.id)}>{tag.label}</Chip>
                  ))}
                </div>
              )}
            </div>

            {!legacySchema && (
              <BoostedStrip
                scope={scope}
                place={scope === 'brasil' ? null : (viewPlace || myPlace)}
                profile={profile}
                presenceMap={presenceMap}
                onBoost={() => setShowProfileBoost(true)}
                onOpenProfile={openBoostedProfile}
              />
            )}

            {!myPlace && !legacySchema && (
              <button
                type="button"
                onClick={() => setCityPickerMode('mine')}
                style={{ textAlign: 'left', border: '1px dashed rgba(108,99,255,0.5)', borderRadius: 14, background: 'rgba(108,99,255,0.07)', padding: 12, cursor: 'pointer' }}
              >
                <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>Escolha sua cidade</p>
                <p style={{ margin: '3px 0 0', color: '#9a9ab0', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>Veja e poste no mural de quem está perto de você.</p>
              </button>
            )}

            {/* Composer */}
            <article
              style={{
                border: tutorialHighlightComposer ? '1px solid rgba(108,99,255,0.55)' : '1px solid #2a2a3d',
                borderRadius: 16,
                background: tutorialHighlightComposer ? 'rgba(24,24,38,0.98)' : '#151520',
                padding: 12,
                boxShadow: tutorialHighlightComposer ? '0 0 0 1px rgba(108,99,255,0.2), 0 0 24px rgba(108,99,255,0.22)' : 'none',
              }}
            >
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value.slice(0, 280))}
                placeholder={composerPlaceholder}
                rows={3}
                style={{ width: '100%', resize: 'vertical', border: '1px solid #2a2a3d', borderRadius: 12, background: '#0a0a0f', color: '#e8e8f0', padding: 12, fontFamily: 'DM Sans, sans-serif', fontSize: 14, outline: 'none' }}
              />
              {!legacySchema && (
                <div style={{ marginTop: 8, display: 'flex', gap: 6, overflowX: 'auto', scrollbarWidth: 'none' }}>
                  {POST_TAGS.map((tag) => (
                    <Chip key={tag.id} active={postTag === tag.id} onClick={() => setPostTag(tag.id)}>{tag.label}</Chip>
                  ))}
                </div>
              )}
              <div style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center' }}>
                <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleFileChange} />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-ghost" style={{ display: 'inline-flex', gap: 6, alignItems: 'center', padding: '8px 10px' }}>
                  <ImageIcon size={14} />
                </button>
                <span style={{ flex: 1, minWidth: 0, color: touringFeed && !premium ? '#ffd166' : '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {composerHint}
                </span>
                <span style={{ color: '#5f5f7a', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>{280 - content.length}</span>
                <button type="button" onClick={handleSubmitPost} className="btn-primary text-sm" disabled={!content.trim() || submitting || checkingImage}>
                  {submitting ? 'Postando...' : checkingImage ? 'Verificando...' : 'Postar'}
                </button>
              </div>
              {imagePreview && (
                <div style={{ marginTop: 10, position: 'relative', width: 'fit-content', maxWidth: '100%' }}>
                  <img src={imagePreview} alt="preview" style={{ display: 'block', maxWidth: '100%', maxHeight: 160, borderRadius: 10, filter: imageNsfw ? 'blur(14px)' : 'none' }} />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, color: imageNsfw ? '#ff7a7a' : '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>
                    <input type="checkbox" checked={imageNsfw} disabled={nsfwLocked} onChange={(event) => setImageNsfw(event.target.checked)} />
                    {nsfwLocked ? 'Conteúdo +18 (detectado automaticamente)' : 'Marcar imagem como +18'}
                  </label>
                  <button
                    type="button"
                    onClick={clearImage}
                    style={{ position: 'absolute', top: 6, right: 6, border: 0, width: 24, height: 24, borderRadius: 999, background: 'rgba(10,10,15,0.9)', color: '#e8e8f0', cursor: 'pointer' }}
                  >
                    ×
                  </button>
                </div>
              )}
            </article>

            {pinnedPosts.map((post) => renderPost(post, { pinned: true }))}

            {loadingPosts ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                <p className="text-zone-muted text-sm font-body">Carregando mural...</p>
              </div>
            ) : posts.length === 0 && pinnedPosts.length === 0 ? (
              <article style={{ border: '1px solid #2a2a3d', borderRadius: 16, background: '#151520', padding: 16, textAlign: 'center' }}>
                <p style={{ margin: 0, color: '#e8e8f0', fontSize: 14, fontWeight: 700 }}>
                  {scope === 'city' ? 'Ainda está quieto por aqui.' : 'Nada por aqui ainda.'}
                </p>
                <p style={{ margin: '6px 0 12px', color: '#7a7a9a', fontSize: 12 }}>
                  Seja a primeira pessoa a postar{scope === 'city' && viewPlace ? ` em ${viewPlace.city}` : ''}, ou veja o que rola mais longe.
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
                  {scope === 'city' && <button type="button" className="btn-ghost text-xs" onClick={() => setScope('state')}>Ver o estado</button>}
                  {scope !== 'brasil' && <button type="button" className="btn-ghost text-xs" onClick={() => setScope('brasil')}>Ver o Brasil</button>}
                </div>
              </article>
            ) : posts.map((post) => renderPost(post))}

            {hasMore && !loadingPosts && posts.length > 0 && (
              <button type="button" onClick={() => setPage((prev) => prev + 1)} className="btn-ghost">
                Ver mais
              </button>
            )}
          </div>
        )}

        {tab === 'ranking' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, maxWidth: 640, margin: '0 auto' }}>
            {rankingLoading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                <p className="text-zone-muted text-sm font-body">Carregando ranking...</p>
              </div>
            ) : ranking.length === 0 ? (
              <article style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#151520', padding: 14 }}>
                <p style={{ margin: 0, color: '#7a7a9a', fontSize: 13 }}>Ranking ainda sem dados suficientes.</p>
              </article>
            ) : ranking.map((row, index) => {
              const medal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `${index + 1}.`
              const percent = Math.max(8, Math.round(((row.count || 0) / rankingMax) * 100))
              return (
                <article key={`${row.city}-${index}`} style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#151520', padding: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                      <span style={{ width: 28, textAlign: 'center' }}>{medal}</span>
                      <strong style={{ color: '#f4f4fb', fontSize: 14 }}>{row.city}</strong>
                    </div>
                    <span style={{ color: '#9f99ff', fontFamily: 'DM Mono, monospace', fontSize: 12 }}>{row.count}</span>
                  </div>
                  <div style={{ marginTop: 8, height: 8, borderRadius: 999, background: 'rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                    <div style={{ width: `${percent}%`, height: '100%', background: 'linear-gradient(90deg, #6c63ff, #00d4aa)' }} />
                  </div>
                </article>
              )
            })}
            <p style={{ margin: 0, color: '#7a7a9a', fontSize: 12 }}>
              Bora colocar sua cidade no topo? Poste no mural da sua cidade.
            </p>
          </div>
        )}

        {tab === 'polls' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14, maxWidth: 640, margin: '0 auto' }}>
            {pollLoading ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                <p className="text-zone-muted text-sm font-body">Carregando enquetes...</p>
              </div>
            ) : (
              <>
                {activePolls.length === 0 && (
                  <article style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#151520', padding: 14 }}>
                    <p style={{ margin: 0, color: '#7a7a9a', fontSize: 13 }}>Nenhuma enquete ativa agora.</p>
                  </article>
                )}
                {activePolls.map((poll) => (
                  <PollCard
                    key={poll.id} poll={poll} votes={pollVotesMap[poll.id] || []}
                    currentUserId={activeUserId} canVote={Boolean(activeUserId)}
                    onVote={handleVote} onNavigateToLogin={onNavigateToLogin}
                  />
                ))}
                <article style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#151520', padding: 14 }}>
                  <button type="button" onClick={() => setShowHistory((prev) => !prev)} style={{ border: 0, background: 'transparent', color: '#e8e8f0', cursor: 'pointer', padding: 0, fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>
                    Histórico
                  </button>
                  {showHistory && (
                    <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                      {historyPolls.length === 0 ? (
                        <p style={{ margin: 0, color: '#7a7a9a', fontSize: 13 }}>Nenhuma enquete encerrada ainda.</p>
                      ) : historyPolls.map((poll) => (
                        <PollCard
                          key={poll.id} poll={poll} votes={pollVotesMap[poll.id] || []}
                          currentUserId={activeUserId} canVote={Boolean(activeUserId)}
                          onVote={handleVote} onNavigateToLogin={onNavigateToLogin}
                        />
                      ))}
                    </div>
                  )}
                </article>
              </>
            )}
          </div>
        )}
      </div>

      {profileViewTarget && (
        <PublicProfileModal
          userId={profileViewTarget.id}
          viewerId={activeUserId}
          fallback={profileViewTarget}
          onClose={() => setProfileViewTarget(null)}
          onOpenChat={(person) => {
            const source = profileViewTarget?._fromBoost ? 'boost_chat' : 'community_post'
            setProfileViewTarget(null)
            onOpenChat?.(person, source)
          }}
        />
      )}

      {cityPickerMode && (
        <CityPickerModal
          key={cityPickerMode}
          title={cityPickerMode === 'mine' ? 'Sua cidade' : 'Modo turista'}
          subtitle={cityPickerMode === 'mine'
            ? 'Você posta grátis no mural da sua cidade. Pode trocar 1x a cada 7 dias.'
            : 'Veja o mural de qualquer cidade, e do estado dela. Ler é grátis; postar lá é Premium.'}
          initialState={(cityPickerMode === 'mine' ? myPlace?.state : viewPlace?.state) || ''}
          initialCity={cityPickerMode === 'mine' ? myPlace?.city || '' : ''}
          confirmLabel={cityPickerMode === 'mine' ? 'Salvar' : 'Ver mural'}
          busy={savingCity}
          onClose={() => setCityPickerMode(null)}
          onConfirm={cityPickerMode === 'mine' ? saveMyCity : visitPlace}
        />
      )}

      {premiumReason && (
        <PremiumPassModal profile={profile} reason={premiumReason} onClose={() => setPremiumReason(null)} />
      )}

      {showProfileBoost && (
        <ProfileBoostModal profile={profile} onClose={() => setShowProfileBoost(false)} />
      )}

      {boostTarget && (
        <PostBoostModal
          post={boostTarget}
          profile={profile}
          onClose={() => setBoostTarget(null)}
          onBoosted={() => fetchPosts(1, false, true)}
        />
      )}
    </div>
  )
}
