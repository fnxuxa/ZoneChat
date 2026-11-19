import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, Send, MapPin, MoreVertical, Image, Mic, X, Play, Pause, Ban, Flag, Star, VolumeX, Check, CheckCheck, BadgeCheck, Gift } from 'lucide-react'
import GiftPicker from './GiftPicker.jsx'
import { getGiftById } from '../lib/giftsCatalog'
import { supabase } from '../lib/supabaseClient'
import { getCachedSignedUrl } from '../lib/polling'
import { compressImageFile } from '../lib/imageCompress'
import { toast } from 'sonner'
import { REPORT_REASONS } from '../lib/reportReasons'
import {
  isConversationFavorited,
  isConversationMuted,
  markConversationEngaged,
  setConversationFavorited,
  setConversationMuted,
} from '../lib/chatPrefs'
import StoryViewer from './StoryViewer.jsx'
import PremiumPassModal from './PremiumPassModal.jsx'
import PublicProfileModal from './PublicProfileModal.jsx'
import {
  applyLikeToStoryGroup,
  applyViewedToStoryGroup,
  getFirstUnseenStoryIndex,
  hideStoryOwner,
  loadVisibleStoriesForOwners,
  markStoryViewed,
  resolveAvatarUrl,
  toggleStoryLike,
} from '../lib/stories'
import { sendPushNotification } from '../lib/pushNotifications'

const MAX_FILE_MB = 20
const ACCEPTED_IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const ACCEPTED_VIDEO = ['video/mp4', 'video/webm', 'video/quicktime']
// Presentes/moedas fora do ar (PLANO.md): zero vendas e risco de "pagar por atencao".
const GIFTS_ENABLED = false

const SYSTEM_TYPES = ['system', 'adult_request', 'adult_response']

function buildPushPreview(senderName, type, content = '') {
  if (type === 'image') return 'enviou uma foto'
  if (type === 'video') return 'enviou um vídeo'
  if (type === 'audio') return 'enviou um áudio'
  if (type === 'gift') {
    try {
      const data = JSON.parse(content || '{}')
      return `mandou um presente ${data.emoji || '🎁'}`
    } catch {
      return 'mandou um presente 🎁'
    }
  }
  const normalized = String(content || '').trim().replace(/\s+/g, ' ')
  return normalized ? normalized.slice(0, 140) : 'Nova mensagem'
}

function isCooldownActive(profile, scopes = []) {
  if (!profile?.cooldown_until) return false
  if (new Date(profile.cooldown_until).getTime() <= Date.now()) return false
  return !profile.cooldown_scope || scopes.includes(profile.cooldown_scope) || profile.cooldown_scope === 'all'
}

function parseSystemContent(content) {
  if (!content) return {}
  try {
    return JSON.parse(content)
  } catch {
    return { text: content }
  }
}

function formatPresence(target, presenceMap = {}) {
  if (target?.id && presenceMap[target.id]) return { label: 'online agora', color: '#00d4aa' }
  if (target?.last_seen_at) {
    const delta = Date.now() - new Date(target.last_seen_at).getTime()
    if (delta <= 4 * 60 * 1000) return { label: 'online agora', color: '#00d4aa' }
    if (delta <= 10 * 60 * 1000) return { label: 'ativo há poucos min', color: '#74c0fc' }
    const minutes = Math.max(1, Math.round(delta / 60000))
    if (minutes < 60) return { label: `visto por último há ${minutes} min`, color: '#7a7a9a' }
    const hours = Math.round(minutes / 60)
    if (hours < 24) return { label: `visto por último há ${hours}h`, color: '#7a7a9a' }
    const date = new Date(target.last_seen_at)
    return {
      label: `visto por último ${date.toLocaleDateString('pt-BR')} ${date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`,
      color: '#7a7a9a'
    }
  }
  if (target?.passedHereToday) return { label: 'passou por aqui hoje', color: '#ffa94d' }
  return { label: 'offline', color: '#7a7a9a' }
}

function getReplyGate(messages, profileId, targetId) {
  const realMessages = (messages || []).filter((msg) => !SYSTEM_TYPES.includes(msg.type))
  const firstReal = realMessages[0]
  const initiatedByMe = !firstReal || firstReal.sender_id === profileId
  const targetHasReplied = realMessages.some((msg) => msg.sender_id === targetId)
  const myMessageCountBeforeReply = realMessages.filter((msg) => msg.sender_id === profileId).length
  return {
    initiatedByMe,
    targetHasReplied,
    myMessageCountBeforeReply,
    canSendMedia: !initiatedByMe || targetHasReplied,
    canSendMoreText: !initiatedByMe || targetHasReplied || myMessageCountBeforeReply < 3,
  }
}

// Signed URLs estaveis e persistidas (ver lib/polling.js) = cache do navegador funciona.
function getSignedUrl(path) {
  return getCachedSignedUrl(supabase, 'media', path)
}

// â”€â”€â”€ Audio player â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function AudioPlayer({ url }) {
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)
  const audioRef = useRef(null)

  function toggle() {
    if (!audioRef.current) return
    if (playing) audioRef.current.pause()
    else audioRef.current.play()
    setPlaying(!playing)
  }

  return (
    <div className="flex items-center gap-2 min-w-[160px]">
      <audio preload="none"
        ref={audioRef}
        src={url}
        onTimeUpdate={() => {
          const a = audioRef.current
          if (a && a.duration) setProgress((a.currentTime / a.duration) * 100)
        }}
        onEnded={() => { setPlaying(false); setProgress(0) }}
      />
      <button onClick={toggle} className="w-8 h-8 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0">
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
      </button>
      <div className="flex-1 h-1 bg-white/20 rounded-full overflow-hidden">
        <div className="h-full bg-white/80 rounded-full transition-all" style={{ width: `${Math.round(progress)}%` }} />
      </div>
    </div>
  )
}


