import { useState, useEffect, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ArrowLeft, Send, Users, Crown, Image, Mic, X, Trash2, Play, Pause, Search, MessageCircle, Flag, Camera, Pin, Lock, Check, Clock } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { compressImageFile } from '../lib/imageCompress'
import { toast } from 'sonner'
import { REPORT_REASONS } from '../lib/reportReasons'
import { sendPushNotification } from '../lib/pushNotifications'

const GROUP_SCALE_COLORS = {
  bairro: '#00d4aa', cidade: '#6c63ff', estado: '#ffa94d',
  país: '#ff6b6b', continente: '#f06595', mundo: '#888780', unknown: '#7a7a9a',
}
const MAX_FILE_MB = 20
const TOPIC_LABELS = {
  geral: 'Geral',
  eventos: 'Eventos',
  amizade: 'Amizade',
  ajuda: 'Ajuda',
  compra_venda: 'Compra/venda',
  adulto: '+18',
}
const ACCEPTED_IMAGE = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const ACCEPTED_VIDEO = ['video/mp4', 'video/webm', 'video/quicktime']
const SIGNED_URL_TTL = 3600
const signedUrlCache = new Map()

function buildGroupPushPreview(senderName, type, content = '') {
  if (type === 'image') return 'enviou uma foto no grupo'
  if (type === 'video') return 'enviou um vídeo no grupo'
  if (type === 'audio') return 'enviou um áudio no grupo'
  const normalized = String(content || '').trim().replace(/\s+/g, ' ')
  return normalized ? normalized.slice(0, 140) : 'Nova mensagem no grupo'
}

async function touchGroupActivity(groupId) {
  try {
    await supabase
      .from('region_groups')
      .update({ last_activity_at: new Date().toISOString() })
      .eq('id', groupId)
  } catch {
    // Older schemas may not have last_activity_at yet.
  }
}

async function getSignedUrl(path) {
  if (!path) return null
  let storagePath = path
  if (path.includes('/storage/v1/object/')) {
    const match = path.match(/\/object\/(?:public|sign)\/media\/(.+?)(?:\?|$)/)
    if (match) storagePath = match[1]
  }
  const cached = signedUrlCache.get(storagePath)
  const now = Date.now()
  if (cached && cached.expiresAt > now + 60000) return cached.url
  try {
    const { data, error } = await supabase.storage.from('media').createSignedUrl(storagePath, SIGNED_URL_TTL)
    if (error || !data?.signedUrl) return null
    signedUrlCache.set(storagePath, { url: data.signedUrl, expiresAt: now + SIGNED_URL_TTL * 1000 })
    return data.signedUrl
  } catch {
    return null
  }
}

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
      <audio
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

