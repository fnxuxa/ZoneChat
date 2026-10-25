import { useEffect, useRef, useState } from 'react'
import { Flag, Heart, Image as ImageIcon, MessageCircle, BadgeCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { compressImageFile } from '../lib/imageCompress'
import { isLikelyNsfw } from '../lib/nsfwCheck'
import PublicProfileModal from './PublicProfileModal.jsx'
import { startVisiblePolling, getCachedSignedUrl } from '../lib/polling'

const COMMUNITY_ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const COMMUNITY_MAX_IMAGE_SIZE = 5 * 1024 * 1024
const POST_COLUMNS = 'id, user_id, content, city, likes, created_at, image_url, is_nsfw'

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

export default function CommunityPage({ profile, onNavigateToLogin, onOpenChat, tutorialHighlightComposer = false }) {
  const [profileViewTarget, setProfileViewTarget] = useState(null)
  const [tab, setTab] = useState('mural')
  const [posts, setPosts] = useState([])
  const [loadingPosts, setLoadingPosts] = useState(true)
  const [page, setPage] = useState(1)
  const [hasMore, setHasMore] = useState(true)
  const [content, setContent] = useState('')
  const [city, setCity] = useState('')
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
  const fileInputRef = useRef(null)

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
  }, [])

  useEffect(() => {
    if (page === 1) return
    fetchPosts(page, true)
  }, [page])

  useEffect(() => {
    const channel = supabase.channel('community_posts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_posts' }, () => {
        fetchPosts(1, false, true)
      })
      .subscribe()

    return () => {
      channel.unsubscribe()
    }
  }, [])

  useEffect(() => {
    return startVisiblePolling(() => {
      fetchPosts(1, false, true)
    }, 3 * 60 * 1000)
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
    return startVisiblePolling(fetchRanking, 5 * 60 * 1000)
  }, [])

  useEffect(() => {
    fetchPolls()
  }, [profile?.id])

  async function hydratePostsWithAuthors(rows) {
    if (!rows.length) return rows

    const authorIds = [...new Set(rows.map((row) => row.user_id).filter(Boolean))]
    if (!authorIds.length) return rows

    const { data: authors, error } = await supabase
      .from('profiles')
      .select('id, username, is_guest, role, avatar_color, avatar_url, is_verified')
      .in('id', authorIds)

    if (error) {
      console.error('community authors:', error)
      return rows
    }
    // resolver avatar_url → signed URL para cada autor; se não tiver avatar_url,
    // cai pra primeira foto aprovada em "Fotos do perfil" em vez de sempre usar iniciais
    const resolvedAuthors = await Promise.all(
      (authors || []).map(async (author) => {
        if (author.avatar_url) {
          const signedUrl = await getCachedSignedUrl(supabase, 'media', author.avatar_url)
          if (signedUrl) return { ...author, avatar_signed_url: signedUrl }
        }

        try {
          const { data: photo } = await supabase
            .from('profile_photos')
            .select('storage_path')
            .eq('user_id', author.id)
            .eq('status', 'approved')
            .order('position', { ascending: true })
            .limit(1)
            .maybeSingle()
          if (!photo?.storage_path) return author
          const signedUrl = await getCachedSignedUrl(supabase, 'media', photo.storage_path)
          return { ...author, avatar_signed_url: signedUrl || null }
        } catch {
          return author
        }
      })
    )

    const authorMap = Object.fromEntries(resolvedAuthors.map((author) => [author.id, author]))
    return rows.map((row) => ({
      ...row,
      author: row.user_id ? authorMap[row.user_id] || null : null,
    }))
  }

  async function fetchPosts(nextPage = 1, append = false, silent = false) {
    if (!append && !silent) setLoadingPosts(true)
    try {
      const runQuery = (cols) => supabase
        .from('community_posts')
        .select(cols)
        .eq('is_visible', true)
        .order('created_at', { ascending: false })
        .range((nextPage - 1) * 10, nextPage * 10 - 1)
      let { data, error } = await runQuery(POST_COLUMNS)
      if (error && String(error.message || '').includes('is_nsfw')) {
        ;({ data, error } = await runQuery('id, user_id, content, city, likes, created_at, image_url'))
      }

      if (error) throw error

      const rows = await hydratePostsWithAuthors(data || [])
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

  async function handleSubmitPost() {
    if (!content.trim() || submitting) return
    setSubmitting(true)
    try {
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError

      const authUserId = authData?.user?.id || null
      const postUserId = authUserId || profile?.id || null
      if (!postUserId) {
        throw new Error('Entre como convidado ou faça login para publicar.')
      }

      let uploadedUrl = null
      if (imageFile) {
        const upImage = await compressImageFile(imageFile)
        const filePath = `posts/${postUserId}/${Date.now()}_${sanitizeFileName(upImage.name)}`
        const { error: uploadError } = await supabase.storage.from('community-images').upload(filePath, upImage, { upsert: false, cacheControl: '31536000' })
        if (uploadError) throw uploadError
        const { data } = supabase.storage.from('community-images').getPublicUrl(filePath)
        uploadedUrl = data?.publicUrl || null
      }

      const payload = {
        content: content.trim(),
        city: city.trim() || null,
        user_id: postUserId,
        image_url: uploadedUrl,
        is_nsfw: Boolean(uploadedUrl && imageNsfw),
      }

      let { data: insertedPost, error } = await supabase
        .from('community_posts')
        .insert(payload)
        .select(POST_COLUMNS)
        .single()
      if (error && String(error.message || '').includes('is_nsfw')) {
        const { is_nsfw: _ignored, ...legacyPayload } = payload
        ;({ data: insertedPost, error } = await supabase
          .from('community_posts')
          .insert(legacyPayload)
          .select('id, user_id, content, city, likes, created_at, image_url')
          .single())
      }
      if (error) throw error

      if (insertedPost) {
        const [hydratedPost] = await hydratePostsWithAuthors([insertedPost])
        setPosts((prev) => [hydratedPost || insertedPost, ...prev.filter((item) => item.id !== insertedPost.id)])
      }

      setContent('')
      setCity('')
      setImageFile(null)
      setImageNsfw(false)
      setNsfwLocked(false)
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

  function handleOpenChatWithAuthor(post) {
    const author = post.author
    if (!author?.id) {
      toast.error('Esse usuário não está mais disponível.')
      return
    }
    const activeUserId = authUserId || profile?.id || null
    if (activeUserId && activeUserId === author.id) {
      toast.info('Esse post é seu')
      return
    }
    if (!onOpenChat) return
    onOpenChat({
      id: author.id,
      username: author.username,
      avatar_color: author.avatar_color,
      avatar_url: author.avatar_url,
      avatar_signed_url: author.avatar_signed_url,
      is_guest: author.is_guest,
    }, 'community_post')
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

  async function submitCommunityReport(postId) {
    const activeUserId = authUserId || profile?.id || null
    if (!activeUserId) {
      toast.info('Crie uma conta para denunciar')
      return
    }

    const targetPost = posts.find((item) => item.id === postId)
    if (targetPost?.user_id && targetPost.user_id === activeUserId) {
      toast.info('Voce nao pode denunciar o proprio post')
      return
    }

    try {
      const { data, error } = await supabase.functions.invoke('submit-community-report', {
        body: { postId },
      })
      if (error) throw error

      setReportedIds((prev) => {
        const next = new Set(prev)
        next.add(postId)
        return next
      })
      toast[data?.alreadyReported ? 'info' : 'success'](data?.alreadyReported ? 'Voce ja denunciou esse post' : 'Denuncia enviada')
    } catch (err) {
      console.error('submit community report:', err)
      toast.error(err?.context?.error || err?.message || 'Nao foi possivel denunciar agora')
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

    if (imagePreview) {
      URL.revokeObjectURL(imagePreview)
    }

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

  return (
    <div style={{ height: '100%', minHeight: '100%', display: 'flex', flexDirection: 'column', background: '#0a0a0f' }}>
      <div className="px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur" style={{ flexShrink: 0 }}>
        <h2 className="font-display font-bold text-base text-zone-text">Comunidade</h2>
        <p className="text-zone-muted text-xs font-body mt-1">Mural local, ranking por cidade e enquetes abertas.</p>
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
                <button type="button" onClick={handleSubmitPost} className="btn-primary text-sm" disabled={!content.trim() || submitting || checkingImage}>
                  {submitting ? 'Publicando...' : checkingImage ? 'Verificando imagem...' : 'Publicar'}
                </button>
              </div>
              {imagePreview && (
                <div style={{ marginTop: 10, position: 'relative', width: 'fit-content', maxWidth: '100%' }}>
                  <img src={imagePreview} alt="preview" style={{ display: 'block', width: 'auto', maxWidth: '100%', height: 'auto', maxHeight: 160, borderRadius: 10, filter: imageNsfw ? 'blur(14px)' : 'none' }} />
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, color: imageNsfw ? '#ff7a7a' : '#7a7a9a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>
                    <input type="checkbox" checked={imageNsfw} disabled={nsfwLocked} onChange={(event) => setImageNsfw(event.target.checked)} />
                    {nsfwLocked ? 'Conteúdo +18 (detectado automaticamente)' : 'Marcar imagem como +18'}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setImageFile(null)
                      setImageNsfw(false)
                      setNsfwLocked(false)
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
                <div style={{ marginBottom: 8, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, cursor: post.author?.id ? 'pointer' : 'default' }} onClick={() => post.author?.id && setProfileViewTarget(post.author)}>
                    <span
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 999,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: post.author?.avatar_signed_url ? '#0a0a0f' : (post.author?.avatar_color || '#6c63ff'),
                        color: '#fff',
                        fontSize: 11,
                        fontWeight: 800,
                        flexShrink: 0,
                        overflow: 'hidden',
                      }}
                    >
                      {post.author?.avatar_signed_url
                        ? <img src={post.author.avatar_signed_url} alt={post.author?.username || 'avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 999 }} />
                        : String(post.author?.username || '?').slice(0, 2).toUpperCase()
                      }
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <p style={{ margin: 0, color: '#f4f4fb', fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 4 }}>
                        {post.author?.username || 'Usuario removido'}
                        {post.author?.is_verified && <BadgeCheck size={13} color="#6c63ff" fill="#6c63ff33" style={{ flexShrink: 0 }} />}
                      </p>
                      <p style={{ margin: 0, color: '#7a7a9a', fontSize: 11 }}>{timeAgo(post.created_at)}</p>
                    </div>
                  </div>
                  {post.city && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 999, padding: '4px 8px', background: 'rgba(108,99,255,0.12)', color: '#9f99ff', fontSize: 11, fontWeight: 700 }}>
                      Cidade: {post.city}
                    </div>
                  )}
                </div>
                <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, lineHeight: 1.6, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'pre-wrap', wordBreak: 'break-word', overflowWrap: 'anywhere' }}>{post.content}</p>
                {false && post.city && (
                  <div style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 999, padding: '4px 8px', background: 'rgba(108,99,255,0.12)', color: '#9f99ff', fontSize: 11, fontWeight: 700 }}>
                    📍 {post.city}
                  </div>
                )}
                {post.image_url && (
                  <div style={{ marginTop: 10, borderRadius: 12, overflow: 'hidden', background: '#0f0f18', border: '1px solid #242436', position: 'relative' }}>
                    <img
                      src={post.image_url}
                      alt={post.city || 'post da comunidade'}
                      style={{ display: 'block', width: '100%', maxWidth: '100%', height: 'auto', maxHeight: 520, objectFit: 'contain', background: '#0f0f18', filter: post.is_nsfw && !revealedIds.has(post.id) ? 'blur(28px)' : 'none', transform: post.is_nsfw && !revealedIds.has(post.id) ? 'scale(1.1)' : 'none' }}
                    />
                    {post.is_nsfw && !revealedIds.has(post.id) && (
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
                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ color: '#7a7a9a', fontSize: 11 }}>{post.author?.is_guest ? 'convidado' : 'conta'}</span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {post.author?.id && post.author.id !== (authUserId || profile?.id) && (
                      <button
                        type="button"
                        onClick={() => handleOpenChatWithAuthor(post)}
                        className="text-xs"
                        style={{
                          display: 'inline-flex', gap: 6, alignItems: 'center',
                          border: '1px solid rgba(108,99,255,0.35)', background: 'rgba(108,99,255,0.14)',
                          color: '#9f99ff', borderRadius: 999, padding: '6px 10px', fontWeight: 700, cursor: 'pointer',
                        }}
                      >
                        <MessageCircle size={13} />
                        Conversar
                      </button>
                    )}
                    <button type="button" onClick={() => handleToggleLike(post)} className="btn-ghost text-xs" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <Heart size={13} fill={likedIds.has(post.id) ? '#ff6b6b' : 'none'} color={likedIds.has(post.id) ? '#ff6b6b' : 'currentColor'} />
                      {post.likes || 0}
                    </button>
                    <button type="button" onClick={() => submitCommunityReport(post.id)} className="btn-ghost text-xs" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                      <Flag size={13} />
                      {reportedIds.has(post.id) ? 'Denunciado' : 'Denunciar'}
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

      {profileViewTarget && (
        <PublicProfileModal
          userId={profileViewTarget.id}
          viewerId={authUserId || profile?.id}
          fallback={profileViewTarget}
          onClose={() => setProfileViewTarget(null)}
          onOpenChat={(person) => { setProfileViewTarget(null); onOpenChat?.(person, 'community_post') }}
        />
      )}
    </div>
  )
}