function MediaContent({ msg, blurred = false, onReveal }) {
  const [signedUrl, setSignedUrl] = useState(null)
  const [loadingUrl, setLoadingUrl] = useState(true)

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoadingUrl(true)
      const url = await getSignedUrl(msg.media_url)
      if (!cancelled) { setSignedUrl(url); setLoadingUrl(false) }
    }
    if (msg.media_url) load()
    return () => { cancelled = true }
  }, [msg.media_url])

  if (loadingUrl) {
    return (
      <div className="flex items-center justify-center p-4">
        <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
      </div>
    )
  }

  if (!signedUrl) {
    return <p className="px-4 py-2 text-xs text-white/50">Mídia indisponível</p>
  }

  if (msg.type === 'image') {
    return (
      <div className="relative">
        <img loading="lazy" decoding="async"
          src={signedUrl}
          alt="imagem"
          className={`max-w-full max-h-64 object-cover cursor-pointer block transition-all ${blurred ? 'blur-xl scale-105' : ''}`}
          onClick={() => (blurred ? onReveal?.() : window.open(signedUrl, '_blank'))}
        />
        {blurred && (
          <button
            onClick={onReveal}
            className="absolute inset-0 flex items-center justify-center bg-black/35 text-white text-xs font-body font-medium"
          >
            Toque para desfocar
          </button>
        )}
      </div>
    )
  }

  if (msg.type === 'video') {
    return (
      <div className="relative">
        <video preload="none" playsInline src={signedUrl} controls={!blurred} className={`max-w-full max-h-64 min-w-[200px] min-h-[140px] bg-black block ${blurred ? 'blur-xl scale-105 pointer-events-none' : ''}`} />
        {blurred && (
          <button
            onClick={onReveal}
            className="absolute inset-0 flex items-center justify-center bg-black/35 text-white text-xs font-body font-medium"
          >
            Toque para desfocar
          </button>
        )}
      </div>
    )
  }

  if (msg.type === 'audio') {
    return (
      <div className="px-4 py-2.5">
        {blurred ? (
          <button onClick={onReveal} className="text-xs font-body text-white/85">
            Toque para liberar Áudio
          </button>
        ) : (
          <AudioPlayer url={signedUrl} />
        )}
      </div>
    )
  }

  return null
}


function SystemBubble({ msg, isMe, target, profile, conversationIntent, adultRequestStatus, adultRequestedBy, onAdultResponse }) {
  const data = parseSystemContent(msg.content)
  const requesterName = isMe ? profile.username : target.username
  const responderName = isMe ? profile.username : target.username
  const canRespond = msg.type === 'adult_request'
    && !isMe
    && conversationIntent !== 'adult'
    && adultRequestStatus === 'pending'
    && adultRequestedBy === msg.sender_id

  let title = data.text || 'Aviso do sistema'
  let detail = ''

  if (msg.type === 'adult_request') {
    title = `${requesterName} solicitou chat +18`
    detail = 'Trocar para chat +18? Se não aceitar, conteúdo +18 fora desse modo pode resultar em denúncia, cooldown ou banimento.'
  }
  if (msg.type === 'adult_response') {
    title = data.accepted
      ? 'Chat +18 ativado'
      : `${responderName} recusou o chat +18`
    detail = data.accepted
      ? 'As duas pessoas aceitaram. A conversa agora está marcada como +18.'
      : 'Respeite a recusa. Enviar conteúdo +18 sem consentimento pode resultar em banimento.'
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex justify-center my-3"
    >
      <div className="max-w-[88%] rounded-2xl border border-zone-border bg-zone-card/70 px-4 py-3 text-center shadow-lg">
        <p className="text-zone-text text-xs font-body font-bold">{title}</p>
        {detail && <p className="text-zone-muted text-[11px] font-body leading-relaxed mt-1">{detail}</p>}
        {canRespond && (
          <div className="flex justify-center gap-2 mt-3">
            <button
              onClick={() => onAdultResponse(false)}
              className="h-8 px-4 rounded-lg border border-zone-border bg-zone-surface text-zone-muted text-xs font-body font-bold"
            >
              Não
            </button>
            <button
              onClick={() => onAdultResponse(true)}
              className="h-8 px-4 rounded-lg border border-[#ff4d5e]/40 bg-[#ff4d5e]/18 text-[#ffb8b8] text-xs font-body font-bold"
            >
              Sim
            </button>
          </div>
        )}
      </div>
    </motion.div>
  )
}

