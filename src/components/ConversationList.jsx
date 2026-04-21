import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessageCircle, ArrowLeft, RefreshCw, Bell, BellOff } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'

const POLL_INTERVAL = 10000 // 10s

function ConvItem({ conv, onOpen }) {
  const other = conv.other_profile
  const initials = other?.username?.slice(0, 2).toUpperCase() || '??'
  const hasUnread = conv.unread_count > 0
  const lastMsg = conv.last_message
  const lastTime = lastMsg
    ? new Date(lastMsg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <motion.button
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => onOpen(other)}
      className={`w-full flex items-center gap-3 px-4 py-3 transition-all duration-150 text-left
        ${hasUnread ? 'bg-zone-accent/5 hover:bg-zone-accent/10' : 'hover:bg-zone-surface'}`}
    >
      {/* Avatar */}
      <div className="relative flex-shrink-0">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-display font-bold text-white"
          style={{ background: other?.avatar_color || '#6c63ff' }}
        >
          {initials}
        </div>
        <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-zone-teal rounded-full border-2 border-zone-bg online-dot" />
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between mb-0.5">
          <span className={`text-sm font-body truncate ${hasUnread ? 'text-zone-text font-semibold' : 'text-zone-text font-medium'}`}>
            {other?.username || 'Usuário'}
          </span>
          {conv.intent === 'adult' && (
            <span className="ml-1.5 text-[9px] font-body font-bold text-[#ffb8b8] bg-[#ff4d5e]/15 border border-[#ff4d5e]/30 rounded-full px-1.5 py-0.5 flex-shrink-0">+18</span>
          )}
          {lastTime && (
            <span className={`text-[10px] font-body flex-shrink-0 ml-2 ${hasUnread ? 'text-zone-accent' : 'text-zone-muted'}`}>
              {lastTime}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between">
          <p className={`text-xs font-body truncate ${hasUnread ? 'text-zone-text' : 'text-zone-muted'}`}>
            {lastMsg ? (
              lastMsg.type === 'image' ? '📷 Foto' :
              lastMsg.type === 'audio' ? '🎤 Áudio' :
              lastMsg.type === 'video' ? '🎬 Vídeo' :
              lastMsg.content
            ) : 'Nenhuma mensagem ainda'}
          </p>
          {hasUnread && (
            <div className="flex-shrink-0 ml-2 min-w-[18px] h-[18px] bg-zone-accent rounded-full flex items-center justify-center">
              <span className="text-[10px] text-white font-mono font-bold">
                {conv.unread_count > 9 ? '9+' : conv.unread_count}
              </span>
            </div>
          )}
        </div>
      </div>
    </motion.button>
  )
}

export default function ConversationList({ profile, onOpenChat, onBack }) {
  const [convs, setConvs] = useState([])
  const [loading, setLoading] = useState(true)
  const [lastPoll, setLastPoll] = useState(null)
  const [pushEnabled, setPushEnabled] = useState(false)
  const pollRef = useRef(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    fetchConversations()
    startPolling()
    checkPushPermission()

    return () => {
      mountedRef.current = false
      stopPolling()
    }
  }, [])

  function startPolling() {
    pollRef.current = setInterval(() => {
      if (mountedRef.current) fetchConversations(true)
    }, POLL_INTERVAL)
  }

  function stopPolling() {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }

  async function fetchConversations(silent = false) {
    if (!silent) setLoading(true)
    try {
      // Busca todas as conversas do usuário
      let { data: convData, error } = await supabase
        .from('conversations')
        .select(`
          id,
          user_a,
          user_b,
          intent,
          created_at
        `)
        .or(`user_a.eq.${profile.id},user_b.eq.${profile.id}`)
        .order('created_at', { ascending: false })
      if (error && String(error.message || '').includes('intent')) {
        ;({ data: convData, error } = await supabase
          .from('conversations')
          .select(`
            id,
            user_a,
            user_b,
            created_at
          `)
          .or(`user_a.eq.${profile.id},user_b.eq.${profile.id}`)
          .order('created_at', { ascending: false }))
      }

      if (error || !convData || !mountedRef.current) return

      // Para cada conversa, busca última mensagem + contagem não lida
      const enriched = await Promise.all(
        convData.map(async (conv) => {
          const otherId = conv.user_a === profile.id ? conv.user_b : conv.user_a

          // Busca perfil do outro usuário
          const { data: otherProfile } = await supabase
            .from('profiles')
            .select('id, username, avatar_color, gender')
            .eq('id', otherId)
            .single()

          // Busca última mensagem
          const { data: lastMsgs } = await supabase
            .from('messages')
            .select('id, content, type, created_at, sender_id, read_by')
            .eq('conversation_id', conv.id)
            .order('created_at', { ascending: false })
            .limit(1)

          const lastMessage = lastMsgs?.[0] || null

          // Conta não lidas (mensagens onde o profile atual não está em read_by)
          const { count } = await supabase
            .from('messages')
            .select('id', { count: 'exact', head: true })
            .eq('conversation_id', conv.id)
            .neq('sender_id', profile.id)
            .not('read_by', 'cs', `{"${profile.id}"}`)

          return {
            ...conv,
            other_profile: otherProfile ? { ...otherProfile, intent: conv.intent || 'normal' } : otherProfile,
            last_message: lastMessage,
            unread_count: count || 0,
          }
        })
      )

      if (!mountedRef.current) return

      // Ordena por última mensagem mais recente
      const sorted = enriched.sort((a, b) => {
        const aTime = a.last_message?.created_at || a.created_at
        const bTime = b.last_message?.created_at || b.created_at
        return new Date(bTime) - new Date(aTime)
      })

      setConvs(sorted)
      setLastPoll(new Date())
    } catch (err) {
      console.error('Erro ao buscar conversas:', err)
    } finally {
      if (mountedRef.current && !silent) setLoading(false)
    }
  }

  async function checkPushPermission() {
    if ('Notification' in window) {
      setPushEnabled(Notification.permission === 'granted')
    }
  }

  async function requestPush() {
    if (!('Notification' in window)) return
    const permission = await Notification.requestPermission()
    setPushEnabled(permission === 'granted')
    if (permission === 'granted') {
      // Aqui você registraria o service worker e enviaria o token pro Supabase
      // Por ora só confirma a permissão
    }
  }

  const totalUnread = convs.reduce((sum, c) => sum + c.unread_count, 0)

  return (
    <div className="h-screen w-screen flex flex-col bg-zone-bg">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur">
        <div className="flex items-center gap-3">
          <button onClick={onBack} className="p-1.5 text-zone-muted hover:text-zone-text transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h2 className="font-display font-bold text-base text-zone-text">Mensagens</h2>
            {lastPoll && (
              <p className="text-zone-muted text-[10px] font-body">
                atualizado {lastPoll.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {totalUnread > 0 && (
            <div className="bg-zone-accent/10 border border-zone-accent/30 rounded-full px-2.5 py-1">
              <span className="text-zone-accent text-xs font-body font-medium">{totalUnread} nova{totalUnread !== 1 ? 's' : ''}</span>
            </div>
          )}
          <button
            onClick={requestPush}
            title={pushEnabled ? 'Notificações ativas' : 'Ativar notificações'}
            className={`p-2 transition-colors ${pushEnabled ? 'text-zone-teal' : 'text-zone-muted hover:text-zone-text'}`}
          >
            {pushEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
          </button>
          <button
            onClick={() => fetchConversations()}
            className="p-2 text-zone-muted hover:text-zone-text transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Indicador de polling */}
      <div className="h-0.5 bg-zone-border relative overflow-hidden">
        <motion.div
          className="absolute top-0 left-0 h-full bg-zone-accent/40"
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: POLL_INTERVAL / 1000, ease: 'linear', repeat: Infinity }}
          key={lastPoll?.getTime()}
        />
      </div>

      {/* Lista */}
      <div className="flex-1 overflow-y-auto divide-y divide-zone-border/50">
        {loading ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-zone-muted text-sm font-body">Carregando conversas...</p>
          </div>
        ) : convs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 px-8 text-center">
            <div className="w-16 h-16 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
              <MessageCircle className="w-8 h-8 text-zone-muted" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-medium">Nenhuma conversa ainda</p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Selecione uma área no mapa e chame alguém pra conversar
              </p>
            </div>
            <button onClick={onBack} className="btn-primary text-sm">
              Ir para o mapa
            </button>
          </div>
        ) : (
          <AnimatePresence>
            {convs.map((conv, i) => (
              <motion.div
                key={conv.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.04 }}
              >
                <ConvItem conv={conv} onOpen={onOpenChat} />
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>

      {/* Footer info */}
      <div className="px-4 py-2 border-t border-zone-border/50 flex items-center justify-center gap-1.5">
        <div className="w-1.5 h-1.5 bg-zone-teal rounded-full" />
        <p className="text-zone-muted text-[10px] font-body">
          Atualizando a cada 10s · Mensagens salvas por 48h
        </p>
      </div>
    </div>
  )
}
