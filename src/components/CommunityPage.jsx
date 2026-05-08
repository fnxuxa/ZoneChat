import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, Flag, Heart, Image as ImageIcon, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

const COMMUNITY_ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const COMMUNITY_MAX_IMAGE_SIZE = 5 * 1024 * 1024
const STORY_MAX_IMAGE_SIZE = 8 * 1024 * 1024
const STORY_DURATION_HOURS = 24

const STORY_REPORT_REASONS = [
  { value: 'adult_outside_adult_zone', label: 'Conteúdo +18 sem blur/tag +18' },
  { value: 'harassment', label: 'Assédio ou ameaça' },
  { value: 'spam', label: 'Spam ou golpe' },
  { value: 'illegal', label: 'Conteúdo ilegal' },
  { value: 'other', label: 'Outro' },
]

function sanitizeFileName(name) {
  const safe = String(name || 'imagem')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')

  return safe || 'imagem'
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

function storyRemaining(dateStr) {
  if (!dateStr) return '24h'
  const diff = new Date(dateStr).getTime() - Date.now()
  if (diff <= 0) return 'expirando'
  const totalMinutes = Math.max(1, Math.floor(diff / 60000))
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  if (hours <= 0) return `${minutes} min`
  return `${hours}h ${minutes}m`
}

async function getSignedStoryUrl(path) {
  if (!path) return null
  const { data, error } = await supabase.storage.from('media').createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

function normalizeAvatarStoragePath(value) {
  if (!value) return null
  if (value.startsWith('avatars/')) return value
  const storageMarker = '/storage/v1/object/'
  const storageIndex = value.indexOf(storageMarker)
  if (storageIndex >= 0) {
    const rest = value.slice(storageIndex + storageMarker.length)
    const mediaMarker = '/media/'
    const mediaIndex = rest.indexOf(mediaMarker)
    if (mediaIndex >= 0) return rest.slice(mediaIndex + mediaMarker.length) || null
  }
  return value
}

async function resolveAvatarUrl(value) {
  if (!value) return null
  const normalized = normalizeAvatarStoragePath(value)
  if (!normalized?.startsWith('avatars/')) return normalized
  return getSignedStoryUrl(normalized)
}

function avatarInitials(name) {
  return String(name || '?').slice(0, 2).toUpperCase()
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
              onClick={() => {
                if (!canVote) return
                onVote(poll.id, index)
              }}
              disabled={!canVote}
              style={{
                width: '100%',
                borderRadius: 10,
                border: '1px solid rgba(108,99,255,0.2)',
                background: 'rgba(108,99,255,0.1)',
                color: canVote ? '#e8e8f0' : '#7a7a9a',
                padding: '10px 12px',
                textAlign: 'left',
                cursor: canVote ? 'pointer' : 'not-allowed',
                fontSize: 12,
                fontFamily: 'DM Sans, sans-serif',
                fontWeight: 700,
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
          <button
            type="button"
            onClick={onNavigateToLogin}
            style={{ marginLeft: 6, background: 'none', border: 0, color: '#9f99ff', cursor: 'pointer', fontWeight: 700 }}
          >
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

function StoryViewer({
  story,
  canReport,
  isRevealed,
  reportReason,
  reportOpen,
  onClose,
  onReveal,
  onNext,
  onPrev,
  onOpenReport,
  onCloseReport,
  onReportReasonChange,
  onSubmitReport,
}) {
  if (!story) return null

  const profile = story.profile || {}
  const hiddenByBlur = story.adult_blur && !isRevealed

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 15000, background: 'rgba(5,6,10,0.84)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: 'min(460px, 100%)', maxHeight: '90vh', overflow: 'hidden', borderRadius: 24, border: '1px solid rgba(108,99,255,0.28)', background: '#0f1018', boxShadow: '0 24px 80px rgba(0,0,0,0.45)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderBottom: '1px solid #242436' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 14,
                background: profile.avatar_color || '#6c63ff',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontFamily: 'Syne, sans-serif',
                fontWeight: 700,
                overflow: 'hidden',
                flexShrink: 0,
              }}
            >
              {profile.avatar_url ? <img src={profile.avatar_url} alt={profile.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : avatarInitials(profile.username)}
            </div>
            <div style={{ minWidth: 0 }}>
              <p style={{ margin: 0, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {profile.username || 'story'}
              </p>
              <p style={{ margin: '2px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
                {timeAgo(story.created_at)} · sai em {storyRemaining(story.expires_at)}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ width: 34, height: 34, borderRadius: 999, border: '1px solid #2a2a3d', background: '#141522', color: '#e8e8f0', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ position: 'relative', background: '#0a0a0f' }}>
          <img
            src={story.signed_url}
            alt={story.caption || 'story'}
            style={{
              display: 'block',
              width: '100%',
              maxHeight: '62vh',
              objectFit: 'contain',
              background: '#0a0a0f',
              filter: hiddenByBlur ? 'blur(26px) saturate(0.8)' : 'none',
              transform: hiddenByBlur ? 'scale(1.02)' : 'none',
              transition: 'filter 180ms ease, transform 180ms ease',
            }}
          />

          {story.adult_blur && (
            <div style={{ position: 'absolute', top: 14, left: 14, display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 999, border: '1px solid rgba(255,107,107,0.35)', background: 'rgba(28,12,16,0.72)', color: '#ffb8b8', padding: '6px 10px', fontSize: 11, fontWeight: 700 }}>
              <AlertTriangle size={12} />
              +18 com blur
            </div>
          )}

          {hiddenByBlur && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <div style={{ maxWidth: 280, textAlign: 'center', borderRadius: 18, border: '1px solid rgba(255,107,107,0.28)', background: 'rgba(12,13,20,0.85)', padding: 16 }}>
                <p style={{ margin: 0, color: '#f4f4fb', fontWeight: 700, fontSize: 15, fontFamily: 'Syne, sans-serif' }}>Story marcado como +18</p>
                <p style={{ margin: '8px 0 0', color: '#c5c5d6', fontSize: 12, lineHeight: 1.55 }}>
                  O autor marcou esse story com blur. Toque em revelar apenas se quiser ver.
                </p>
                <button type="button" onClick={onReveal} className="btn-primary" style={{ marginTop: 14, width: '100%', justifyContent: 'center', display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <Eye size={14} />
                  Revelar story
                </button>
              </div>
            </div>
          )}
        </div>

        <div style={{ padding: 16, display: 'grid', gap: 12 }}>
          {story.caption ? (
            <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, lineHeight: 1.65, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {story.caption}
            </p>
          ) : (
            <p style={{ margin: 0, color: '#7a7a9a', fontSize: 12 }}>Sem legenda.</p>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" onClick={onPrev} className="btn-ghost text-xs">Story anterior</button>
            <button type="button" onClick={onNext} className="btn-ghost text-xs">Próximo story</button>
            {canReport && (
              <button type="button" onClick={onOpenReport} className="btn-ghost text-xs" style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Flag size={13} />
                Denunciar
              </button>
            )}
          </div>

          {reportOpen && (
            <div style={{ borderRadius: 16, border: '1px solid #2a2a3d', background: '#141522', padding: 14, display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <p style={{ margin: 0, color: '#f4f4fb', fontWeight: 700, fontSize: 14 }}>Denunciar story</p>
                  <p style={{ margin: '4px 0 0', color: '#7a7a9a', fontSize: 11 }}>
                    Se era conteúdo +18 sem blur/tag, use a primeira opção.
                  </p>
                </div>
                <button type="button" onClick={onCloseReport} style={{ background: 'transparent', border: 0, color: '#7a7a9a', cursor: 'pointer' }}>
                  fechar
                </button>
              </div>

              {STORY_REPORT_REASONS.map((reason) => (
                <label key={reason.value} style={{ display: 'flex', alignItems: 'center', gap: 10, borderRadius: 12, border: '1px solid #2a2a3d', background: reportReason === reason.value ? 'rgba(108,99,255,0.12)' : '#101019', padding: '10px 12px', cursor: 'pointer' }}>
                  <input type="radio" name="story-report-reason" value={reason.value} checked={reportReason === reason.value} onChange={(event) => onReportReasonChange(event.target.value)} />
                  <span style={{ color: '#e8e8f0', fontSize: 12 }}>{reason.label}</span>
                </label>
              ))}

              <button type="button" onClick={onSubmitReport} className="btn-primary">
                Enviar denúncia
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function CommunityPage({ profile, onNavigateToLogin, tutorialHighlightComposer = false }) {
  const [tab, setTab] = useState('mural')
  const [posts, setPosts] = useState([])
  const [loadingPosts, setLoadingPosts] = useState(true)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [content, setContent] = useState('')
  const [city, setCity] = useState('')
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState('')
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
  const [stories, setStories] = useState([])
  const [loadingStories, setLoadingStories] = useState(true)
  const [storyComposerOpen, setStoryComposerOpen] = useState(false)
  const [storyCaption, setStoryCaption] = useState('')
  const [storyAdultBlur, setStoryAdultBlur] = useState(false)
  const [storyFile, setStoryFile] = useState(null)
  const [storyPreview, setStoryPreview] = useState('')
  const [submittingStory, setSubmittingStory] = useState(false)
  const [activeStoryIndex, setActiveStoryIndex] = useState(-1)
  const [revealedStoryIds, setRevealedStoryIds] = useState(() => new Set())
  const [storyReportReason, setStoryReportReason] = useState('adult_outside_adult_zone')
  const [storyReportOpen, setStoryReportOpen] = useState(false)
  const fileInputRef = useRef(null)
  const storyInputRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    async function syncAuthUser() {
      const { data } = await supabase.auth.getUser()
      if (!cancelled) setAuthUserId(data?.user?.id || null)
    }

    syncAuthUser()

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setAuthUserId(session?.user?.id || null)
    })

    return () => {
      cancelled = true
      authListener?.subscription?.unsubscribe()
    }
  }, [])

  useEffect(() => {
    fetchPosts(1, false)
    fetchStories()
  }, [])

  useEffect(() => {
    if (page === 1) return
    fetchPosts(page, true)
  }, [page])

  useEffect(() => {
    const channel = supabase.channel('community_posts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_posts' }, (payload) => {
        setPosts((prev) => [payload.new, ...prev.filter((item) => item.id !== payload.new.id)])
      })
      .subscribe()

    return () => {
      channel.unsubscribe()
    }
  }, [])

  useEffect(() => {
    const interval = setInterval(() => {
      fetchPosts(1, false, true)
      fetchStories(true)
    }, 30000)

    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    const activeUserId = authUserId || profile?.id || null
    if (!activeUserId) {
      setLikedIds(new Set())
      return
    }

    let cancelled = false
    async function loadLikes() {
      const { data } = await supabase.from('community_likes').select('post_id').eq('user_id', activeUserId)
      if (!cancelled) setLikedIds(new Set((data || []).map((item) => item.post_id)))
    }

    loadLikes()
    return () => { cancelled = true }
  }, [authUserId, profile?.id])

  useEffect(() => {
    fetchRanking()
    const interval = setInterval(fetchRanking, 60000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    fetchPolls()
  }, [profile?.id, authUserId])

  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview)
      if (storyPreview) URL.revokeObjectURL(storyPreview)
    }
  }, [imagePreview, storyPreview])

  const activeStory = activeStoryIndex >= 0 ? stories[activeStoryIndex] : null

  const groupedStoryPreview = useMemo(() => {
    const grouped = []
    const seen = new Set()
    for (const story of stories) {
      if (seen.has(story.user_id)) continue
      seen.add(story.user_id)
      grouped.push(story)
    }
    return grouped
  }, [stories])

  async function fetchStories(silent = false) {
    if (!silent) setLoadingStories(true)
    try {
      const nowIso = new Date().toISOString()
      const { data, error } = await supabase
        .from('stories')
        .select('id, user_id, caption, media_path, adult_blur, created_at, expires_at, is_visible')
        .eq('is_visible', true)
        .gt('expires_at', nowIso)
        .order('created_at', { ascending: false })
        .limit(40)

      if (error) throw error

      const rows = data || []
      const userIds = [...new Set(rows.map((item) => item.user_id).filter(Boolean))]
      let profileMap = {}
      if (userIds.length) {
        const { data: profileRows, error: profileError } = await supabase
          .from('profiles')
          .select('id, username, avatar_color, avatar_url')
          .in('id', userIds)
        if (profileError) throw profileError
        const nextProfiles = await Promise.all((profileRows || []).map(async (item) => ({
          ...item,
          avatar_url: await resolveAvatarUrl(item.avatar_url),
        })))
        profileMap = Object.fromEntries(nextProfiles.map((item) => [item.id, item]))
      }

      const nextStories = await Promise.all(rows.map(async (story) => ({
        ...story,
        signed_url: await getSignedStoryUrl(story.media_path),
        profile: profileMap[story.user_id] || null,
      })))

      setStories(nextStories.filter((story) => story.signed_url))
      setActiveStoryIndex((prev) => {
        if (prev < 0) return prev
        const currentId = stories[prev]?.id
        if (!currentId) return prev
        const nextIndex = nextStories.findIndex((item) => item.id === currentId)
        return nextIndex >= 0 ? nextIndex : -1
      })
    } catch (err) {
      console.error('community stories:', err)
      setStories([])
    } finally {
      if (!silent) setLoadingStories(false)
    }
  }

  async function fetchPosts(nextPage = 1, append = false, silent = false) {
    if (!append && !silent) setLoadingPosts(true)
    try {
      const { data, error } = await supabase
        .from('community_posts')
        .select('id, content, city, likes, created_at, image_url')
        .eq('is_visible', true)
        .order('created_at', { ascending: false })
        .range((nextPage - 1) * 10, nextPage * 10 - 1)

      if (error) throw error

      const rows = data || []
      setHasMore(rows.length >= 10)
      setPosts((prev) => append ? [...prev, ...rows.filter((row) => !prev.some((item) => item.id === row.id))] : rows)
    } catch (err) {
      console.error('community posts:', err)
      if (!append) setPosts([])
    } finally {
      if (!append && !silent) setLoadingPosts(false)
    }
  }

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
        supabase
          .from('polls')
          .select('id, question, options, ends_at')
          .eq('is_active', true)
          .or(`ends_at.is.null,ends_at.gt.${nowIso}`)
          .order('created_at', { ascending: false }),
        supabase
          .from('polls')
          .select('id, question, options, ends_at, is_active')
          .eq('is_active', false)
          .order('created_at', { ascending: false })
          .limit(20),
      ])

      if (activeResult.error) throw activeResult.error
      if (historyResult.error) throw historyResult.error

      const nextPolls = activeResult.data || []
      const nextHistory = historyResult.data || []
      setActivePolls(nextPolls)
      setHistoryPolls(nextHistory)

      const nextVotesMap = {}
      await Promise.all(nextPolls.concat(nextHistory).map(async (poll) => {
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

  async function handleSubmitPost() {
    if (!content.trim() || submitting) return
    setSubmitting(true)
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError

      const nextAuthUserId = authData?.user?.id || null
      const postUserId = nextAuthUserId || profile?.id || null
      if (!postUserId) throw new Error('Entre como convidado ou faça login para publicar.')

      let uploadedUrl = null
      if (imageFile) {
        const filePath = `posts/${postUserId}/${Date.now()}_${sanitizeFileName(imageFile.name)}`
        const { error: uploadError } = await supabase.storage.from('community-images').upload(filePath, imageFile, { upsert: false })
        if (uploadError) throw uploadError
        const { data } = supabase.storage.from('community-images').getPublicUrl(filePath)
        uploadedUrl = data?.publicUrl || null
      }

      const payload = {
        content: content.trim(),
        city: city.trim() || null,
        user_id: postUserId,
        image_url: uploadedUrl,
      }

      const { data: insertedPost, error } = await supabase
        .from('community_posts')
        .insert(payload)
        .select('id, content, city, likes, created_at, image_url')
        .single()
      if (error) throw error

      if (insertedPost) setPosts((prev) => [insertedPost, ...prev.filter((item) => item.id !== insertedPost.id)])

      setContent('')
      setCity('')
      setImageFile(null)
      if (imagePreview) URL.revokeObjectURL(imagePreview)
      setImagePreview('')
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (err) {
      console.error('submit community post:', err)
      toast.error(err?.message || 'Não foi possível publicar.')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSubmitStory() {
    if (!storyFile || submittingStory) return
    setSubmittingStory(true)
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError

      const nextAuthUserId = authData?.user?.id || null
      const storyUserId = nextAuthUserId || profile?.id || null
      if (!storyUserId) throw new Error('Entre como convidado ou faça login para postar story.')

      const filePath = `stories/${storyUserId}/${Date.now()}_${sanitizeFileName(storyFile.name)}`
      const { error: uploadError } = await supabase.storage.from('media').upload(filePath, storyFile, {
        contentType: storyFile.type,
        upsert: false,
      })
      if (uploadError) throw uploadError

      const expiresAt = new Date(Date.now() + STORY_DURATION_HOURS * 60 * 60 * 1000).toISOString()
      const { data: insertedStory, error } = await supabase
        .from('stories')
        .insert({
          user_id: storyUserId,
          caption: storyCaption.trim() || null,
          media_path: filePath,
          adult_blur: storyAdultBlur,
          expires_at: expiresAt,
        })
        .select('id, user_id, caption, media_path, adult_blur, created_at, expires_at, is_visible')
        .single()
      if (error) throw error

      const nextStory = {
        ...insertedStory,
        signed_url: await getSignedStoryUrl(insertedStory.media_path),
        profile: {
          id: profile?.id,
          username: profile?.username,
          avatar_color: profile?.avatar_color,
          avatar_url: await resolveAvatarUrl(profile?.avatar_url || null),
        },
      }

      setStories((prev) => [nextStory, ...prev.filter((item) => item.id !== nextStory.id)])
      setStoryComposerOpen(false)
      setStoryCaption('')
      setStoryAdultBlur(false)
      setStoryFile(null)
      if (storyPreview) URL.revokeObjectURL(storyPreview)
      setStoryPreview('')
      if (storyInputRef.current) storyInputRef.current.value = ''
      toast.success('Story publicado por 24h.')
    } catch (err) {
      console.error('submit story:', err)
      toast.error(err?.message || 'Não foi possível publicar o story.')
    } finally {
      setSubmittingStory(false)
    }
  }

  async function handleToggleLike(post) {
    const activeUserId = authUserId || profile?.id || null
    if (!activeUserId) {
      toast.info('Crie uma conta para curtir')
      return
    }

    const isLiked = likedIds.has(post.id)
    try {
      if (isLiked) {
        const { error } = await supabase.from('community_likes').delete().eq('post_id', post.id).eq('user_id', activeUserId)
        if (error) throw error
      } else {
        const { error } = await supabase.from('community_likes').insert({ post_id: post.id, user_id: activeUserId })
        if (error) throw error
      }

      setLikedIds((prev) => {
        const next = new Set(prev)
        if (isLiked) next.delete(post.id)
        else next.add(post.id)
        return next
      })

      setPosts((prev) => prev.map((item) => (
        item.id === post.id
          ? { ...item, likes: Math.max(0, Number(item.likes || 0) + (isLiked ? -1 : 1)) }
          : item
      )))
    } catch (err) {
      console.error('toggle community like:', err)
      toast.error('Não foi possível curtir agora')
    }
  }

  async function handleReport(postId) {
    const activeUserId = authUserId || profile?.id || null
    if (!activeUserId) {
      toast.info('Crie uma conta para denunciar')
      return
    }
    try {
      const { error } = await supabase.from('community_reports').insert({ post_id: postId, user_id: activeUserId })
      if (error) throw error
      toast.success('Denúncia enviada')
    } catch (err) {
      console.error('community report:', err)
      toast.error('Não foi possível denunciar agora')
    }
  }

  async function handleReportStory() {
    const activeUserId = authUserId || profile?.id || null
    if (!activeUserId || !activeStory) {
      toast.info('Crie uma conta para denunciar')
      return
    }
    try {
      const { error } = await supabase.from('story_reports').insert({
        story_id: activeStory.id,
        reporter_id: activeUserId,
        reason: storyReportReason,
      })
      if (error) throw error
      setStoryReportOpen(false)
      toast.success('Denúncia do story enviada')
    } catch (err) {
      console.error('story report:', err)
      if (String(err?.message || '').includes('duplicate') || String(err?.message || '').includes('unique')) {
        toast.info('Você já denunciou esse story')
      } else {
        toast.error('Não foi possível denunciar esse story agora')
      }
    }
  }

  async function handleVote(pollId, optionIndex) {
    const poll = activePolls.find((item) => item.id === pollId)
    if (!poll || !authUserId) return
    try {
      const { error } = await supabase.from('poll_votes').insert({ poll_id: poll.id, user_id: authUserId, option_index: optionIndex })
      if (error) throw error
      setPollVotesMap((prev) => ({
        ...prev,
        [poll.id]: [...(prev[poll.id] || []), { option_index: optionIndex, user_id: authUserId }],
      }))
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
  }

  function handleStoryFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) return

    if (!COMMUNITY_ALLOWED_IMAGE_TYPES.has(file.type)) {
      toast.error('Use JPG, PNG, WEBP ou GIF no story.')
      event.target.value = ''
      return
    }

    if (file.size > STORY_MAX_IMAGE_SIZE) {
      toast.error('O story precisa ter no máximo 8 MB.')
      event.target.value = ''
      return
    }

    if (storyPreview) URL.revokeObjectURL(storyPreview)

    setStoryFile(file)
    setStoryPreview(URL.createObjectURL(file))
  }

  function openStoryById(storyId) {
    const nextIndex = stories.findIndex((item) => item.id === storyId)
    if (nextIndex >= 0) {
      setActiveStoryIndex(nextIndex)
      setStoryReportOpen(false)
      setStoryReportReason('adult_outside_adult_zone')
    }
  }

  function clearStoryDraft() {
    setStoryCaption('')
    setStoryAdultBlur(false)
    setStoryFile(null)
    if (storyPreview) URL.revokeObjectURL(storyPreview)
    setStoryPreview('')
    if (storyInputRef.current) storyInputRef.current.value = ''
  }

  const rankingMax = ranking[0]?.count || 1

  return (
    <div style={{ height: '100%', minHeight: '100%', display: 'flex', flexDirection: 'column', background: '#0a0a0f' }}>
      <div className="px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur" style={{ flexShrink: 0 }}>
        <h2 className="font-display font-bold text-base text-zone-text">Comunidade</h2>
        <p className="text-zone-muted text-xs font-body mt-1">Mural local, stories de 24h, ranking por cidade e enquetes abertas.</p>
      </div>

      <div className="px-4 pt-3 flex gap-2 border-b border-zone-border bg-zone-surface/60" style={{ flexShrink: 0 }}>
        {[
          ['mural', 'Mural'],
          ['ranking', 'Ranking'],
          ['polls', 'Enquetes'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            style={{
              border: 0,
              borderBottom: tab === id ? '2px solid #6c63ff' : '2px solid transparent',
              background: 'transparent',
              color: tab === id ? '#e8e8f0' : '#7a7a9a',
              padding: '10px 4px 9px',
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {tab === 'mural' && (
          <div style={{ display: 'grid', gap: 14 }}>
            <article style={{ border: '1px solid #2a2a3d', borderRadius: 16, background: '#151520', padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12 }}>
                <div>
                  <p style={{ margin: 0, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>Stories da comunidade</p>
                  <p style={{ margin: '4px 0 0', color: '#7a7a9a', fontSize: 12 }}>Somem em 24h. Se for +18, marque com blur e tag.</p>
                </div>
                <button type="button" onClick={() => setStoryComposerOpen((prev) => !prev)} className="btn-ghost text-xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Plus size={14} />
                  {storyComposerOpen ? 'Fechar' : 'Novo story'}
                </button>
              </div>

              <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 2 }}>
                <button
                  type="button"
                  onClick={() => setStoryComposerOpen(true)}
                  style={{
                    minWidth: 82,
                    borderRadius: 18,
                    border: '1px dashed rgba(108,99,255,0.38)',
                    background: 'rgba(108,99,255,0.08)',
                    padding: 10,
                    display: 'grid',
                    gap: 8,
                    justifyItems: 'center',
                    color: '#e8e8f0',
                  }}
                >
                  <div style={{ width: 52, height: 52, borderRadius: 18, border: '1px solid rgba(108,99,255,0.38)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0f1018' }}>
                    <Plus size={18} />
                  </div>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>Seu story</span>
                </button>

                {loadingStories ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#7a7a9a', padding: '0 6px' }}>
                    <div className="w-5 h-5 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                    <span style={{ fontSize: 12 }}>Carregando stories...</span>
                  </div>
                ) : groupedStoryPreview.length === 0 ? (
                  <div style={{ display: 'grid', placeItems: 'center', minHeight: 96, minWidth: 220, color: '#7a7a9a', fontSize: 12 }}>
                    Ainda não há stories ativos.
                  </div>
                ) : groupedStoryPreview.map((story) => (
                  <button
                    key={story.id}
                    type="button"
                    onClick={() => openStoryById(story.id)}
                    style={{ minWidth: 88, border: 0, background: 'transparent', color: '#e8e8f0', display: 'grid', gap: 8, justifyItems: 'center', cursor: 'pointer' }}
                  >
                    <div style={{ position: 'relative', padding: 2, borderRadius: 22, background: story.adult_blur ? 'linear-gradient(135deg, #ff6b6b, #6c63ff)' : 'linear-gradient(135deg, #6c63ff, #00d4aa)' }}>
                      <div style={{ width: 58, height: 58, borderRadius: 20, background: story.profile?.avatar_color || '#6c63ff', overflow: 'hidden', border: '2px solid #0f1018', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontFamily: 'Syne, sans-serif' }}>
                        {story.profile?.avatar_url ? (
                          <img src={story.profile.avatar_url} alt={story.profile.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : avatarInitials(story.profile?.username)}
                      </div>
                      {story.adult_blur && (
                        <span style={{ position: 'absolute', right: -2, bottom: -2, borderRadius: 999, padding: '3px 6px', background: '#2b1116', border: '1px solid rgba(255,107,107,0.35)', color: '#ffb8b8', fontSize: 9, fontWeight: 700 }}>
                          +18
                        </span>
                      )}
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 88 }}>
                        {story.profile?.username || 'story'}
                      </div>
                      <div style={{ fontSize: 10, color: '#7a7a9a' }}>{storyRemaining(story.expires_at)}</div>
                    </div>
                  </button>
                ))}
              </div>

              {storyComposerOpen && (
                <div style={{ marginTop: 14, borderRadius: 16, border: '1px solid rgba(108,99,255,0.2)', background: '#101019', padding: 14, display: 'grid', gap: 12 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div>
                      <p style={{ margin: 0, color: '#f4f4fb', fontWeight: 700 }}>Publicar story</p>
                      <p style={{ margin: '4px 0 0', color: '#7a7a9a', fontSize: 11 }}>Imagem + legenda opcional. Expira em 24h.</p>
                    </div>
                    <button type="button" onClick={() => { setStoryComposerOpen(false); clearStoryDraft() }} style={{ background: 'transparent', border: 0, color: '#7a7a9a', cursor: 'pointer' }}>
                      fechar
                    </button>
                  </div>

                  <input ref={storyInputRef} type="file" accept="image/*" hidden onChange={handleStoryFileChange} />
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <button type="button" onClick={() => storyInputRef.current?.click()} className="btn-ghost" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                      <ImageIcon size={14} />
                      Escolher imagem
                    </button>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#e8e8f0', fontSize: 12 }}>
                      <input type="checkbox" checked={storyAdultBlur} onChange={(event) => setStoryAdultBlur(event.target.checked)} />
                      Marcar como +18 com blur
                    </label>
                  </div>

                  <textarea
                    value={storyCaption}
                    onChange={(event) => setStoryCaption(event.target.value.slice(0, 180))}
                    rows={3}
                    placeholder="Legenda opcional do story..."
                    style={{ width: '100%', resize: 'vertical', border: '1px solid #2a2a3d', borderRadius: 12, background: '#0a0a0f', color: '#e8e8f0', padding: 12, fontFamily: 'DM Sans, sans-serif', fontSize: 13, outline: 'none' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ color: '#7a7a9a', fontSize: 11 }}>{180 - storyCaption.length} caracteres</span>
                    <button type="button" onClick={handleSubmitStory} className="btn-primary text-sm" disabled={!storyFile || submittingStory}>
                      {submittingStory ? 'Publicando...' : 'Publicar story'}
                    </button>
                  </div>

                  {storyPreview && (
                    <div style={{ borderRadius: 14, overflow: 'hidden', border: '1px solid #242436', background: '#0f0f18', position: 'relative' }}>
                      <img src={storyPreview} alt="preview story" style={{ display: 'block', width: '100%', maxHeight: 360, objectFit: 'contain', background: '#0f0f18', filter: storyAdultBlur ? 'blur(18px)' : 'none' }} />
                      {storyAdultBlur && (
                        <div style={{ position: 'absolute', left: 12, top: 12, borderRadius: 999, border: '1px solid rgba(255,107,107,0.35)', background: 'rgba(28,12,16,0.72)', color: '#ffb8b8', padding: '5px 9px', fontSize: 10, fontWeight: 700 }}>
                          +18 com blur
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>

            <article
              style={{
                border: tutorialHighlightComposer ? '1px solid rgba(108,99,255,0.55)' : '1px solid #2a2a3d',
                borderRadius: 16,
                background: tutorialHighlightComposer ? 'rgba(24,24,38,0.98)' : '#151520',
                padding: 14,
                boxShadow: tutorialHighlightComposer ? '0 0 0 1px rgba(108,99,255,0.2), 0 0 24px rgba(108,99,255,0.22)' : 'none',
              }}
            >
              <textarea
                value={content}
                onChange={(event) => setContent(event.target.value.slice(0, 280))}
                placeholder="O que está rolando na sua região?"
                rows={4}
                style={{ width: '100%', resize: 'vertical', border: '1px solid #2a2a3d', borderRadius: 12, background: '#0a0a0f', color: '#e8e8f0', padding: 12, fontFamily: 'DM Sans, sans-serif', fontSize: 13, outline: 'none' }}
              />
              <div style={{ marginTop: 8, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  placeholder="Cidade (opcional)"
                  style={{ flex: '1 1 180px', minHeight: 40, border: '1px solid #2a2a3d', borderRadius: 12, background: '#0a0a0f', color: '#e8e8f0', padding: '0 12px', fontFamily: 'DM Sans, sans-serif', fontSize: 13, outline: 'none' }}
                />
                <span style={{ color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>{280 - content.length}</span>
              </div>
              <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleFileChange} />
                <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-ghost" style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <ImageIcon size={14} />
                  Imagem
                </button>
                <button type="button" onClick={handleSubmitPost} className="btn-primary text-sm" disabled={!content.trim() || submitting}>
                  {submitting ? 'Publicando...' : 'Publicar'}
                </button>
              </div>
              {imagePreview && (
                <div style={{ marginTop: 10, position: 'relative', width: 'fit-content', maxWidth: '100%' }}>
                  <img src={imagePreview} alt="preview" style={{ display: 'block', width: 'auto', maxWidth: '100%', height: 'auto', maxHeight: 160, borderRadius: 10 }} />
                  <button
                    type="button"
                    onClick={() => {
                      setImageFile(null)
                      if (imagePreview) URL.revokeObjectURL(imagePreview)
                      setImagePreview('')
                      if (fileInputRef.current) fileInputRef.current.value = ''
                    }}
                    style={{ position: 'absolute', top: 6, right: 6, border: 0, width: 24, height: 24, borderRadius: 999, background: 'rgba(10,10,15,0.9)', color: '#e8e8f0', cursor: 'pointer' }}
                  >
                    ×
                  </button>
                </div>
              )}
            </article>

            {loadingPosts ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                <p className="text-zone-muted text-sm font-body">Carregando mural...</p>
              </div>
            ) : posts.length === 0 ? (
              <article style={{ border: '1px solid #2a2a3d', borderRadius: 16, background: '#151520', padding: 14 }}>
                <p style={{ margin: 0, color: '#7a7a9a', fontSize: 13 }}>Ainda não há posts visíveis no mural.</p>
              </article>
            ) : posts.map((post) => (
              <article key={post.id} style={{ border: '1px solid #2a2a3d', borderRadius: 16, background: '#151520', padding: 14 }}>
                <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, lineHeight: 1.6, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{post.content}</p>
                {post.city && (
                  <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 999, padding: '4px 8px', background: 'rgba(108,99,255,0.12)', color: '#9f99ff', fontSize: 11, fontWeight: 700 }}>
                    📍 {post.city}
                  </div>
                )}
                {post.image_url && (
                  <div style={{ marginTop: 10, borderRadius: 12, overflow: 'hidden', background: '#0f0f18', border: '1px solid #242436' }}>
                    <img
                      src={post.image_url}
                      alt={post.city || 'post da comunidade'}
                      style={{ display: 'block', width: '100%', maxWidth: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', background: '#0f0f18' }}
                    />
                  </div>
                )}
                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ color: '#7a7a9a', fontSize: 11 }}>{timeAgo(post.created_at)}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button type="button" onClick={() => handleToggleLike(post)} className="btn-ghost text-xs" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <Heart size={13} fill={likedIds.has(post.id) ? '#ff6b6b' : 'none'} color={likedIds.has(post.id) ? '#ff6b6b' : 'currentColor'} />
                      {post.likes || 0}
                    </button>
                    <button type="button" onClick={() => handleReport(post.id)} className="btn-ghost text-xs" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <Flag size={13} />
                      Denunciar
                    </button>
                  </div>
                </div>
              </article>
            ))}

            {hasMore && !loadingPosts && (
              <button type="button" onClick={() => setPage((prev) => prev + 1)} className="btn-ghost">
                Ver mais
              </button>
            )}
          </div>
        )}

        {tab === 'ranking' && (
          <div style={{ display: 'grid', gap: 12 }}>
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
              Bora colocar sua cidade no topo? Selecione uma zona no mapa.
            </p>
          </div>
        )}

        {tab === 'polls' && (
          <div style={{ display: 'grid', gap: 14 }}>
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
                    key={poll.id}
                    poll={poll}
                    votes={pollVotesMap[poll.id] || []}
                    currentUserId={authUserId || profile?.id || null}
                    canVote={Boolean(authUserId || profile?.id)}
                    onVote={handleVote}
                    onNavigateToLogin={onNavigateToLogin}
                  />
                ))}

                <article style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#151520', padding: 14 }}>
                  <button type="button" onClick={() => setShowHistory((prev) => !prev)} style={{ border: 0, background: 'transparent', color: '#e8e8f0', cursor: 'pointer', padding: 0, fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16 }}>
                    Histórico
                  </button>
                  {showHistory && (
                    <div style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                      {historyPolls.length === 0 ? (
                        <article style={{ border: '1px solid #2a2a3d', borderRadius: 14, background: '#101019', padding: 14 }}>
                          <p style={{ margin: 0, color: '#7a7a9a', fontSize: 13 }}>Nenhuma enquete encerrada ainda.</p>
                        </article>
                      ) : historyPolls.map((poll) => (
                        <PollCard
                          key={poll.id}
                          poll={poll}
                          votes={pollVotesMap[poll.id] || []}
                          currentUserId={authUserId || profile?.id || null}
                          canVote={Boolean(authUserId || profile?.id)}
                          onVote={handleVote}
                          onNavigateToLogin={onNavigateToLogin}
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

      <StoryViewer
        story={activeStory}
        canReport={Boolean(authUserId || profile?.id)}
        isRevealed={activeStory ? revealedStoryIds.has(activeStory.id) : false}
        reportReason={storyReportReason}
        reportOpen={storyReportOpen}
        onClose={() => {
          setActiveStoryIndex(-1)
          setStoryReportOpen(false)
        }}
        onReveal={() => {
          if (!activeStory) return
          setRevealedStoryIds((prev) => {
            const next = new Set(prev)
            next.add(activeStory.id)
            return next
          })
        }}
        onPrev={() => setActiveStoryIndex((prev) => (prev <= 0 ? stories.length - 1 : prev - 1))}
        onNext={() => setActiveStoryIndex((prev) => (prev >= stories.length - 1 ? 0 : prev + 1))}
        onOpenReport={() => setStoryReportOpen(true)}
        onCloseReport={() => setStoryReportOpen(false)}
        onReportReasonChange={setStoryReportReason}
        onSubmitReport={handleReportStory}
      />
    </div>
  )
}