function MsgBubble({ msg, isMe, onReport, target, profile, conversationIntent, adultRequestStatus, adultRequestedBy, onAdultResponse, hideIncomingMedia, onRevealMedia, readByTarget = false }) {
  if (SYSTEM_TYPES.includes(msg.type)) {
    return (
      <SystemBubble
        msg={msg}
        isMe={isMe}
        target={target}
        profile={profile}
        conversationIntent={conversationIntent}
        adultRequestStatus={adultRequestStatus}
        adultRequestedBy={adultRequestedBy}
        onAdultResponse={onAdultResponse}
      />
    )
  }

  const time = new Date(msg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const isMedia = msg.type === 'image' || msg.type === 'video' || msg.type === 'audio'
  const bubbleColor = isMe
    ? 'bg-zone-accent text-white rounded-br-md'
    : 'bg-zone-card border border-zone-border text-zone-text rounded-bl-md'

  if (msg.type === 'gift') {
    const data = parseSystemContent(msg.content)
    const gift = getGiftById(data.gift_id)
    return (
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.9 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        className="flex justify-center my-2"
      >
        <div className="flex flex-col items-center gap-1 rounded-2xl border border-[#ffd166]/25 bg-[#ffd166]/[0.07] px-5 py-3">
          <span style={{ fontSize: 34, lineHeight: 1 }}>{data.emoji || gift?.emoji || '🎁'}</span>
          <p className="text-zone-text text-xs font-body font-semibold">
            {isMe ? 'Você mandou' : `${target.username} mandou`} {data.name || gift?.name || 'um presente'}
          </p>
          <p className="text-[#ffd166] text-[10px] font-mono">{data.coins || gift?.priceCoins || ''} moedas</p>
        </div>
      </motion.div>
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className={`flex ${isMe ? 'justify-end' : 'justify-start'} mb-2`}
    >
      {!isMe && onReport && (
        <button
          onClick={() => onReport(msg)}
          className="self-end mb-1 mr-1 text-zone-muted hover:text-zone-amber"
          title="Denunciar mensagem"
        >
          <Flag className="w-3.5 h-3.5" />
        </button>
      )}
      <div className={`max-w-[78%] rounded-2xl overflow-hidden ${bubbleColor}`}>
        {isMedia ? (
          <MediaContent msg={msg} blurred={hideIncomingMedia} onReveal={onRevealMedia} />
        ) : (
          <div className="px-4 py-2.5">
            <p className="text-sm font-body leading-relaxed break-words">{msg.content}</p>
          </div>
        )}
        <div className={`px-3 pb-2 text-[10px] text-right flex items-center justify-end gap-1 ${isMe ? 'text-white/60' : 'text-zone-muted'}`}>
          {time}
          {msg._optimistic ? ' ·' : ''}
          {isMe && !msg._optimistic && (
            readByTarget ? (
              <CheckCheck className="w-3.5 h-3.5 text-zone-accent" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )
          )}
        </div>
      </div>
    </motion.div>
  )
}


function AudioRecorder({ onRecorded, onCancel }) {
  const [seconds, setSeconds] = useState(0)
  const mediaRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)

  useEffect(() => {
    start()
    return () => { clearInterval(timerRef.current) }
  }, [])

  async function start() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mr = new MediaRecorder(stream)
      mediaRef.current = mr
      chunksRef.current = []
      mr.ondataavailable = e => chunksRef.current.push(e.data)
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' })
        stream.getTracks().forEach(t => t.stop())
        onRecorded(blob)
      }
      mr.start()
      timerRef.current = setInterval(() => setSeconds(s => s + 1), 1000)
    } catch {
      toast.error('Permissão de microfone negada')
      onCancel()
    }
  }

  function finish() {
    clearInterval(timerRef.current)
    if (mediaRef.current?.state === 'recording') mediaRef.current.stop()
  }

  function cancel() {
    clearInterval(timerRef.current)
    if (mediaRef.current?.state === 'recording') {
      mediaRef.current.ondataavailable = null
      mediaRef.current.onstop = null
      mediaRef.current.stop()
    }
    onCancel()
  }

  const fmt = s => `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`

  return (
    <div className="flex items-center gap-3 flex-1 bg-zone-coral/10 border border-zone-coral/30 rounded-xl px-3 py-2">
      <div className="w-2 h-2 bg-zone-coral rounded-full animate-pulse flex-shrink-0" />
      <span className="text-zone-coral text-sm font-mono font-medium flex-1">{fmt(seconds)}</span>
      <button onClick={cancel} className="p-1 text-zone-muted hover:text-zone-text">
        <X className="w-4 h-4" />
      </button>
      <button onClick={finish} className="bg-zone-coral text-white rounded-lg px-3 py-1.5 text-xs font-body font-medium">
        Enviar
      </button>
    </div>
  )
}

