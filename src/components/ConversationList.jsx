import { useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MessageCircle, ArrowLeft, RefreshCw, Bell, BellOff, Star, VolumeX, Users, Trash2, CheckSquare2, Square, Search } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { startVisiblePolling } from '../lib/polling'
import { toast } from 'sonner'
import {
  getFavoriteConversationIds,
  getMutedConversationIds,
  getNotificationPrefs,
  saveNotificationPrefs,
  setConversationFavorited,
} from '../lib/chatPrefs'
import { isPushSupported, syncPushSubscription } from '../lib/pushNotifications'
import StoryViewer from './StoryViewer.jsx'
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

const POLL_INTERVAL = 45000
// Stories, grupos e perfis mudam pouco: nos polls silenciosos so recarrega a cada 5 min.
const HEAVY_REFRESH_MS = 5 * 60 * 1000
const inboxCache = new Map()

// Se o RPC get_conversation_summaries ainda nao existe no banco, cai no caminho antigo.
let summaryRpcMissing = false

// Evita regerar signed URL do mesmo avatar a cada poll.
const avatarUrlCache = new Map()
async function resolveAvatarCached(value) {
  if (!value) return null
  const hit = avatarUrlCache.get(value)
  if (hit && hit.expiresAt > Date.now()) return hit.url
  const url = await resolveAvatarUrl(value)
  if (url) avatarUrlCache.set(value, { url, expiresAt: Date.now() + 50 * 60 * 1000 })
  return url
}

function getMessagePreview(lastMsg) {
  if (!lastMsg) return 'Nenhuma mensagem ainda'
  if (lastMsg.type === 'image') return 'Foto'
  if (lastMsg.type === 'audio') return 'Áudio'
  if (lastMsg.type === 'video') return 'Vídeo'
  if (lastMsg.type === 'adult_request') return 'Solicitou chat +18'
  if (lastMsg.type === 'adult_response') {
    try {
      const data = JSON.parse(lastMsg.content || '{}')
      return data.accepted ? 'Chat +18 ativado' : 'Chat +18 recusado'
    } catch {
      return 'Resposta do chat +18'
    }
  }
  if (lastMsg.type === 'system') {
    try {
      const data = JSON.parse(lastMsg.content || '{}')
      return data.text || 'Mensagem do sistema'
    } catch {
      return 'Mensagem do sistema'
    }
  }
  return lastMsg.content
}

function getRecentGroupIds(profileId) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(`zonechat_recent_groups_${profileId}`) || '[]')
    return raw.map((item) => item.id).filter(Boolean)
  } catch {
    return []
  }
}