function MediaContent({ msg }) {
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

  if (!signedUrl) return <p className="px-4 py-2 text-xs text-white/50">Mídia indisponível</p>

  if (msg.type === 'image') {
    return (
      <img
        src={signedUrl}
        alt="imagem"
        className="max-w-full max-h-64 object-cover cursor-pointer block"
        onClick={() => window.open(signedUrl, '_blank')}
      />
    )
  }

  if (msg.type === 'video') return <video src={signedUrl} controls className="max-w-full max-h-64 block" />

  if (msg.type === 'audio') {
    return (
      <div className="px-4 py-2.5">
        <AudioPlayer url={signedUrl} />
      </div>
    )
  }

  return null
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

function MsgBubble({ msg, isMe, senderProfile, onReport }) {
  const time = new Date(msg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const initials = senderProfile?.username?.slice(0, 2).toUpperCase() || '??'
  const isMedia = msg.type === 'image' || msg.type === 'video' || msg.type === 'audio'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className={`flex gap-2 mb-3 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}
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
      {!isMe && (
        <div
          className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-display font-bold text-white flex-shrink-0 mt-1"
          style={{ background: senderProfile?.avatar_color || '#6c63ff' }}
        >
          {initials}
        </div>
      )}
      <div className={`max-w-[75%] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
        {!isMe && (
          <span className="text-zone-muted text-[10px] font-body mb-1 ml-1">
            {senderProfile?.username || 'Usuário'}
          </span>
        )}
        <div className={`rounded-2xl overflow-hidden ${
          isMe
            ? 'bg-zone-accent text-white rounded-br-md'
            : 'bg-zone-card border border-zone-border text-zone-text rounded-bl-md'
        }`}>
          {isMedia ? (
            <MediaContent msg={msg} />
          ) : (
            <div className="px-4 py-2.5">
              <p className="text-sm font-body leading-relaxed break-words">{msg.content}</p>
            </div>
          )}
          <p className={`px-3 pb-2 text-[10px] text-right ${isMe ? 'text-white/60' : 'text-zone-muted'}`}>{time}{msg._optimistic ? ' .' : ''}</p>
        </div>
      </div>
    </motion.div>
  )
}

export default function GroupChatPage({ profile, group, onBack, onOpenChat }) {
  const [messages, setMessages] = useState([])
  const [members, setMembers] = useState([])
  const [profiles, setProfiles] = useState({}) // id → profile
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [isMember, setIsMember] = useState(false)
  const [joining, setJoining] = useState(false)
  const [showMembers, setShowMembers] = useState(false)
  const [memberQuery, setMemberQuery] = useState('')
  const [uploading, setUploading] = useState(false)
  const [recording, setRecording] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reportReason, setReportReason] = useState('minor')
  const [reportMessage, setReportMessage] = useState(null)
  const [coverPath, setCoverPath] = useState(group.cover_photo_path || null)
  const [coverUrl, setCoverUrl] = useState(null)
  const [uploadingCover, setUploadingCover] = useState(false)
  const [pinnedNote, setPinnedNote] = useState(group.pinned_note || '')
  const [editingPinned, setEditingPinned] = useState(false)
  const [pinnedDraft, setPinnedDraft] = useState('')
  const [joinRequestStatus, setJoinRequestStatus] = useState('none') // none | pending | rejected
  const [pendingRequests, setPendingRequests] = useState([])
  const bottomRef = useRef(null)
  const inputRef = useRef(null)
  const fileRef = useRef(null)
  const coverFileRef = useRef(null)
  const channelRef = useRef(null)
  const requiresApproval = Boolean(group.requires_approval)

  useEffect(() => {
    let cancelled = false
    async function run() {
      const url = coverPath ? await getSignedUrl(coverPath) : null
      if (!cancelled) setCoverUrl(url)
    }
    run()
    return () => { cancelled = true }
  }, [coverPath])

  useEffect(() => {
    init()
    return () => { channelRef.current?.unsubscribe() }
  }, [group.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function init() {
    setLoading(true)
    // Subscribe first, then load — avoids "cannot add callbacks after subscribe()"
    subscribeRealtime()
    await Promise.all([loadMessages(), loadMembers(), loadJoinRequestStatus(), loadPendingRequests()])
    setLoading(false)
  }

  async function loadMessages() {
    const { data } = await supabase
      .from('group_messages')
      .select('*')
      .eq('group_id', group.id)
      .order('created_at', { ascending: true })
      .limit(100)
    if (data) setMessages(data)
  }

  async function loadMembers() {
    const { data } = await supabase
      .from('region_group_members')
      .select('user_id, joined_at, profiles(id, username, avatar_color, gender)')
      .eq('group_id', group.id)

    if (!data) return
    setMembers(data)

    // Monta mapa de profiles
    const profileMap = {}
    data.forEach(m => { if (m.profiles) profileMap[m.user_id] = m.profiles })
    setProfiles(profileMap)

    setIsMember(data.some(m => m.user_id === profile.id))
  }

  async function loadJoinRequestStatus() {
    if (!requiresApproval || group.creator_id === profile.id) return
    try {
      const { data, error } = await supabase
        .from('group_join_requests')
        .select('status')
        .eq('group_id', group.id)
        .eq('user_id', profile.id)
        .maybeSingle()
      if (error) throw error
      setJoinRequestStatus(data?.status || 'none')
    } catch (err) {
      console.error('loadJoinRequestStatus:', err)
    }
  }

  async function loadPendingRequests() {
    if (group.creator_id !== profile.id || !requiresApproval) return
    try {
      const { data, error } = await supabase
        .from('group_join_requests')
        .select('id, user_id, created_at, profiles(username, avatar_color)')
        .eq('group_id', group.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: true })
      if (error) throw error
      setPendingRequests(data || [])
    } catch (err) {
      console.error('loadPendingRequests:', err)
    }
  }

  async function approveRequest(request) {
    try {
      const { error: memberError } = await supabase.from('region_group_members').insert({ group_id: group.id, user_id: request.user_id })
      if (memberError) throw memberError
      await supabase.from('group_join_requests').update({ status: 'approved', responded_at: new Date().toISOString() }).eq('id', request.id)
      setPendingRequests((prev) => prev.filter((r) => r.id !== request.id))
      await loadMembers()
      toast.success(`${request.profiles?.username || 'Pessoa'} aceita no grupo`)
    } catch (err) {
      console.error('approveRequest:', err)
      toast.error('Não foi possível aprovar essa entrada')
    }
  }

  async function rejectRequest(request) {
    try {
      const { error } = await supabase.from('group_join_requests').update({ status: 'rejected', responded_at: new Date().toISOString() }).eq('id', request.id)
      if (error) throw error
      setPendingRequests((prev) => prev.filter((r) => r.id !== request.id))
    } catch (err) {
      console.error('rejectRequest:', err)
      toast.error('Não foi possível recusar')
    }
  }

  async function handleCoverChange(e) {
    const file = e.target.files?.[0]
    if (!file || group.creator_id !== profile.id) return
    if (file.size / 1024 / 1024 > MAX_FILE_MB) { toast.error(`Máx ${MAX_FILE_MB}MB`); return }
    setUploadingCover(true)
    try {
      const upFile = await compressImageFile(file)
      const ext = upFile.name?.split('.').pop() || 'jpg'
      const storagePath = `group-covers/${group.id}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from('media').upload(storagePath, upFile, { contentType: upFile.type, cacheControl: '31536000' })
      if (upErr) throw upErr
      const { error } = await supabase.from('region_groups').update({ cover_photo_path: storagePath }).eq('id', group.id)
      if (error) throw error
      setCoverPath(storagePath)
      toast.success('Capa do grupo atualizada')
    } catch (err) {
      console.error('handleCoverChange:', err)
      toast.error('Não foi possível atualizar a capa')
    } finally {
      setUploadingCover(false)
      if (coverFileRef.current) coverFileRef.current.value = ''
    }
  }

  async function savePinnedNote() {
    const value = pinnedDraft.trim().slice(0, 200)
    try {
      const { error } = await supabase.from('region_groups').update({ pinned_note: value || null }).eq('id', group.id)
      if (error) throw error
      setPinnedNote(value)
      setEditingPinned(false)
      toast.success(value ? 'Fixado no topo do grupo' : 'Removido do topo do grupo')
    } catch (err) {
      console.error('savePinnedNote:', err)
      toast.error('Não foi possível salvar')
    }
  }

  function subscribeRealtime() {
    // Unsubscribe any existing channel first
    if (channelRef.current) {
      channelRef.current.unsubscribe()
      channelRef.current = null
    }
    // Build all listeners before calling subscribe()
    const channel = supabase.channel(`group:${group.id}`)
    channel.on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'group_messages',
      filter: `group_id=eq.${group.id}`,
    }, (payload) => {
      setMessages(prev => {
        const msg = payload.new
        const filtered = prev.filter(m => !(m._optimistic && m.content === msg.content && m.sender_id === msg.sender_id))
        if (filtered.find(m => m.id === msg.id)) return filtered
        return [...filtered, msg]
      })
    })
    channel.on('postgres_changes', {
      event: 'INSERT', schema: 'public', table: 'region_group_members',
      filter: `group_id=eq.${group.id}`,
    }, () => { loadMembers() })
    channel.subscribe()
    channelRef.current = channel
  }

  async function joinGroup() {
    if (group.member_count >= group.max_members) {
      toast.error('Grupo cheio')
      return
    }
    setJoining(true)
    try {
      if (requiresApproval) {
        const { error } = await supabase
          .from('group_join_requests')
          .upsert(
            { group_id: group.id, user_id: profile.id, status: 'pending', created_at: new Date().toISOString(), responded_at: null },
            { onConflict: 'group_id,user_id' }
          )
        if (error) throw error
        setJoinRequestStatus('pending')
        toast.success('Pedido enviado! Você entra assim que o criador aprovar.')
        return
      }
      const { error } = await supabase
        .from('region_group_members')
        .insert({ group_id: group.id, user_id: profile.id })
      if (error) throw error
      setIsMember(true)
      toast.success(`Você entrou no grupo "${group.name}"`)
      await loadMembers()
    } catch (err) {
      toast.error('Erro ao entrar no grupo')
    } finally {
      setJoining(false)
    }
  }

  function deleteGroup() {
    if (!isCreator) return
    toast(`Deletar o grupo "${group.name}"?`, {
      description: 'Todos os membros perderão acesso. Não pode ser desfeito.',
      action: {
        label: 'Deletar',
        onClick: async () => {
          try {
            // Deleta membros primeiro (cascade pode não cobrir RLS)
            await supabase.from('region_group_members').delete().eq('group_id', group.id)
            // Deleta o grupo
            const { error } = await supabase
              .from('region_groups')
              .delete()
              .eq('id', group.id)
            if (error) throw error
            toast.success(`Grupo "${group.name}" deletado`)
            onBack()
          } catch (err) {
            console.error('deleteGroup error:', err)
            toast.error('Erro ao deletar: ' + (err.message || ''))
          }
        },
      },
      cancel: { label: 'Cancelar', onClick: () => {} },
      duration: 10000,
    })
  }

  async function sendMessage(e) {
    e.preventDefault()
    const content = text.trim()
    if (!content || !isMember) return
    setText('')

    const opt = {
      id: `opt-${Date.now()}`, _optimistic: true,
      group_id: group.id, sender_id: profile.id,
      content, type: 'text', created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, opt])

    const { error } = await supabase.from('group_messages').insert({
      group_id: group.id, sender_id: profile.id, content, type: 'text',
    })
    if (error) {
      setMessages(prev => prev.filter(m => m.id !== opt.id))
      toast.error('Erro ao enviar')
    } else {
      touchGroupActivity(group.id)
      sendPushNotification({
        recipientIds: members.map((member) => member.user_id).filter((id) => id && id !== profile.id),
        title: profile.username || 'Alguém',
        body: buildGroupPushPreview(profile.username || 'Alguém', 'text', content),
        tag: `zonechat-group-${group.id}`,
        url: '/?tab=messages',
        kind: 'group_message',
        senderId: profile.id,
        groupId: group.id,
      }).catch(() => {})
    }
    inputRef.current?.focus()
  }

  async function sendMedia(file) {
    if (!isMember) return
    if (file.size / 1024 / 1024 > MAX_FILE_MB) { toast.error(`Max ${MAX_FILE_MB}MB`); return }
    const isImage = ACCEPTED_IMAGE.includes(file.type)
    const isVideo = ACCEPTED_VIDEO.includes(file.type)
    const isAudio = file.type.startsWith('audio/')
    if (!isImage && !isVideo && !isAudio) { toast.error('Tipo não suportado'); return }

    setUploading(true)
    try {
      if (isImage) file = await compressImageFile(file)
      const ext = file.name?.split('.').pop() || 'webm'
      const storagePath = `groups/${group.id}/${Date.now()}.${ext}`

      const { error: upErr } = await supabase.storage
        .from('media')
        .upload(storagePath, file, { contentType: file.type, cacheControl: '31536000' })
      if (upErr) throw upErr

      const type = isImage ? 'image' : isVideo ? 'video' : 'audio'
      const { error: insertError } = await supabase.from('group_messages').insert({
        group_id: group.id,
        sender_id: profile.id,
        content: '',
        type,
        media_url: storagePath,
      })
      if (insertError) throw insertError
      touchGroupActivity(group.id)
      sendPushNotification({
        recipientIds: members.map((member) => member.user_id).filter((id) => id && id !== profile.id),
        title: profile.username || 'Alguém',
        body: buildGroupPushPreview(profile.username || 'Alguém', type),
        tag: `zonechat-group-${group.id}`,
        url: '/?tab=messages',
        kind: 'group_message',
        senderId: profile.id,
        groupId: group.id,
      }).catch(() => {})
    } catch (err) {
      console.error('sendGroupMedia error:', err)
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

  async function reportGroupMessage() {
    if (!reportMessage) return
    try {
      const payload = {
        reporter_id: profile.id,
        reported_user_id: reportMessage.sender_id,
        group_id: group.id,
        message_id: reportMessage.id,
        reason: reportReason,
        status: 'open',
        target_type: 'group_message',
      }
      let { error } = await supabase.from('reports').insert(payload)
      if (error && String(error.message || '').includes('target_type')) {
        const { target_type, ...fallbackPayload } = payload
        ;({ error } = await supabase.from('reports').insert(fallbackPayload))
      }
      if (error) throw error
      setShowReport(false)
      setReportMessage(null)
      toast.success('Denúncia enviada')
    } catch (err) {
      console.error('reportGroupMessage:', err)
      toast.error('Não foi possível denunciar a mensagem.')
    }
  }

  const scaleColor = GROUP_SCALE_COLORS[group.scale?.toLowerCase()] || '#7a7a9a'
  const isFull = group.member_count >= group.max_members
  const isCreator = group.creator_id === profile.id
  const filteredMembers = members.filter((member) =>
    (member?.profiles?.username || '').toLowerCase().includes(memberQuery.trim().toLowerCase())
  )

  return (
    <div className="h-screen w-screen flex flex-col bg-zone-bg">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur flex-shrink-0">
        <button onClick={onBack} className="p-1.5 text-zone-muted hover:text-zone-text transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </button>

        <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: scaleColor + '20', border: `1px solid ${scaleColor}40` }}>
          <Users className="w-4 h-4" style={{ color: scaleColor }} />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-zone-text text-sm font-body font-medium truncate">{group.name}</p>
            {isCreator && <Crown className="w-3 h-3 text-zone-amber flex-shrink-0" />}
          </div>
          <div className="flex items-center gap-2">
            <span style={{
              fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 500,
              background: scaleColor + '20', color: scaleColor,
              borderRadius: 99, padding: '1px 6px',
            }}>
              {group.scale || 'Região'}
            </span>
            <span className="text-zone-muted text-[10px] font-body">
              {group.member_count}/{group.max_members} membros
            </span>
            <span className="text-zone-blue text-[10px] font-body font-semibold bg-zone-blue/10 border border-zone-blue/20 rounded-full px-1.5 py-0.5">
              {TOPIC_LABELS[group.topic] || TOPIC_LABELS.geral}
            </span>
            {requiresApproval && (
              <span className="text-[10px] font-body font-semibold text-[#ffd166] bg-[#ffd166]/10 border border-[#ffd166]/20 rounded-full px-1.5 py-0.5 inline-flex items-center gap-1">
                <Lock className="w-2.5 h-2.5" /> aprovação
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {isCreator && (
            <button
              onClick={deleteGroup}
              className="p-2 text-zone-muted hover:text-zone-coral transition-colors"
              title="Deletar grupo"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={() => setShowMembers(!showMembers)}
            className="p-2 text-zone-muted hover:text-zone-text transition-colors"
          >
            <Users className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Capa do grupo */}
      {(coverUrl || isCreator) && (
        <div
          className="flex-shrink-0"
          style={{
            position: 'relative', width: '100%', height: 84,
            background: coverUrl ? `url(${coverUrl}) center/cover` : 'linear-gradient(135deg, rgba(108,99,255,0.12), rgba(0,212,170,0.08))',
            borderBottom: '1px solid #2a2a3d',
          }}
        >
          {isCreator && (
            <>
              <input ref={coverFileRef} type="file" accept="image/*" onChange={handleCoverChange} className="hidden" />
              <button
                onClick={() => coverFileRef.current?.click()}
                disabled={uploadingCover}
                title="Trocar capa do grupo"
                style={{
                  position: 'absolute', right: 8, bottom: 8, width: 28, height: 28, borderRadius: 9,
                  background: 'rgba(10,10,15,0.7)', border: '1px solid rgba(255,255,255,0.2)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                }}
              >
                {uploadingCover
                  ? <div className="w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  : <Camera size={13} color="#fff" />}
              </button>
            </>
          )}
        </div>
      )}

      {/* Mensagem fixada */}
      {(pinnedNote || isCreator) && (
        <div className="flex-shrink-0" style={{ padding: '8px 14px', background: 'rgba(255,209,102,0.07)', borderBottom: '1px solid rgba(255,209,102,0.15)', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <Pin size={13} color="#ffd166" style={{ marginTop: 2, flexShrink: 0 }} />
          {editingPinned ? (
            <div style={{ flex: 1 }}>
              <textarea
                value={pinnedDraft}
                onChange={(e) => setPinnedDraft(e.target.value)}
                maxLength={200}
                placeholder="Regras do grupo, local do rolê..."
                className="input-field"
                style={{ minHeight: 50, fontSize: 12, marginBottom: 6 }}
              />
              <div style={{ display: 'flex', gap: 6 }}>
                <button onClick={savePinnedNote} className="btn-primary" style={{ padding: '4px 10px', fontSize: 11 }}>Salvar</button>
                <button onClick={() => setEditingPinned(false)} className="btn-ghost" style={{ padding: '4px 10px', fontSize: 11 }}>Cancelar</button>
              </div>
            </div>
          ) : (
            <div style={{ flex: 1 }}>
              {pinnedNote && (
                <p style={{ margin: 0, fontSize: 11.5, color: '#e8e8f0', fontFamily: 'DM Sans, sans-serif', lineHeight: 1.4, whiteSpace: 'pre-wrap' }}>
                  {pinnedNote}
                </p>
              )}
              {isCreator && (
                <button
                  onClick={() => { setPinnedDraft(pinnedNote); setEditingPinned(true) }}
                  style={{ marginTop: pinnedNote ? 2 : 0, background: 'none', border: 'none', color: '#ffd166', fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                >
                  {pinnedNote ? 'editar fixado' : 'fixar regras / local'}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Painel de membros */}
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
                  <p className="text-zone-text font-body font-bold text-sm">Denunciar mensagem</p>
                  <p className="text-zone-muted font-body text-xs mt-1">Escolha o motivo para ajudar a moderação.</p>
                </div>
                <button onClick={() => { setShowReport(false); setReportMessage(null) }} className="text-zone-muted hover:text-zone-text">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="mt-4 space-y-2">
                {REPORT_REASONS.map((reason) => (
                  <label key={reason.value} className="flex items-center gap-2 rounded-xl border border-zone-border bg-zone-surface px-3 py-2 text-zone-text text-sm font-body">
                    <input
                      type="radio"
                      name="group-report-reason"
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
                <button onClick={reportGroupMessage} className="btn-primary flex-1">Enviar</button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {showMembers && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-b border-zone-border bg-zone-surface overflow-hidden flex-shrink-0"
          >
            <div className="p-3 border-b border-zone-border">
              <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-zone-border bg-zone-card">
                <Search className="w-4 h-4 text-zone-muted flex-shrink-0" />
                <input
                  type="text"
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  placeholder="Buscar membro do grupo"
                  className="flex-1 bg-transparent outline-none text-sm font-body text-zone-text placeholder:text-zone-muted"
                />
              </label>
            </div>
            {isCreator && requiresApproval && pendingRequests.length > 0 && (
              <div className="p-3 border-b border-zone-border">
                <p style={{ margin: '0 0 8px', fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, color: '#ffd166', textTransform: 'uppercase', letterSpacing: 0.3 }}>
                  Pedidos pendentes ({pendingRequests.length})
                </p>
                <div className="space-y-2">
                  {pendingRequests.map((req) => (
                    <div key={req.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div
                        style={{
                          width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                          background: req.profiles?.avatar_color || '#6c63ff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 10, fontWeight: 700, color: '#fff',
                        }}
                      >
                        {req.profiles?.username?.slice(0, 2).toUpperCase()}
                      </div>
                      <span style={{ flex: 1, fontSize: 12, color: '#e8e8f0', fontFamily: 'DM Sans, sans-serif' }}>
                        {req.profiles?.username || 'Usuário'}
                      </span>
                      <button
                        onClick={() => approveRequest(req)}
                        title="Aprovar"
                        style={{ width: 26, height: 26, borderRadius: 8, background: 'rgba(0,212,170,0.15)', border: '1px solid rgba(0,212,170,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                      >
                        <Check size={13} color="#00d4aa" />
                      </button>
                      <button
                        onClick={() => rejectRequest(req)}
                        title="Recusar"
                        style={{ width: 26, height: 26, borderRadius: 8, background: 'rgba(255,107,107,0.12)', border: '1px solid rgba(255,107,107,0.3)', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
                      >
                        <X size={13} color="#ff6b6b" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="p-3 flex gap-2 overflow-x-auto">
              {filteredMembers.map(m => {
                const p = m.profiles
                if (!p) return null
                const initials = p.username?.slice(0, 2).toUpperCase()
                const isSelf = m.user_id === profile.id
                return (
                  <button
                    key={m.user_id}
                    type="button"
                    disabled={isSelf}
                    onClick={() => {
                      if (isSelf || !onOpenChat) return
                      onOpenChat(p, 'group_member')
                    }}
                    className={`flex flex-col items-center gap-1 flex-shrink-0 rounded-xl p-2 transition-all ${
                      isSelf ? 'cursor-default opacity-70' : 'hover:bg-zone-card active:scale-[0.98]'
                    }`}
                    title={isSelf ? 'Seu perfil' : `Abrir chat com ${p.username}`}
                  >
                    <div className="relative">
                      <div
                        className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-display font-bold text-white"
                        style={{ background: p.avatar_color || '#6c63ff' }}
                      >
                        {initials}
                      </div>
                      {m.user_id === group.creator_id && (
                        <Crown className="w-3 h-3 text-zone-amber absolute -top-1 -right-1" />
                      )}
                    </div>
                    <span className="text-zone-muted text-[9px] font-body max-w-[40px] truncate text-center">
                      {p.username}
                    </span>
                    {!isSelf && <MessageCircle className="w-3 h-3 text-zone-accent" />}
                  </button>
                )
              })}
              {filteredMembers.length === 0 && (
                <div className="px-2 py-4 text-zone-muted text-xs font-body">
                  Nenhum membro encontrado.
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mensagens */}
      <div className="flex-1 overflow-y-auto px-4 py-4 min-h-0">
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-6 h-6 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !isMember ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 text-center px-6">
            <div className="w-16 h-16 rounded-2xl flex items-center justify-center"
              style={{ background: scaleColor + '15', border: `1px solid ${scaleColor}30` }}>
              <Users className="w-8 h-8" style={{ color: scaleColor }} />
            </div>
            <div>
              <p className="text-zone-text text-base font-body font-medium">{group.name}</p>
              <p className="text-zone-muted text-xs font-body mt-1">
                {group.member_count} membro{group.member_count !== 1 ? 's' : ''} · {group.scale}
              </p>
              <p className="text-zone-muted text-xs font-body mt-2">
                {isFull ? 'Grupo cheio' : joinRequestStatus === 'pending' ? 'Pedido enviado — aguardando aprovação do criador' : 'Entre para participar da conversa'}
              </p>
            </div>
            {!isFull && joinRequestStatus === 'pending' ? (
              <div className="flex items-center gap-2 text-zone-amber text-xs font-body">
                <Clock className="w-3.5 h-3.5" /> Aguardando aprovação
              </div>
            ) : !isFull && (
              <button onClick={joinGroup} disabled={joining} className="btn-primary flex items-center gap-2">
                {joining
                  ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  : <><Users className="w-4 h-4" /> {requiresApproval ? 'Pedir para entrar' : 'Entrar no grupo'}</>}
              </button>
            )}
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <p className="text-zone-text text-sm font-body font-medium">{group.name}</p>
            <p className="text-zone-muted text-xs font-body">Seja o primeiro a mandar uma mensagem!</p>
          </div>
        ) : (
          <>
            {messages.map(msg => (
              <MsgBubble
                key={msg.id}
                msg={msg}
                isMe={msg.sender_id === profile.id}
                senderProfile={profiles[msg.sender_id]}
                onReport={(message) => {
                  setReportMessage(message)
                  setShowReport(true)
                }}
              />
            ))}
            <div ref={bottomRef} />
          </>
        )}
      </div>

      {/* Input — só aparece se for membro */}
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

      {isMember && (
        <div className="flex items-center gap-2 px-4 py-3 border-t border-zone-border bg-zone-bg flex-shrink-0">
          {recording ? (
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
                title="Foto ou video"
              >
                <Image className="w-5 h-5" />
              </button>
              <button
                onClick={() => setRecording(true)}
                disabled={uploading}
                className="p-2 text-zone-muted hover:text-zone-accent transition-colors flex-shrink-0"
                title="Gravar audio"
              >
                <Mic className="w-5 h-5" />
              </button>
              <form onSubmit={sendMessage} className="flex items-center gap-2 flex-1">
                <input
                  ref={inputRef}
                  type="text"
                  value={text}
                  onChange={e => setText(e.target.value)}
                  placeholder={`Mensagem para ${group.name}...`}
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
      )}

      {/* Botão entrar fixo se não for membro */}
      {!isMember && !loading && !isFull && (
        <div className="px-4 py-3 border-t border-zone-border bg-zone-bg flex-shrink-0">
          {joinRequestStatus === 'pending' ? (
            <div className="flex items-center justify-center gap-2 text-zone-amber text-xs font-body py-2.5">
              <Clock className="w-4 h-4" /> Pedido enviado — aguardando aprovação
            </div>
          ) : (
            <button onClick={joinGroup} disabled={joining} className="btn-primary w-full flex items-center justify-center gap-2">
              {joining
                ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <><Users className="w-4 h-4" /> {requiresApproval ? 'Pedir para entrar no grupo' : 'Entrar no grupo para participar'}</>}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