// â”€â”€â”€ Chat principal â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export default function ChatPage({ profile, target, onBack, presenceMap = {} }) {
  const [messages, setMessages] = useState([])
  const [text, setText] = useState('')
  const [conversationId, setConversationId] = useState(null)
  const [conversationIntent, setConversationIntent] = useState(target.intent || target.zone_mode || 'normal')
  const [adultRequestStatus, setAdultRequestStatus] = useState('none')
  const [adultRequestedBy, setAdultRequestedBy] = useState(null)
  const [adultBusy, setAdultBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [limitPaywall, setLimitPaywall] = useState(false)
  const [recording, setRecording] = useState(false)
  const [showActions, setShowActions] = useState(false)
  const [showGiftPicker, setShowGiftPicker] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reportReason, setReportReason] = useState('minor')
  const [reportMessage, setReportMessage] = useState(null)
  const [blocked, setBlocked] = useState(false)
  const [favorite, setFavorite] = useState(() => isConversationFavorited(profile.id, target.id))
  const [muted, setMuted] = useState(() => isConversationMuted(profile.id, target.id))
  const [revealedMediaIds, setRevealedMediaIds] = useState([])
  const [targetLastSeenAt, setTargetLastSeenAt] = useState(target.last_seen_at || null)
  const [targetAvatarSignedUrl, setTargetAvatarSignedUrl] = useState(target.avatar_signed_url || null)
  const [typingUsers, setTypingUsers] = useState({})
  const [targetStory, setTargetStory] = useState(null)
  const [targetStoryIndex, setTargetStoryIndex] = useState(0)
  const [showStoryViewer, setShowStoryViewer] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const messagesContainerRef = useRef(null)
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const fileRef = useRef(null)
  const channelRef = useRef(null)
  const typingChannelRef = useRef(null)
  const typingTimeoutRef = useRef(null)
  const shouldAutoScrollRef = useRef(true)
  const openedConversationRef = useRef(false)

  useEffect(() => {
    openedConversationRef.current = false
    shouldAutoScrollRef.current = true
    initConversation()
    return () => {
      channelRef.current?.unsubscribe()
      typingChannelRef.current?.unsubscribe()
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    }
  }, [target.id])

  useEffect(() => {
    let cancelled = false

    async function loadTargetStory() {
      try {
        const map = await loadVisibleStoriesForOwners(profile.id, [target.id])
        if (!cancelled) setTargetStory(map[target.id] || null)
      } catch (err) {
        console.error('loadTargetStory:', err)
        if (!cancelled) setTargetStory(null)
      }
    }

    loadTargetStory()
    return () => { cancelled = true }
  }, [profile.id, target.id, messages.length])

  useEffect(() => {
    setFavorite(isConversationFavorited(profile.id, target.id))
    setMuted(isConversationMuted(profile.id, target.id))
    setRevealedMediaIds([])
    setTargetLastSeenAt(target.last_seen_at || null)
    setTargetAvatarSignedUrl(null)
  }, [profile.id, target.id, target.last_seen_at])

  useEffect(() => {
    let cancelled = false

    async function loadTargetAvatar() {
      const nextUrl = await resolveAvatarUrl(target.avatar_url || target.avatar_signed_url || null)
      if (!cancelled) setTargetAvatarSignedUrl(nextUrl)
    }

    loadTargetAvatar()
    return () => { cancelled = true }
  }, [target.avatar_signed_url, target.avatar_url, target.id])

  useEffect(() => {
    if (!bottomRef.current) return
    if (!shouldAutoScrollRef.current && openedConversationRef.current) return

    bottomRef.current.scrollIntoView({
      behavior: openedConversationRef.current ? 'smooth' : 'instant',
      block: 'end',
    })
    openedConversationRef.current = true
  }, [messages, conversationId])

  useEffect(() => {
    if (!conversationId) return
    subscribeTypingPresence(conversationId)
    return () => {
      typingChannelRef.current?.unsubscribe()
      typingChannelRef.current = null
    }
  }, [conversationId, profile.id, target.id])

  async function initConversation() {
    setLoading(true)
    try {
      const userA = profile.id < target.id ? profile.id : target.id
      const userB = profile.id < target.id ? target.id : profile.id

      let { data: conv, error: convError } = await supabase
        .from('conversations')
        .select('id, intent, adult_requested_by, adult_request_status, adult_requested_at, adult_responded_by, adult_responded_at')
        .eq('user_a', userA)
        .eq('user_b', userB)
        .maybeSingle()
      if (convError && String(convError.message || '').includes('adult_')) {
        ;({ data: conv } = await supabase
          .from('conversations')
          .select('id, intent')
          .eq('user_a', userA)
          .eq('user_b', userB)
          .maybeSingle())
      } else if (convError) {
        throw convError
      }

      if (!conv) {
        const { data: newConv, error } = await supabase
          .from('conversations')
          .insert({ user_a: userA, user_b: userB, intent: target.intent || target.zone_mode || 'normal' })
          .select('id, intent')
          .maybeSingle()

        if (error && String(error.message || '').includes('intent')) {
          const { data: fallbackConv, error: fallbackError } = await supabase
            .from('conversations')
            .insert({ user_a: userA, user_b: userB })
            .select('id')
            .maybeSingle()
          if (fallbackError && fallbackError.code !== '23505') throw fallbackError
          if (fallbackConv) conv = { ...fallbackConv, intent: target.intent || target.zone_mode || 'normal' }
        } else {
          if (error && error.code !== '23505') throw error
        }

        if (!conv && !newConv) {
          const { data: existing } = await supabase
            .from('conversations')
            .select('id, intent')
            .eq('user_a', userA)
            .eq('user_b', userB)
            .maybeSingle()
          conv = existing
        } else if (!conv) {
          conv = newConv
        }
      }

      if (!conv) throw new Error('Não foi possível criar a conversa')

      setConversationId(conv.id)
      updateConversationState(conv)
      await loadBlockState()
      const { data: targetProfile } = await supabase.from('profiles').select('last_seen_at, last_active_at').eq('id', target.id).maybeSingle()
      const seen = [targetProfile?.last_active_at, targetProfile?.last_seen_at].filter(Boolean).sort().pop()
      if (seen) setTargetLastSeenAt(seen)
      await loadMessages(conv.id)
      await markAllRead(conv.id)
      subscribeRealtime(conv.id)
    } catch (err) {
      console.error('initConversation error:', err)
      toast.error('Erro ao abrir conversa')
    } finally {
      setLoading(false)
    }
  }

  function updateConversationState(conv) {
    setConversationIntent(conv.intent || target.intent || target.zone_mode || 'normal')
    setAdultRequestStatus(conv.adult_request_status || 'none')
    setAdultRequestedBy(conv.adult_requested_by || null)
  }

  async function loadBlockState() {
    try {
      const { data } = await supabase
        .from('blocks')
        .select('id')
        .eq('blocker_id', profile.id)
        .eq('blocked_id', target.id)
        .maybeSingle()
      setBlocked(Boolean(data))
    } catch {
      setBlocked(false)
    }
  }

  async function blockUser() {
    try {
      const { error } = await supabase.from('blocks').upsert({
        blocker_id: profile.id,
        blocked_id: target.id,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'blocker_id,blocked_id' })
      if (error) throw error
      setBlocked(true)
      setShowActions(false)
      toast.success(`${target.username} bloqueado`)
    } catch (err) {
      console.error('blockUser:', err)
      toast.error('Não foi possível bloquear. Rode o SQL de moderação.')
    }
  }

  function toggleFavorite() {
    const next = !favorite
    setConversationFavorited(profile.id, target.id, next)
    setFavorite(next)
    toast.success(next ? 'Conversa favoritada' : 'Favorito removido')
    setShowActions(false)
  }

  function toggleMuted() {
    const next = !muted
    setConversationMuted(profile.id, target.id, next)
    setMuted(next)
    toast.success(next ? 'Conversa silenciada' : 'Silêncio removido')
    setShowActions(false)
  }

  async function reportConversation() {
    try {
      const { error } = await supabase.from('reports').insert({
        reporter_id: profile.id,
        reported_user_id: reportMessage?.sender_id || target.id,
        conversation_id: conversationId,
        message_id: reportMessage?.id || null,
        reason: reportReason,
        status: 'open',
      })
      if (error) throw error
      setShowReport(false)
      setReportMessage(null)
      setShowActions(false)
      toast.success('Denúncia enviada')
    } catch (err) {
      console.error('reportConversation:', err)
      toast.error('Não foi possível denunciar. Rode o SQL de moderação.')
    }
  }

  async function loadMessages(convId) {
  const { data } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', convId)
    .order('created_at', { ascending: false })
    .limit(100)
  if (data) setMessages([...data].reverse())
}

  async function markAllRead(convId) {
    const { data: unread } = await supabase
      .from('messages')
      .select('id, read_by')
      .eq('conversation_id', convId)
      .neq('sender_id', profile.id)
    if (!unread?.length) return
    const unreadIds = unread
      .filter(m => !m.read_by?.includes(profile.id))
      .map(m => m.id)
    if (!unreadIds.length) return
    setMessages(prev => prev.map((msg) => (
      unreadIds.includes(msg.id)
        ? { ...msg, read_by: [...(msg.read_by || []), profile.id] }
        : msg
    )))
    await Promise.all(
      unread
        .filter(m => !m.read_by?.includes(profile.id))
        .map(m => supabase.from('messages')
          .update({ read_by: [...(m.read_by || []), profile.id] })
          .eq('id', m.id))
    )
  }

  function subscribeRealtime(convId) {
    channelRef.current = supabase
      .channel(`chat:${convId}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'conversations',
        filter: `id=eq.${convId}`,
      }, (payload) => {
        updateConversationState(payload.new)
      })
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${convId}`,
      }, async (payload) => {
        const newMsg = payload.new
        setMessages(prev => {
          const filtered = prev.filter(m =>
            !(m._optimistic && m.content === newMsg.content && m.sender_id === newMsg.sender_id)
          )
          if (filtered.find(m => m.id === newMsg.id)) return filtered
          return [...filtered, newMsg]
        })
        if (newMsg.type === 'adult_response') {
          const data = parseSystemContent(newMsg.content)
          if (data.accepted) {
            setConversationIntent('adult')
            setAdultRequestStatus('accepted')
          } else {
            setAdultRequestStatus('declined')
          }
        }
        if (newMsg.type === 'adult_request') {
          setAdultRequestStatus('pending')
          setAdultRequestedBy(newMsg.sender_id)
        }
        if (newMsg.sender_id !== profile.id) {
          setTargetLastSeenAt(new Date().toISOString())
          await supabase.from('messages')
            .update({ read_by: Array.from(new Set([...(newMsg.read_by || []), profile.id])) })
            .eq('id', newMsg.id)
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'messages',
        filter: `conversation_id=eq.${convId}`,
      }, (payload) => {
        const updatedMsg = payload.new
        setMessages(prev => prev.map((msg) => (
          msg.id === updatedMsg.id ? { ...msg, ...updatedMsg } : msg
        )))
      })
      .subscribe()
  }

  async function insertSystemMessage(type, data) {
    const { error } = await supabase.from('messages').insert({
      conversation_id: conversationId,
      sender_id: profile.id,
      content: JSON.stringify(data),
      type,
    })
    if (error) throw error
  }

  async function requestAdultChat() {
    if (!conversationId || adultBusy) return
    if (conversationIntent === 'adult') {
      toast.info('Chat +18 já está ativo.')
      return
    }
    if (adultRequestStatus === 'pending') {
      toast.info(adultRequestedBy === profile.id ? 'Você já solicitou chat +18.' : 'Responda a  solicitação no chat.')
      return
    }

    setAdultBusy(true)
    try {
      const { error } = await supabase
        .from('conversations')
        .update({
          adult_requested_by: profile.id,
          adult_requested_at: new Date().toISOString(),
          adult_request_status: 'pending',
          adult_responded_by: null,
          adult_responded_at: null,
        })
        .eq('id', conversationId)
      if (error) throw error
      setAdultRequestStatus('pending')
      setAdultRequestedBy(profile.id)
      await insertSystemMessage('adult_request', {
        requested_by: profile.id,
        status: 'pending',
      })
      toast.success('Solicitação +18 enviada')
    } catch (err) {
      console.error('requestAdultChat:', err)
      toast.error('Não foi possível solicitar chat +18. Rode o SQL de consentimento +18.')
    } finally {
      setAdultBusy(false)
    }
  }

  async function answerAdultRequest(accepted) {
    if (!conversationId || adultBusy || adultRequestedBy === profile.id) return
    setAdultBusy(true)
    try {
      const updates = {
        adult_request_status: accepted ? 'accepted' : 'declined',
        adult_responded_by: profile.id,
        adult_responded_at: new Date().toISOString(),
      }
      if (accepted) updates.intent = 'adult'

      const { error } = await supabase
        .from('conversations')
        .update(updates)
        .eq('id', conversationId)
      if (error) throw error

      setAdultRequestStatus(accepted ? 'accepted' : 'declined')
      if (accepted) setConversationIntent('adult')

      await insertSystemMessage('adult_response', {
        accepted,
        requested_by: adultRequestedBy,
        responded_by: profile.id,
      })
      toast.success(accepted ? 'Chat +18 ativado' : 'Chat +18 recusado')
    } catch (err) {
      console.error('answerAdultRequest:', err)
      toast.error('Não foi possí­vel responder a solicitação+18.')
    } finally {
      setAdultBusy(false)
    }
  }


  function subscribeTypingPresence(convId) {
  typingChannelRef.current?.unsubscribe()
  const channel = supabase
    .channel(`typing:${convId}`, {
      config: { presence: { key: profile.id } },
    })
    .on('presence', { event: 'sync' }, () => {
  const state = channel.presenceState() || {}
  const nextTyping = {}
  Object.entries(state).forEach(([userId, entries]) => {
    if (String(userId) === String(profile.id)) return
    const latest = Array.isArray(entries) ? entries[entries.length - 1] : null
    if (!latest?.typing) return
    const typedAt = latest.at ? new Date(latest.at).getTime() : 0
    const isStale = Date.now() - typedAt > 5000
    if (!isStale) nextTyping[userId] = true
  })
  setTypingUsers(nextTyping)
})
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({
          user_id: profile.id,
          typing: false,
          at: new Date().toISOString(),
        })
      }
    })
  typingChannelRef.current = channel
}
  async function setTypingState(isTyping) {
    try {
      if (!typingChannelRef.current) return
      if (typingChannelRef.current.state !== 'joined') return
      await typingChannelRef.current.track({
        user_id: profile.id,
        typing: isTyping,
        at: new Date().toISOString(),
      })
    } catch {
      // ignore typing presence errors
    }
  }

  function handleTypingChange(value) {
    setText(value)
    if (!conversationId) return
    setTypingState(Boolean(value.trim()))
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => {
      setTypingState(false)
    }, 1800)
  }

  function handleMessagesScroll() {
    const container = messagesContainerRef.current
    if (!container) return
    shouldAutoScrollRef.current = container.scrollTop + container.clientHeight >= container.scrollHeight - 100
  }

  async function sendText(e) {
    e.preventDefault()
    const content = text.trim()
    if (blocked) { toast.info('Usuário bloqueado'); return }
    if (isCooldownActive(profile, ['chat']) || (conversationIntent === 'adult' && isCooldownActive(profile, ['adult']))) {
      toast.error(`Você está em cooldown: ${profile.cooldown_reason || 'envio temporariamente bloqueado'}`)
      return
    }
    if (!replyGate.canSendMoreText) {
      toast.info('Você pode enviar até 3 mensagens antes da outra pessoa responder.')
      return
    }
    if (!content || !conversationId) return
    setText('')
    setTypingState(false)
    markConversationEngaged(profile.id, target.id)
    const opt = {
      id: `opt-${Date.now()}`, _optimistic: true,
      conversation_id: conversationId, sender_id: profile.id,
      content, type: 'text', created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, opt])
    const { error } = await supabase.from('messages').insert({
      conversation_id: conversationId, sender_id: profile.id, content, type: 'text',
    })
    if (error) {
      setMessages(prev => prev.filter(m => m.id !== opt.id))
      if (String(error.message || '').includes('daily_new_chat_limit')) {
        setText(content)
        setLimitPaywall(true)
      } else {
        toast.error('Erro ao enviar')
      }
    } else {
      sendPushNotification({
        recipientIds: [target.id],
        title: profile.username || 'Alguém',
        body: buildPushPreview(profile.username || 'Alguém', 'text', content),
        tag: `zonechat-conversation-${conversationId}`,
        url: '/?tab=messages',
        kind: 'direct_message',
        senderId: profile.id,
        conversationId,
      }).catch(() => {})
    }
    inputRef.current?.focus()
  }

  async function sendMedia(file) {
    if (!conversationId) return
    if (blocked) { toast.info('Usuário bloqueado'); return }
    if (isCooldownActive(profile, ['chat']) || (conversationIntent === 'adult' && isCooldownActive(profile, ['adult']))) {
      toast.error(`Você está em cooldown: ${profile.cooldown_reason || 'envio temporariamente bloqueado'}`)
      return
    }
    if (!replyGate.canSendMedia) {
      toast.info('Você só pode enviar fotos, vídeos ou áudios depois que a outra pessoa responder.')
      return
    }
    if (file.size / 1024 / 1024 > MAX_FILE_MB) { toast.error(`Máx ${MAX_FILE_MB}MB`); return }
    const isImage = ACCEPTED_IMAGE.includes(file.type)
    const isVideo = ACCEPTED_VIDEO.includes(file.type)
    const isAudio = file.type.startsWith('audio/')
    if (!isImage && !isVideo && !isAudio) { toast.error('Tipo não suportado'); return }
    if (profile.is_guest && conversationIntent === 'adult' && (isImage || isVideo)) {
      toast.info('Convidados não enviam fotos ou vídeos no +18. Crie sua conta no Perfil para liberar.')
      return
    }

    setUploading(true)
    try {
      markConversationEngaged(profile.id, target.id)
      if (isImage) file = await compressImageFile(file)
      const ext = file.name?.split('.').pop() || 'webm'

      const storagePath = `chats/${conversationId}/${Date.now()}.${ext}`

      const { error: upErr } = await supabase.storage
        .from('media')
        .upload(storagePath, file, { contentType: file.type, cacheControl: '31536000' })
      if (upErr) throw upErr

      const type = isImage ? 'image' : isVideo ? 'video' : 'audio'

      
      const { error: insertError } = await supabase.from('messages').insert({
        conversation_id: conversationId,
        sender_id: profile.id,
        content: '',
        type,
        media_url: storagePath, // path relativo, ex: "chats/uuid/123.jpg"
      })
      if (insertError) throw insertError

      sendPushNotification({
        recipientIds: [target.id],
        title: profile.username || 'Alguém',
        body: buildPushPreview(profile.username || 'Alguém', type),
        tag: `zonechat-conversation-${conversationId}`,
        url: '/?tab=messages',
        kind: 'direct_message',
        senderId: profile.id,
        conversationId,
      }).catch(() => {})
    } catch (err) {
      console.error('sendMedia error:', err)
      toast.error('Erro ao enviar arquivo: ' + (err.message || ''))
    } finally {
      setUploading(false)
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (file) sendMedia(file)
    e.target.value = ''
  }

  async function handleAudioRecorded(blob) {
    setRecording(false)
    await sendMedia(new File([blob], `audio_${Date.now()}.webm`, { type: 'audio/webm' }))
  }

  const initials = target.username?.slice(0, 2).toUpperCase() || '??'
  const adultActive = conversationIntent === 'adult'
  const adultPendingByMe = adultRequestStatus === 'pending' && adultRequestedBy === profile.id
  const targetState = formatPresence({ ...target, last_seen_at: targetLastSeenAt }, presenceMap)
  const replyGate = getReplyGate(messages, profile.id, target.id)
  const targetTyping = Boolean(typingUsers[target.id])
  const targetStoryRingStyle = targetStory
    ? {
        padding: 3,
        borderRadius: 999,
        background: targetStory.has_unseen
          ? 'linear-gradient(135deg, #00b8ff, #6c63ff, #00d4aa)'
          : 'linear-gradient(135deg, rgba(0,184,255,0.45), rgba(108,99,255,0.38))',
        boxShadow: targetStory.has_unseen ? '0 0 0 1px rgba(0,184,255,0.4), 0 0 18px rgba(0,184,255,0.36)' : '0 0 0 1px rgba(0,184,255,0.18)',
      }
    : null

  return (
    <div className="h-[100dvh] w-full flex flex-col bg-zone-bg relative overflow-hidden" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur flex-shrink-0">
        <button onClick={onBack} className="p-1.5 text-zone-muted hover:text-zone-text transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div className="relative flex-shrink-0">
          <div
            onClick={async () => {
              if (!targetStory) { setShowProfileModal(true); return }
              const nextIndex = getFirstUnseenStoryIndex(targetStory)
              const story = targetStory.items[nextIndex]
              setTargetStoryIndex(nextIndex)
              setShowStoryViewer(true)
              if (!story?.has_viewed) {
                try {
                  await markStoryViewed(story.id, profile.id)
                  setTargetStory((prev) => (prev ? applyViewedToStoryGroup(prev, story.id) : prev))
                } catch (err) {
                  console.error('openTargetStory:', err)
                }
              }
            }}
            className="cursor-pointer"
            style={targetStoryRingStyle || { background: 'transparent', borderRadius: 999, padding: 0 }}
          >
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-display font-bold text-white"
              style={{ background: targetAvatarSignedUrl ? '#0a0a0f' : (target.avatar_color || '#6c63ff') }}
            >
              {targetAvatarSignedUrl ? (
                <img loading="lazy" decoding="async" src={targetAvatarSignedUrl} alt={target.username} className="w-full h-full object-cover rounded-full" />
              ) : initials}
            </div>
          </div>
          <div
            className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-zone-bg online-dot"
            style={{ background: targetState.color }}
          />
        </div>
        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => setShowProfileModal(true)}>
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="text-zone-text text-sm font-body font-medium truncate">{target.username}</p>
            {target.is_verified && <BadgeCheck className="w-3.5 h-3.5 text-[#6c63ff] flex-shrink-0" fill="#6c63ff33" />}
            {conversationIntent === 'adult' && (
              <span className="text-[9px] font-body font-bold text-[#ffb8b8] bg-[#ff4d5e]/15 border border-[#ff4d5e]/30 rounded-full px-1.5 py-0.5 flex-shrink-0">+18</span>
            )}
          </div>
          <p className="text-[10px] font-body flex items-center gap-1" style={{ color: targetTyping ? '#00d4aa' : targetState.color }}>
            <MapPin className="w-3 h-3" /> {targetTyping ? 'digitando...' : `${targetState.label} · msgs por 48h`}
          </p>
        </div>
        <button
          onClick={requestAdultChat}
          disabled={adultBusy || adultActive || adultPendingByMe}
          className="hidden sm:flex items-center gap-2 rounded-full border px-3 py-1.5 transition-all disabled:cursor-default"
          style={{
            borderColor: adultActive ? 'rgba(255,77,94,0.45)' : adultPendingByMe ? 'rgba(255,169,77,0.36)' : 'rgba(122,122,154,0.28)',
            background: adultActive ? 'rgba(255,77,94,0.16)' : adultPendingByMe ? 'rgba(255,169,77,0.12)' : 'rgba(26,26,38,0.7)',
            color: adultActive ? '#ffb8b8' : adultPendingByMe ? '#ffc078' : '#aaaabe',
          }}
          title={adultActive ? 'Chat +18 ativo' : adultPendingByMe ? 'Solicitação +18 enviada' : 'Solicitar chat +18'}
        >
          <span className="text-[11px] font-body font-bold whitespace-nowrap">Chat +18</span>
          <span
            className="relative block h-4 w-7 rounded-full transition-colors"
            style={{ background: adultActive ? '#ff4d5e' : adultPendingByMe ? '#ffa94d' : '#3a3a4d' }}
          >
            <span
              className="absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all"
              style={{ left: (adultActive || adultPendingByMe) ? 13 : 2 }}
            />
          </span>
        </button>
        <button
          onClick={requestAdultChat}
          disabled={adultBusy || adultActive || adultPendingByMe}
          className="sm:hidden rounded-full border px-2 py-1 text-[10px] font-body font-bold whitespace-nowrap disabled:cursor-default"
          style={{
            borderColor: adultActive ? 'rgba(255,77,94,0.45)' : adultPendingByMe ? 'rgba(255,169,77,0.36)' : 'rgba(122,122,154,0.28)',
            background: adultActive ? 'rgba(255,77,94,0.16)' : adultPendingByMe ? 'rgba(255,169,77,0.12)' : 'rgba(26,26,38,0.7)',
            color: adultActive ? '#ffb8b8' : adultPendingByMe ? '#ffc078' : '#aaaabe',
          }}
        >
          Chat +18
        </button>
        <button onClick={() => setShowActions(v => !v)} className="p-2 text-zone-muted hover:text-zone-text">
          <MoreVertical className="w-4 h-4" />
        </button>
      </div>

      <AnimatePresence>
        {showActions && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute right-3 top-14 z-50 w-56 bg-zone-card border border-zone-border rounded-2xl p-2 shadow-2xl"
          >
            <button
              onClick={toggleFavorite}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-zone-text hover:bg-zone-surface text-sm font-body"
            >
              <Star className={`w-4 h-4 ${favorite ? 'text-[#ffd166] fill-[#ffd166]' : 'text-zone-amber'}`} />
              {favorite ? 'Remover favorito' : 'Favoritar conversa'}
            </button>
            <button
              onClick={toggleMuted}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-zone-text hover:bg-zone-surface text-sm font-body"
            >
              <VolumeX className="w-4 h-4 text-zone-muted" />
              {muted ? 'Reativar notificações' : 'Silenciar notificações'}
            </button>
            <button
              onClick={blockUser}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-zone-text hover:bg-zone-surface text-sm font-body"
            >
              <Ban className="w-4 h-4 text-zone-coral" />
              Bloquear usuário
            </button>
            <button
              onClick={() => { setShowActions(false); setReportMessage(null); setShowReport(true) }}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-zone-text hover:bg-zone-surface text-sm font-body"
            >
              <Flag className="w-4 h-4 text-zone-amber" />
              Denunciar conversa
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {!replyGate.targetHasReplied && replyGate.initiatedByMe && (
        <div className="px-4 py-2 border-b border-zone-border bg-zone-surface/60 flex-shrink-0">
          <p className="text-zone-muted text-[11px] font-body">
            Até a outra pessoa responder, você pode enviar {Math.max(0, 3 - replyGate.myMessageCountBeforeReply)} mensagem(ns) de texto e mídia fica bloqueada.
          </p>
        </div>
      )}

      <AnimatePresence>
        {showReport && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-[80] bg-black/60 flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 16, scale: 0.98 }}
              className="w-full max-w-sm bg-zone-card border border-zone-border rounded-2xl p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-zone-text font-body font-bold text-sm">
                    {reportMessage ? 'Denunciar mensagem' : 'Denunciar conversa'}
                  </p>
                  <p className="text-zone-muted font-body text-xs mt-1">Escolha o motivo para ajudar a moderação.</p>
                </div>
                <button onClick={() => { setShowReport(false); setReportMessage(null) }} className="text-zone-muted hover:text-zone-text">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-4 space-y-2">
                {REPORT_REASONS.map(reason => (
                  <label key={reason.value} className="flex items-center gap-2 rounded-xl border border-zone-border bg-zone-surface px-3 py-2 text-zone-text text-sm font-body">
                    <input
                      type="radio"
                      name="report-reason"
                      value={reason.value}
                      checked={reportReason === reason.value}
                      onChange={() => setReportReason(reason.value)}
                    />
                    {reason.label}
                  </label>
                ))}
              </div>
              <div className="flex gap-2 mt-4">
                <button onClick={() => { setShowReport(false); setReportMessage(null) }} className="btn-ghost flex-1">Cancelar</button>
                <button onClick={reportConversation} className="btn-primary flex-1">Enviar</button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mensagens */}
      <div
        ref={messagesContainerRef}
        onScroll={handleMessagesScroll}
        className="flex-1 overflow-y-auto px-4 py-4 min-h-0"
      >
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-6 h-6 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center text-xl font-display font-bold text-white"
              style={{ background: targetAvatarSignedUrl ? '#0a0a0f' : (target.avatar_color || '#6c63ff') }}
            >
              {targetAvatarSignedUrl ? (
                <img loading="lazy" decoding="async" src={targetAvatarSignedUrl} alt={target.username} className="w-full h-full object-cover rounded-full" />
              ) : initials}
            </div>
            <p className="text-zone-text text-sm font-body font-medium flex items-center gap-1">
              {target.username}
              {target.is_verified && <BadgeCheck className="w-3.5 h-3.5 text-[#6c63ff]" fill="#6c63ff33" />}
            </p>
            <p className="text-zone-muted text-xs font-body">Mande uma mensagem, foto ou áudio!</p>
          </div>
        ) : (
          <>
            {messages.map(msg => (
              <MsgBubble
                key={msg.id}
                msg={msg}
                isMe={msg.sender_id === profile.id}
                target={target}
                profile={profile}
                conversationIntent={conversationIntent}
                adultRequestStatus={adultRequestStatus}
                adultRequestedBy={adultRequestedBy}
                onAdultResponse={answerAdultRequest}
                hideIncomingMedia={msg.sender_id !== profile.id && (msg.type === 'image' || msg.type === 'video' || msg.type === 'audio') && !revealedMediaIds.includes(msg.id)}
                onRevealMedia={() => {
                  setRevealedMediaIds((prev) => prev.includes(msg.id) ? prev : [...prev, msg.id])
                }}
                readByTarget={msg.sender_id === profile.id && Array.isArray(msg.read_by) && msg.read_by.includes(target.id)}
                onReport={(message) => {
                  setReportMessage(message)
                  setShowReport(true)
                }}
              />
            ))}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Upload progress */}
      <AnimatePresence>
        {uploading && (
          <motion.div
            initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }}
            className="px-4 py-2 bg-zone-surface border-t border-zone-border flex items-center gap-2 flex-shrink-0"
          >
            <div className="w-4 h-4 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-zone-muted text-xs font-body">Enviando arquivo...</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input */}
      <div
        className="flex items-center gap-2 px-4 py-3 border-t border-zone-border bg-zone-bg flex-shrink-0"
        style={{ paddingBottom: 'max(12px, env(safe-area-inset-bottom))' }}
      >
        {blocked ? (
          <div className="w-full rounded-xl bg-zone-coral/10 border border-zone-coral/20 px-3 py-2 text-zone-coral text-xs font-body text-center">
            Usuário bloqueado. Você não pode enviar novas mensagens.
          </div>
        ) : recording ? (
          <AudioRecorder onRecorded={handleAudioRecorded} onCancel={() => setRecording(false)} />
        ) : (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="image/*,video/mp4,video/webm,video/quicktime"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="p-2 text-zone-muted hover:text-zone-accent transition-colors flex-shrink-0"
              title="Foto ou vídeo"
            >
              <Image className="w-5 h-5" />
            </button>
            <button
              onClick={() => setRecording(true)}
              disabled={uploading}
              className="p-2 text-zone-muted hover:text-zone-accent transition-colors flex-shrink-0"
              title="Gravar áudio"
            >
              <Mic className="w-5 h-5" />
            </button>
            {GIFTS_ENABLED && (
            <button
              onClick={() => setShowGiftPicker(true)}
              disabled={uploading || !conversationId}
              className="p-2 text-zone-muted hover:text-[#ffd166] transition-colors flex-shrink-0"
              title="Mandar presente"
            >
              <Gift className="w-5 h-5" />
            </button>
            )}
            <form onSubmit={sendText} className="flex items-center gap-2 flex-1">
              <input
                ref={inputRef}
                type="text"
                value={text}
                onChange={e => handleTypingChange(e.target.value)}
                placeholder="Mensagem..."
                maxLength={500}
                className="input-field flex-1"
                autoComplete="off"
              />
              <button
                type="submit"
                disabled={!text.trim() || uploading}
                className="w-10 h-10 bg-zone-accent hover:bg-zone-accent/80 disabled:opacity-30 rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95 flex-shrink-0"
              >
                <Send className="w-4 h-4 text-white" />
              </button>
            </form>
          </>
        )}
      </div>

      {showProfileModal && (
        <PublicProfileModal
          userId={target.id}
          viewerId={profile.id}
          fallback={target}
          presenceMap={presenceMap}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {showGiftPicker && conversationId && (
        <GiftPicker
          profile={profile}
          conversationId={conversationId}
          receiverId={target.id}
          onSent={() => setShowGiftPicker(false)}
          onClose={() => setShowGiftPicker(false)}
        />
      )}

      {showStoryViewer && targetStory && (
        <StoryViewer
          stories={targetStory.items}
          initialIndex={targetStoryIndex}
          canHide
          onClose={() => setShowStoryViewer(false)}
          onStoryChange={async (story, index) => {
            setTargetStoryIndex(index)
            if (!story?.has_viewed) {
              try {
                await markStoryViewed(story.id, profile.id)
                setTargetStory((prev) => (prev ? applyViewedToStoryGroup(prev, story.id) : prev))
              } catch (err) {
                console.error('markStoryViewed:', err)
              }
            }
          }}
          onToggleLike={async (story) => {
            const nextLiked = await toggleStoryLike(story.id, profile.id, story.liked)
            setTargetStory((prev) => (prev ? applyLikeToStoryGroup(prev, story.id, nextLiked) : prev))
          }}
          onHideOwner={async () => {
            await hideStoryOwner(profile.id, target.id)
            setTargetStory(null)
            setShowStoryViewer(false)
          }}
          onReport={async (story, reason) => {
            let { error } = await supabase.from('reports').insert({
              reporter_id: profile.id,
              reported_user_id: target.id,
              reason,
              target_type: 'story',
              staff_note: `story:${story.id}`,
            })
            if (error && String(error.message || '').includes('target_type')) {
              ;({ error } = await supabase.from('reports').insert({
                reporter_id: profile.id,
                reported_user_id: target.id,
                reason,
              }))
            }
            if (error) throw error
            toast.success('Denúncia enviada')
          }}
        />
      )}

      {limitPaywall && (
        <PremiumPassModal
          profile={profile}
          reason="Você usou as 5 conversas novas grátis de hoje. Com o Passe você chama quantas pessoas quiser."
          onClose={() => setLimitPaywall(false)}
        />
      )}
    </div>
  )
}