function getHiddenInboxState(profileId) {
  try {
    const raw = JSON.parse(window.localStorage.getItem(`zonechat_hidden_inbox_${profileId}`) || '{}')
    if (Array.isArray(raw)) {
      const migrated = {}
      const now = Date.now()
      raw.forEach((id) => {
        if (typeof id === 'string') migrated[id] = now
      })
      return migrated
    }
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

function setHiddenInboxState(profileId, state) {
  try {
    window.localStorage.setItem(`zonechat_hidden_inbox_${profileId}`, JSON.stringify(state))
  } catch {
    // ignore persistence errors
  }
}

function syncInboxCache(profileId, items, lastPoll) {
  if (!profileId) return
  const prev = inboxCache.get(profileId) || {}
  inboxCache.set(profileId, {
    ...prev,
    items,
    lastPoll: lastPoll ? (lastPoll instanceof Date ? lastPoll.toISOString() : lastPoll) : prev.lastPoll || null,
  })
}

function formatPresence(other, presenceMap = {}) {
  if (other?.id && presenceMap[other.id]) return { label: 'online agora', color: '#00d4aa' }
  const seen = [other?.last_active_at, other?.last_seen_at].filter(Boolean).sort().pop()
  if (seen) {
    const delta = Date.now() - new Date(seen).getTime()
    if (delta <= 4 * 60 * 1000) return { label: 'online agora', color: '#00d4aa' }
    if (delta <= 10 * 60 * 1000) return { label: 'ativo há poucos min', color: '#74c0fc' }
  }
  return { label: 'offline', color: '#7a7a9a' }
}

function ConvItem({
  conv,
  onOpen,
  onOpenStory,
  story,
  favorite,
  muted,
  onToggleFavorite,
  onDelete,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  presenceMap = {},
}) {
  const other = conv.other_profile
  const initials = other?.username?.slice(0, 2).toUpperCase() || '??'
  const hasUnread = conv.unread_count > 0
  const lastMsg = conv.last_message
  const presence = formatPresence(other, presenceMap)
  const lastTime = lastMsg
    ? new Date(lastMsg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null

  const preview = getMessagePreview(lastMsg)
  const storyRingStyle = story
    ? {
        padding: 3,
        borderRadius: 999,
        background: story.has_unseen
          ? 'linear-gradient(135deg, #00b8ff, #6c63ff, #00d4aa)'
          : 'linear-gradient(135deg, rgba(0,184,255,0.45), rgba(108,99,255,0.38))',
        boxShadow: story.has_unseen ? '0 0 0 1px rgba(0,184,255,0.4), 0 0 18px rgba(0,184,255,0.36)' : '0 0 0 1px rgba(0,184,255,0.18)',
      }
    : null

  return (
    <motion.button
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => onOpen(other)}
      className={`w-full flex items-center gap-3 px-4 py-3 transition-all duration-150 text-left ${
        hasUnread ? 'bg-zone-accent/5 hover:bg-zone-accent/10' : 'hover:bg-zone-surface'
      }`}
    >
      {selectionMode && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onToggleSelect?.(conv.id)
          }}
          className="p-1 text-zone-muted hover:text-zone-text flex-shrink-0"
          title={selected ? 'Desmarcar' : 'Selecionar'}
        >
          {selected ? <CheckSquare2 className="w-4 h-4 text-zone-accent" /> : <Square className="w-4 h-4" />}
        </button>
      )}

      <div className="relative flex-shrink-0">
        <div
          onClick={(event) => {
            if (!story) return
            event.stopPropagation()
            onOpenStory?.(story)
          }}
          className={story ? 'cursor-pointer' : 'cursor-default'}
          style={storyRingStyle || { background: 'transparent', borderRadius: 999, padding: 0 }}
        >
          <div
            className="w-12 h-12 rounded-full flex items-center justify-center text-sm font-display font-bold text-white"
            style={{ background: other?.avatar_signed_url ? '#0a0a0f' : (other?.avatar_color || '#6c63ff') }}
          >
            {other?.avatar_signed_url ? (
              <img loading="lazy" decoding="async" src={other.avatar_signed_url} alt={other?.username || 'avatar'} className="w-full h-full object-cover rounded-full" />
            ) : initials}
          </div>
        </div>
        <div
          className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-zone-bg online-dot"
          style={{ background: presence.color }}
        />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {favorite && <Star className="w-3.5 h-3.5 text-[#ffd166] fill-[#ffd166] flex-shrink-0" />}
            <span className={`text-sm font-body truncate ${hasUnread ? 'text-zone-text font-semibold' : 'text-zone-text font-medium'}`}>
              {other?.username || 'Usuário'}
            </span>
            {conv.intent === 'adult' && (
              <span className="text-[9px] font-body font-bold text-[#ffb8b8] bg-[#ff4d5e]/15 border border-[#ff4d5e]/30 rounded-full px-1.5 py-0.5 flex-shrink-0">+18</span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {muted && <VolumeX className="w-3.5 h-3.5 text-zone-muted" />}
            {lastTime && (
              <span className={`text-[10px] font-body ${hasUnread ? 'text-zone-accent' : 'text-zone-muted'}`}>
                {lastTime}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className={`text-xs font-body truncate ${hasUnread ? 'text-zone-text' : 'text-zone-muted'}`}>
              {preview}
            </p>
            <p className="text-[10px] font-body mt-0.5" style={{ color: presence.color }}>
              {presence.label}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {!selectionMode && (
              <>
                <button
                  onClick={(event) => {
                    event.stopPropagation()
                    onDelete?.(conv.id)
                  }}
                  className="p-1.5 text-zone-muted hover:text-zone-coral transition-colors"
                  title="Excluir conversa da lista"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={(event) => {
                    event.stopPropagation()
                    onToggleFavorite(other?.id)
                  }}
                  className="p-1.5 text-zone-muted hover:text-[#ffd166] transition-colors"
                  title={favorite ? 'Remover favorito' : 'Favoritar conversa'}
                >
                  <Star className={`w-3.5 h-3.5 ${favorite ? 'fill-[#ffd166] text-[#ffd166]' : ''}`} />
                </button>
              </>
            )}
            {hasUnread && (
              <div className="min-w-[18px] h-[18px] bg-zone-accent rounded-full flex items-center justify-center px-1">
                <span className="text-[10px] text-white font-mono font-bold">
                  {conv.unread_count > 9 ? '9+' : conv.unread_count}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.button>
  )
}

function GroupItem({ entry, onOpen, onDelete, selectionMode = false, selected = false, onToggleSelect }) {
  const group = entry.group
  const lastMsg = entry.last_message
  const lastTime = lastMsg
    ? new Date(lastMsg.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null
  const preview = lastMsg
    ? getMessagePreview(lastMsg)
    : entry.is_member ? 'Sem mensagens ainda' : 'Toque para abrir o grupo'

  return (
    <motion.button
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      onClick={() => onOpen(group)}
      className="w-full flex items-center gap-3 px-4 py-3 transition-all duration-150 text-left hover:bg-zone-surface"
    >
      {selectionMode && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onToggleSelect?.(entry.id)
          }}
          className="p-1 text-zone-muted hover:text-zone-text flex-shrink-0"
          title={selected ? 'Desmarcar' : 'Selecionar'}
        >
          {selected ? <CheckSquare2 className="w-4 h-4 text-zone-accent" /> : <Square className="w-4 h-4" />}
        </button>
      )}

      <div className="w-12 h-12 rounded-2xl bg-zone-accent/10 border border-zone-accent/20 flex items-center justify-center text-zone-accent flex-shrink-0">
        <Users className="w-5 h-5" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2 mb-0.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-body truncate text-zone-text font-medium">
              {group?.name || 'Grupo'}
            </span>
            {group?.topic === 'adulto' && (
              <span className="text-[9px] font-body font-bold text-[#ffb8b8] bg-[#ff4d5e]/15 border border-[#ff4d5e]/30 rounded-full px-1.5 py-0.5 flex-shrink-0">+18</span>
            )}
          </div>
          {lastTime && (
            <span className="text-[10px] font-body text-zone-muted flex-shrink-0">
              {lastTime}
            </span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-body truncate text-zone-muted">
              {preview}
            </p>
            <p className="text-[10px] font-body mt-0.5 text-zone-muted">
              {entry.is_member ? 'grupo ativo' : 'grupo visitado'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {!selectionMode && (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onDelete?.(entry.id)
                }}
                className="p-1.5 text-zone-muted hover:text-zone-coral transition-colors"
                title="Excluir grupo da lista"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
            <span className="text-[10px] font-body text-zone-muted flex-shrink-0">
              {group?.member_count || 0}/{group?.max_members || 0}
            </span>
          </div>
        </div>
      </div>
    </motion.button>
  )
}

export default function ConversationList({ profile, onOpenChat, onOpenGroup, onBack, presenceMap = {} }) {
  const cachedState = profile?.id ? inboxCache.get(profile.id) : null
  const [items, setItems] = useState(() => cachedState?.items || [])
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(() => !cachedState?.items?.length)
  const [refreshing, setRefreshing] = useState(false)
  const [lastPoll, setLastPoll] = useState(() => cachedState?.lastPoll ? new Date(cachedState.lastPoll) : null)
  const [pushEnabled, setPushEnabled] = useState(false)
  const [favoriteIds, setFavoriteIds] = useState(() => getFavoriteConversationIds(profile?.id))
  const [mutedIds, setMutedIds] = useState(() => getMutedConversationIds(profile?.id))
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState([])
  const [storiesByOwnerId, setStoriesByOwnerId] = useState({})
  const [activeStoryOwnerId, setActiveStoryOwnerId] = useState(null)
  const pollRef = useRef(null)
  const mountedRef = useRef(true)
  const heavyCacheRef = useRef({ at: 0, profileId: null, profileById: {}, storyMap: {}, groupEntries: [] })

  useEffect(() => {
    mountedRef.current = true
    setFavoriteIds(getFavoriteConversationIds(profile?.id))
    setMutedIds(getMutedConversationIds(profile?.id))
    const nextCachedState = profile?.id ? inboxCache.get(profile.id) : null
    if (nextCachedState?.items?.length) {
      setItems(nextCachedState.items)
      setLastPoll(nextCachedState.lastPoll ? new Date(nextCachedState.lastPoll) : null)
      setLoading(false)
      fetchItems(true)
    } else {
      setItems([])
      setLastPoll(null)
      setLoading(true)
      fetchItems()
    }
    startPolling()
    checkPushPermission()
    return () => {
      mountedRef.current = false
      stopPolling()
    }
  }, [profile?.id])

  function startPolling() {
    stopPolling()
    pollRef.current = startVisiblePolling(() => {
      if (mountedRef.current) fetchItems(true)
    }, POLL_INTERVAL)
  }

  function stopPolling() {
    if (pollRef.current) {
      pollRef.current()
      pollRef.current = null
    }
  }

  async function fetchItems(silent = false) {
    if (silent) setRefreshing(true)
    else setLoading(true)
    try {
      let { data: convData, error } = await supabase
        .from('conversations')
        .select('id, user_a, user_b, intent, created_at')
        .or(`user_a.eq.${profile.id},user_b.eq.${profile.id}`)
        .order('created_at', { ascending: false })

      if (error && String(error.message || '').includes('intent')) {
        ;({ data: convData, error } = await supabase
          .from('conversations')
          .select('id, user_a, user_b, created_at')
          .or(`user_a.eq.${profile.id},user_b.eq.${profile.id}`)
          .order('created_at', { ascending: false }))
      }

      if (error || !convData || !mountedRef.current) return

      const heavyCache = heavyCacheRef.current
      if (heavyCache.profileId !== profile.id) {
        heavyCacheRef.current = { at: 0, profileId: profile.id, profileById: {}, storyMap: {}, groupEntries: [] }
      }
      const heavy = !silent || Date.now() - heavyCacheRef.current.at > HEAVY_REFRESH_MS

      // Perfis de todos os outros usuarios em 1 query (em vez de 1 por conversa)
      const otherIds = [...new Set(convData.map((conv) => (conv.user_a === profile.id ? conv.user_b : conv.user_a)))]
      const profileById = heavy ? {} : { ...heavyCacheRef.current.profileById }
      const missingIds = otherIds.filter((id) => !profileById[id])
      if (missingIds.length > 0) {
        const { data: otherProfiles } = await supabase
          .from('profiles')
          .select('id, username, avatar_color, avatar_url, gender, last_seen_at, last_active_at')
          .in('id', missingIds)
        for (const p of otherProfiles || []) profileById[p.id] = p
      }
      heavyCacheRef.current.profileById = profileById

      // Ultima mensagem + nao lidas de todas as conversas em 1 RPC (fallback: queries por conversa)
      const summaryByConv = {}
      let summariesOk = false
      if (convData.length > 0 && !summaryRpcMissing) {
        const { data: summaries, error: summaryError } = await supabase.rpc('get_conversation_summaries')
        if (summaryError) {
          summaryRpcMissing = true
        } else {
          summariesOk = true
          for (const row of summaries || []) summaryByConv[row.conversation_id] = row
        }
      }

      const conversationEntries = await Promise.all(
        convData.map(async (conv) => {
          const otherId = conv.user_a === profile.id ? conv.user_b : conv.user_a
          const otherProfile = profileById[otherId] || null

          let lastMsg = null
          let unreadCount = 0
          if (summariesOk) {
            const summary = summaryByConv[conv.id]
            lastMsg = summary?.last_message || null
            unreadCount = summary?.unread_count || 0
          } else {
            const { data: lastMsgs } = await supabase
              .from('messages')
              .select('id, content, type, created_at, sender_id, read_by')
              .eq('conversation_id', conv.id)
              .order('created_at', { ascending: false })
              .limit(1)
            lastMsg = lastMsgs?.[0] || null

            const { count } = await supabase
              .from('messages')
              .select('id', { count: 'exact', head: true })
              .eq('conversation_id', conv.id)
              .neq('sender_id', profile.id)
              .not('read_by', 'cs', `{"${profile.id}"}`)
            unreadCount = count || 0
          }

          return {
            ...conv,
            type: 'conversation',
            other_profile: otherProfile ? {
              ...otherProfile,
              avatar_signed_url: await resolveAvatarCached(otherProfile.avatar_url),
              intent: conv.intent || 'normal',
            } : otherProfile,
            last_message: lastMsg,
            unread_count: unreadCount,
            sort_time: lastMsg?.created_at || conv.created_at,
          }
        })
      )

      let storyMap = heavyCacheRef.current.storyMap
      let groupEntries = heavyCacheRef.current.groupEntries
      if (heavy) {
      storyMap = await loadVisibleStoriesForOwners(
        profile.id,
        conversationEntries.map((entry) => entry.other_profile?.id).filter(Boolean),
      )

      const { data: memberships } = await supabase
        .from('region_group_members')
        .select('group_id, region_groups(*)')
        .eq('user_id', profile.id)

      const memberGroups = (memberships || []).map((row) => row.region_groups).filter(Boolean)
      const recentGroupIds = getRecentGroupIds(profile.id).filter((id) => !memberGroups.some((group) => group.id === id))

      let recentGroups = []
      if (recentGroupIds.length > 0) {
        const { data } = await supabase
          .from('region_groups')
          .select('*')
          .in('id', recentGroupIds)
          .eq('is_active', true)
        recentGroups = data || []
      }

      const uniqueGroups = [...memberGroups, ...recentGroups].filter(
        (group, index, arr) => group && arr.findIndex((item) => item.id === group.id) === index
      )

      groupEntries = await Promise.all(
        uniqueGroups.map(async (group) => {
          let lastMessage = null
          try {
            const { data: lastMsgs } = await supabase
              .from('group_messages')
              .select('id, content, type, created_at, sender_id')
              .eq('group_id', group.id)
              .order('created_at', { ascending: false })
              .limit(1)
            lastMessage = lastMsgs?.[0] || null
          } catch {
            lastMessage = null
          }

          return {
            id: `group:${group.id}`,
            type: 'group',
            group,
            last_message: lastMessage,
            unread_count: 0,
            is_member: memberGroups.some((item) => item.id === group.id),
            sort_time: lastMessage?.created_at || group.last_activity_at || group.created_at,
          }
        })
      )

      heavyCacheRef.current = { ...heavyCacheRef.current, at: Date.now(), storyMap, groupEntries }
      }

      if (!mountedRef.current) return

      const favorites = getFavoriteConversationIds(profile.id)
      const sorted = [...conversationEntries, ...groupEntries].sort((a, b) => {
        if (a.type === 'conversation' && b.type === 'conversation') {
          const aFav = favorites.includes(a.other_profile?.id)
          const bFav = favorites.includes(b.other_profile?.id)
          if (aFav !== bFav) return aFav ? -1 : 1
        }
        return new Date(b.sort_time) - new Date(a.sort_time)
      })
      const hiddenState = getHiddenInboxState(profile.id)
      const nextHiddenState = { ...hiddenState }
      const visibleItems = sorted.filter((item) => {
        const hiddenAt = Number(hiddenState[item.id] || 0)
        if (!hiddenAt) return true
        const itemTime = new Date(item.sort_time || item.created_at || 0).getTime()
        if (itemTime > hiddenAt) {
          delete nextHiddenState[item.id]
          return true
        }
        return false
      })

      if (JSON.stringify(nextHiddenState) !== JSON.stringify(hiddenState)) {
        setHiddenInboxState(profile.id, nextHiddenState)
      }

      const nextLastPoll = new Date()
      const nextMutedIds = getMutedConversationIds(profile.id)

      syncInboxCache(profile.id, visibleItems, nextLastPoll)

      setFavoriteIds(favorites)
      setMutedIds(nextMutedIds)
      setStoriesByOwnerId(storyMap)
      setItems(visibleItems)
      setLastPoll(nextLastPoll)
    } catch (err) {
      console.error('Erro ao buscar mensagens:', err)
    } finally {
      if (!mountedRef.current) return
      if (silent) setRefreshing(false)
      else setLoading(false)
    }
  }

  async function checkPushPermission() {
    if ('Notification' in window) setPushEnabled(Notification.permission === 'granted')
  }

  async function requestPush() {
    if (!isPushSupported()) {
      toast.error('Esse navegador não suporta push completo')
      return
    }
    const permission = await Notification.requestPermission()
    setPushEnabled(permission === 'granted')
    const nextPrefs = { ...getNotificationPrefs(profile), browserEnabled: permission === 'granted' }
    saveNotificationPrefs(profile.id, nextPrefs)
    if (permission === 'granted') {
      await syncPushSubscription(profile, true).catch(() => {})
    }
  }

  function toggleFavorite(targetId) {
    const next = !favoriteIds.includes(targetId)
    setConversationFavorited(profile.id, targetId, next)
    setFavoriteIds(getFavoriteConversationIds(profile.id))
    setItems((prev) => {
      const updated = [...prev]
      updated.sort((a, b) => {
        if (a.type === 'conversation' && b.type === 'conversation') {
          const aFav = getFavoriteConversationIds(profile.id).includes(a.other_profile?.id)
          const bFav = getFavoriteConversationIds(profile.id).includes(b.other_profile?.id)
          if (aFav !== bFav) return aFav ? -1 : 1
        }
        return new Date(b.sort_time) - new Date(a.sort_time)
      })
      syncInboxCache(profile.id, updated, lastPoll)
      return updated
    })
  }

  function hideInboxItems(ids) {
    if (!ids.length) return
    const nextHiddenState = { ...getHiddenInboxState(profile.id) }
    const hiddenAt = Date.now()
    ids.forEach((id) => {
      nextHiddenState[id] = hiddenAt
    })
    setHiddenInboxState(profile.id, nextHiddenState)
    setItems((prev) => {
      const nextItems = prev.filter((item) => !ids.includes(item.id))
      syncInboxCache(profile.id, nextItems, lastPoll)
      return nextItems
    })
    setSelectedIds((prev) => prev.filter((id) => !ids.includes(id)))
  }

  function deleteSingle(id) {
    hideInboxItems([id])
    toast.success('Chat removido da lista')
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id])
  }

  function toggleSelectAll() {
    if (selectedIds.length === filteredItems.length) {
      setSelectedIds([])
      return
    }
    setSelectedIds(filteredItems.map((item) => item.id))
  }

  function deleteSelected() {
    if (!selectedIds.length) return
    hideInboxItems(selectedIds)
    setSelectionMode(false)
    toast.success(`${selectedIds.length} chat${selectedIds.length !== 1 ? 's' : ''} removido${selectedIds.length !== 1 ? 's' : ''} da lista`)
  }

  const totalUnread = items.reduce((sum, item) => sum + (item.unread_count || 0), 0)
  const notifyModeLabel = getNotificationPrefs(profile).mode === 'focused'
    ? 'Favoritos e conversas respondidas'
    : 'Todas as conversas'
  const normalizedQuery = searchQuery.trim().toLowerCase()
  const filteredItems = useMemo(() => {
    if (!normalizedQuery) return items
    return items.filter((item) => {
      if (item.type === 'group') {
        const groupName = (item.group?.name || '').toLowerCase()
        const groupTopic = (item.group?.topic || '').toLowerCase()
        const preview = getMessagePreview(item.last_message || null).toLowerCase()
        return groupName.includes(normalizedQuery) || groupTopic.includes(normalizedQuery) || preview.includes(normalizedQuery)
      }

      const username = (item.other_profile?.username || '').toLowerCase()
      const preview = getMessagePreview(item.last_message || null).toLowerCase()
      return username.includes(normalizedQuery) || preview.includes(normalizedQuery)
    })
  }, [items, normalizedQuery])
  const allSelected = filteredItems.length > 0 && selectedIds.length === filteredItems.length
  const activeStoryGroup = activeStoryOwnerId ? storiesByOwnerId[activeStoryOwnerId] : null
  const [activeStoryIndex, setActiveStoryIndex] = useState(0)

  async function openStory(storyGroup) {
    if (!storyGroup?.items?.length) return
    const nextIndex = getFirstUnseenStoryIndex(storyGroup)
    const story = storyGroup.items[nextIndex]
    setActiveStoryOwnerId(storyGroup.owner_id)
    setActiveStoryIndex(nextIndex)
    if (!story?.has_viewed) {
      try {
        await markStoryViewed(story.id, profile.id)
        setStoriesByOwnerId((prev) => ({
          ...prev,
          [storyGroup.owner_id]: applyViewedToStoryGroup(prev[storyGroup.owner_id], story.id),
        }))
      } catch (err) {
        console.error('openStory:', err)
      }
    }
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-zone-bg">
      <div className="flex items-center justify-between px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onBack} className="p-1.5 text-zone-muted hover:text-zone-text transition-colors">
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-zone-text">Mensagens</h2>
            {lastPoll && (
              <p className="text-zone-muted text-[10px] font-body">
                atualizado {lastPoll.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          {selectionMode && (
            <>
              <button
                onClick={toggleSelectAll}
                title={allSelected ? 'Desmarcar todos' : 'Selecionar todos'}
                className="p-2 text-zone-muted hover:text-zone-text transition-colors"
              >
                {allSelected ? <CheckSquare2 className="w-4 h-4 text-zone-accent" /> : <Square className="w-4 h-4" />}
              </button>
              <button
                onClick={deleteSelected}
                disabled={!selectedIds.length}
                title="Excluir selecionados"
                className="p-2 text-zone-muted hover:text-zone-coral disabled:opacity-30 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </>
          )}
          <button
            onClick={() => {
              setSelectionMode((prev) => !prev)
              setSelectedIds([])
            }}
            title={selectionMode ? 'Fechar seleção' : 'Selecionar conversas'}
            className={`p-2 transition-colors ${selectionMode ? 'text-zone-accent' : 'text-zone-muted hover:text-zone-text'}`}
          >
            <CheckSquare2 className="w-4 h-4" />
          </button>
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
          <button onClick={() => fetchItems()} className="p-2 text-zone-muted hover:text-zone-text transition-colors">
            <RefreshCw className={`w-4 h-4 ${(loading || refreshing) ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="h-0.5 bg-zone-border relative overflow-hidden">
        <motion.div
          className="absolute top-0 left-0 h-full bg-zone-accent/40"
          initial={{ width: '0%' }}
          animate={{ width: '100%' }}
          transition={{ duration: POLL_INTERVAL / 1000, ease: 'linear', repeat: Infinity }}
          key={lastPoll?.getTime()}
        />
      </div>

      <div className="px-4 py-3 border-b border-zone-border bg-zone-surface/70 flex-shrink-0">
        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-zone-border bg-zone-card">
          <Search className="w-4 h-4 text-zone-muted flex-shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Buscar chats abertos"
            className="flex-1 bg-transparent outline-none text-sm font-body text-zone-text placeholder:text-zone-muted"
          />
        </label>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-zone-border/50">
        {loading && !items.length ? (
          <div className="flex flex-col items-center justify-center h-full gap-3">
            <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-zone-muted text-sm font-body">Carregando conversas...</p>
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 px-8 text-center">
            <div className="w-16 h-16 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
              <MessageCircle className="w-8 h-8 text-zone-muted" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-medium">Nenhuma conversa ainda</p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Selecione uma área no mapa e chame alguém para conversar
              </p>
            </div>
            <button onClick={onBack} className="btn-primary text-sm">
              Ir para o mapa
            </button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-4 px-8 text-center">
            <div className="w-16 h-16 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
              <Search className="w-8 h-8 text-zone-muted" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-medium">Nenhum chat encontrado</p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Tente buscar pelo nome da pessoa, grupo ou pela última mensagem
              </p>
            </div>
          </div>
        ) : (
          <AnimatePresence>
            {filteredItems.map((item, index) => (
              <motion.div key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: index * 0.04 }}>
                {item.type === 'group' ? (
                  <GroupItem
                    entry={item}
                    onOpen={selectionMode ? () => toggleSelect(item.id) : onOpenGroup}
                    onDelete={deleteSingle}
                    selectionMode={selectionMode}
                    selected={selectedIds.includes(item.id)}
                    onToggleSelect={toggleSelect}
                  />
                ) : (
                  <ConvItem
                    conv={item}
                    onOpen={selectionMode ? () => toggleSelect(item.id) : onOpenChat}
                    onOpenStory={openStory}
                    story={storiesByOwnerId[item.other_profile?.id] || null}
                    presenceMap={presenceMap}
                    favorite={favoriteIds.includes(item.other_profile?.id)}
                    muted={mutedIds.includes(item.other_profile?.id)}
                    onToggleFavorite={toggleFavorite}
                    onDelete={deleteSingle}
                    selectionMode={selectionMode}
                    selected={selectedIds.includes(item.id)}
                    onToggleSelect={toggleSelect}
                  />
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        )}
      </div>

      <div className="px-4 py-2 border-t border-zone-border/50 flex items-center justify-center gap-1.5">
        <div className="w-1.5 h-1.5 bg-zone-teal rounded-full" />
        <p className="text-zone-muted text-[10px] font-body">
          Atualizando a cada 10s · Notificações: {notifyModeLabel}
        </p>
      </div>

      {activeStoryGroup && (
        <StoryViewer
          stories={activeStoryGroup.items}
          initialIndex={activeStoryIndex}
          onClose={() => setActiveStoryOwnerId(null)}
          onStoryChange={async (story, index) => {
            setActiveStoryIndex(index)
            if (!story?.has_viewed) {
              try {
                await markStoryViewed(story.id, profile.id)
                setStoriesByOwnerId((prev) => ({
                  ...prev,
                  [activeStoryGroup.owner_id]: applyViewedToStoryGroup(prev[activeStoryGroup.owner_id], story.id),
                }))
              } catch (err) {
                console.error('markStoryViewed:', err)
              }
            }
          }}
          onToggleLike={async (story) => {
            const nextLiked = await toggleStoryLike(story.id, profile.id, story.liked)
            setStoriesByOwnerId((prev) => ({
              ...prev,
              [activeStoryGroup.owner_id]: applyLikeToStoryGroup(prev[activeStoryGroup.owner_id], story.id, nextLiked),
            }))
          }}
          onHideOwner={async (story) => {
            await hideStoryOwner(profile.id, story.user_id)
            setStoriesByOwnerId((prev) => {
              const next = { ...prev }
              delete next[story.user_id]
              return next
            })
            setActiveStoryOwnerId(null)
          }}
          onReport={async (story, reason) => {
            let { error } = await supabase.from('reports').insert({
              reporter_id: profile.id,
              reported_user_id: story.user_id,
              reason,
              target_type: 'story',
              staff_note: `story:${story.id}`,
            })
            if (error && String(error.message || '').includes('target_type')) {
              ;({ error } = await supabase.from('reports').insert({
                reporter_id: profile.id,
                reported_user_id: story.user_id,
                reason,
              }))
            }
            if (error) throw error
            toast.success('Denúncia enviada')
          }}
          canHide
        />
      )}
    </div>
  )
}


