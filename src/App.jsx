import React, { Suspense, lazy, useState, useEffect, useRef } from 'react'
import { supabase, supabaseConfigError } from './lib/supabaseClient'
import { startVisiblePolling, getCachedSignedUrl } from './lib/polling'
import LegalPage, { getLegalPage } from './components/LegalPage.jsx'
import { Flame, LogOut, Users2 } from 'lucide-react'
import { toast } from 'sonner'
import { getLandingPage, applySeo } from './lib/seo'
import {
  getNotificationPrefs,
  isConversationEngaged,
  isConversationFavorited,
  isConversationMuted,
  saveNotificationPrefs,
} from './lib/chatPrefs'
import {
  isPushSupported,
  removePushSubscription,
  syncPushSubscription,
} from './lib/pushNotifications'

// Cada tela baixa so quando abre (94% do acesso e celular): quem chega pela
// /chat-18 nao baixa mural, perfil, mensagens etc.
const SeoLandingPage = lazy(() => import('./components/SeoLandingPage.jsx'))
const AdultLandingPage = lazy(() => import('./components/AdultLandingPage.jsx'))
const ConversationList = lazy(() => import('./components/ConversationList.jsx'))
const ProfilePage = lazy(() => import('./components/ProfilePage.jsx'))
const CommunityPage = lazy(() => import('./components/CommunityPage.jsx'))
const Sala18Page = lazy(() => import('./components/Sala18Page.jsx'))
const LoginPage = lazy(() => import('./components/LoginPage.jsx'))
const OnboardingFlow = lazy(() => import('./components/OnboardingFlow.jsx'))
const ChatPage = lazy(() => import('./components/ChatPage.jsx'))
const GroupChatPage = lazy(() => import('./components/GroupChatPage.jsx'))
const StaffPage = lazy(() => import('./components/StaffPage.jsx'))
const WelcomePage = lazy(() => import('./components/WelcomePage.jsx'))

const WELCOME_PATH = '/bem-vindo'

const UNREAD_POLL_MS = 45000
const FIRST_RUN_TUTORIAL_KEY = 'zonechat-first-run-tutorial-v1'

function playNotificationBeep() {
  if (typeof window === 'undefined') return
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext
  if (!AudioContextCtor) return
  try {
    const ctx = new AudioContextCtor()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.2)
    osc.onended = () => {
      ctx.close().catch(() => {})
    }
  } catch {
    // WebAudio can be blocked until a user interaction.
  }
}

function notificationBodyForMessageType(type, fallbackText = '') {
  if (type === 'image') return 'Nova foto recebida'
  if (type === 'video') return 'Novo vídeo recebido'
  if (type === 'audio') return 'Novo áudio recebido'
  return fallbackText || 'Nova mensagem recebida'
}

function formatPushToastMessage(payload) {
  const title = String(payload?.title || '').trim()
  const body = String(payload?.body || '').trim()
  if (title && body && title !== 'ZoneChat') return `${title}: ${body}`
  return body || title || 'Nova mensagem recebida'
}

function getTutorialStorageKey(userId) {
  return `${FIRST_RUN_TUTORIAL_KEY}:${userId || 'guest'}`
}

function tutorialTargetTab(step) {
  if (step === 'community-nav-intro' || step === 'community-nav' || step === 'community-post-intro' || step === 'community-post') return 'community'
  if (step === 'profile-nav-intro' || step === 'profile-nav' || step === 'profile-fields') return 'profile'
  return null
}

function TutorialOverlay({ step, onSkip, onNext }) {
  if (!step) return null

  const copy = {
    'community-nav-intro': {
      title: 'Veja a Comunidade',
      body: 'Aqui você consegue aparecer para mais gente. Toque em OK e depois clique no botão Comunidade destacado abaixo.',
      action: 'OK, vamos lá',
    },
    'community-nav': {
      title: 'Abra a Comunidade',
      body: 'Agora toque em Comunidade para abrir o mural.',
      action: null,
    },
    'community-post': {
      title: 'Faça seu primeiro post',
      body: 'Escreva algo curto sobre sua região, o que procura ou um assunto para puxar conversa. Isso ajuda outras pessoas a te notar.',
      action: 'Agora ver meu perfil',
    },
    'community-post-intro': {
      title: 'Agora faça seu primeiro post',
      body: 'Quando você tocar em OK, o campo vai ficar livre para escrever sem esse fundo desfocado.',
      action: 'OK, escrever agora',
    },
    'profile-nav-intro': {
      title: 'Complete seu perfil',
      body: 'Antes de continuar, vale completar seu perfil. Toque em OK e depois clique no botão Perfil destacado.',
      action: 'OK, entendi',
    },
    'profile-nav': {
      title: 'Abra seu Perfil',
      body: 'Agora toque em Perfil para editar seus dados.',
      action: null,
    },
    'profile-fields': {
      title: 'Idade, bio e fotos',
      body: 'Preencha sua idade, uma bio curta e envie fotos para passar mais confiança e contexto.',
      action: 'Concluir tutorial',
    },
  }[step]

  if (!copy) return null
  const actionPhase = step === 'community-nav' || step === 'community-post' || step === 'profile-nav' || step === 'profile-fields'

  return (
    <>
      {!actionPhase && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 6, 10, 0.38)',
            backdropFilter: 'blur(2px)',
            WebkitBackdropFilter: 'blur(2px)',
            pointerEvents: 'none',
            zIndex: 12000,
          }}
        />
      )}
      <div
        style={{
          position: 'fixed',
          left: '50%',
          bottom: actionPhase ? 84 : '50%',
          transform: actionPhase ? 'translateX(-50%)' : 'translate(-50%, 50%)',
          width: 'min(92vw, 360px)',
          borderRadius: 18,
          border: '1px solid rgba(108,99,255,0.35)',
          background: 'rgba(18,18,28,0.94)',
          boxShadow: '0 18px 50px rgba(0,0,0,0.45), 0 0 28px rgba(108,99,255,0.18)',
          padding: 16,
          zIndex: 12010,
          pointerEvents: 'auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <p style={{ margin: 0, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontSize: 16, fontWeight: 700 }}>
              {copy.title}
            </p>
            <p style={{ margin: '8px 0 0', color: '#b5b5cb', fontFamily: 'DM Sans, sans-serif', fontSize: 12, lineHeight: 1.55 }}>
              {copy.body}
            </p>
          </div>
          <button
            type="button"
            onClick={onSkip}
            style={{ border: 0, background: 'none', color: '#9f99ff', cursor: 'pointer', fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' }}
          >
            Pular
          </button>
        </div>

        {copy.action && (
          <button
            type="button"
            onClick={onNext}
            style={{
              marginTop: 14,
              width: '100%',
              border: '1px solid rgba(108,99,255,0.35)',
              borderRadius: 12,
              background: 'linear-gradient(135deg, rgba(108,99,255,0.28), rgba(108,99,255,0.14))',
              color: '#f4f4fb',
              padding: '11px 14px',
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {copy.action}
          </button>
        )}
      </div>
    </>
  )
}

function PageFallback() {
  return (
    <div className="min-h-screen bg-zone-bg flex items-center justify-center">
      <div className="w-8 h-8 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

function withSuspense(node) {
  return <Suspense fallback={<PageFallback />}>{node}</Suspense>
}

function TabFallback() {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#0a0a0f' }}>
      <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

function isBannedProfile(record) {
  if (!record?.is_banned) return false
  if (!record.banned_until) return true
  return new Date(record.banned_until).getTime() > Date.now()
}

function BannedScreen({ profile }) {
  return (
    <div className="min-h-screen bg-zone-bg flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-zone-card border border-zone-border rounded-2xl p-5 text-center">
        <p className="text-zone-coral text-sm font-body font-bold">Conta suspensa</p>
        <h1 className="text-zone-text text-xl font-display font-bold mt-2">Seu acesso ao ZoneChat foi limitado</h1>
        <p className="text-zone-muted text-sm font-body mt-3">
          Motivo: {profile?.ban_reason || 'violação dos Termos de Uso'}
        </p>
        <button
          onClick={() => supabase.auth.signOut()}
          className="btn-primary w-full mt-5"
        >
          Sair
        </button>
      </div>
    </div>
  )
}

function StaffStatusScreen({ title, message }) {
  return (
    <div className="min-h-screen bg-zone-bg flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-zone-card border border-zone-border rounded-2xl p-5 text-center">
        <div className="w-8 h-8 border-2 border-zone-accent border-t-transparent rounded-full animate-spin mx-auto" />
        <h1 className="text-zone-text text-lg font-display font-bold mt-4">{title}</h1>
        <p className="text-zone-muted text-sm font-body mt-2">{message}</p>
      </div>
    </div>
  )
}

function StaffErrorScreen({ error }) {
  return (
    <div className="min-h-screen bg-zone-bg flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-zone-card border border-zone-border rounded-2xl p-5 text-center">
        <p className="text-zone-coral text-sm font-body font-bold">Erro no /staff</p>
        <h1 className="text-zone-text text-lg font-display font-bold mt-2">O painel não conseguiu renderizar</h1>
        <p className="text-zone-muted text-xs font-mono mt-3 break-words">{error?.message || 'Erro desconhecido'}</p>
        <a href="/" className="btn-primary inline-flex mt-5">Voltar ao app</a>
      </div>
    </div>
  )
}

class StaffErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('staff render error:', error, info)
  }

  render() {
    if (this.state.error) return <StaffErrorScreen error={this.state.error} />
    return this.props.children
  }
}

function IconChat({ active }) {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.6} viewBox="0 0 24 24">
      <path d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
    </svg>
  )
}
function IconSala({ active }) {
  return <Flame className="w-5 h-5" strokeWidth={active ? 2.2 : 1.6} color={active ? '#ff4d6d' : 'currentColor'} />
}
function IconCommunity({ active }) {
  return <Users2 className="w-5 h-5" strokeWidth={active ? 2 : 1.6} />
}
function IconProfile({ active }) {
  return (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={active ? 2 : 1.6} viewBox="0 0 24 24">
      <circle cx="12" cy="8" r="4" /><path d="M20 21a8 8 0 10-16 0" />
    </svg>
  )
}

const TABS = [
  { id: 'sala',      label: 'Sala +18',  Icon: IconSala },
  { id: 'community', label: 'Mural',     Icon: IconCommunity },
  { id: 'convs',     label: 'Mensagens', Icon: IconChat },
  { id: 'profile',   label: 'Perfil',    Icon: IconProfile },
]

async function resolveAvatarUrl(value) {
  if (!value) return null

  // Tenta assinar o valor como veio primeiro — é assim que a Comunidade e o
  // Chat resolvem avatar e funciona pra eles, então evita depender de o
  // caminho começar exatamente com "avatars/".
  const direct = await getCachedSignedUrl(supabase, 'media', value)
  if (direct) return direct

  // Se falhou, pode ser que "value" seja uma URL completa (já assinada antes,
  // ou pública) em vez de um caminho cru — extrai só o caminho dentro do
  // bucket "media" e tenta assinar de novo.
  let normalized = value
  const storageMarker = '/storage/v1/object/'
  const storageIndex = normalized.indexOf(storageMarker)
  if (storageIndex >= 0) {
    const rest = normalized.slice(storageIndex + storageMarker.length)
    const mediaMarker = '/media/'
    const mediaIndex = rest.indexOf(mediaMarker)
    if (mediaIndex >= 0) normalized = rest.slice(mediaIndex + mediaMarker.length)
  }
  if (normalized === value) return null

  return getCachedSignedUrl(supabase, 'media', normalized)
}

// Muita gente nunca define um "avatar" propriamente, só sobe fotos em
// "Fotos do perfil". Se não tem avatar_url, usa a primeira foto aprovada
// como foto de exibição, em vez de cair sempre nas iniciais.
async function resolveDisplayAvatarUrl(userId, avatarUrlValue) {
  const direct = await resolveAvatarUrl(avatarUrlValue)
  if (direct) return direct
  if (!userId) return null
  try {
    const { data } = await supabase
      .from('profile_photos')
      .select('storage_path')
      .eq('user_id', userId)
      .eq('status', 'approved')
      .order('position', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (!data?.storage_path) return null
    return getCachedSignedUrl(supabase, 'media', data.storage_path)
  } catch (err) {
    if (!String(err?.message || '').includes('profile_photos')) {
      console.error('resolveDisplayAvatarUrl:', err)
    }
    return null
  }
}

export default function App() {
  const landingPage = getLandingPage(window.location.pathname)
  const legalPage = getLegalPage(window.location.pathname)
  const staffRoute = window.location.pathname === '/staff'
  const [mode, setMode] = useState('loading')
  const [authRecoveryMode, setAuthRecoveryMode] = useState(false)
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [chatTarget, setChatTarget] = useState(null)
  const [groupTarget, setGroupTarget] = useState(null)
  // Quem chega pela /chat-18 (busca +18) abre direto na Sala +18.
  const [tab, setTab] = useState(landingPage?.canonical === '/chat-18' ? 'sala' : 'community')
  const [tutorialStep, setTutorialStep] = useState(null)
  // Pagina de sucesso pos-cadastro (/bem-vindo), usada como conversao no Google Ads.
  const [showWelcome, setShowWelcome] = useState(() => window.location.pathname === WELCOME_PATH)

  function openWelcome() {
    window.history.pushState({}, '', WELCOME_PATH)
    setShowWelcome(true)
  }

  function closeWelcome() {
    window.history.replaceState({}, '', '/')
    setShowWelcome(false)
  }

  const [unreadCount, setUnreadCount] = useState(0)
  const [onlineCount, setOnlineCount] = useState(0)
  const [presenceMap, setPresenceMap] = useState({})
  const [notificationPrefs, setNotificationPrefs] = useState({ inAppEnabled: true, browserEnabled: false, mode: 'all' })
  const [profileAvatarUrl, setProfileAvatarUrl] = useState(null)

  const profileRef = useRef(null)
  const tabRef = useRef('community')
  const unreadReadyRef = useRef(false)
  const lastUnreadRef = useRef(0)
  const notificationPrefsRef = useRef(notificationPrefs)
  const modeRef = useRef('loading')
  const chatTargetRef = useRef(null)
  const groupTargetRef = useRef(null)
  const pushSenderNamesRef = useRef({})
  const adultSignupRef = useRef(false)

  function finishFirstRunTutorial() {
    if (profile?.id) {
      localStorage.setItem(getTutorialStorageKey(profile.id), 'done')
    }
    setTutorialStep(null)
  }

  function skipFirstRunTutorial() {
    finishFirstRunTutorial()
  }

  function continueFirstRunTutorial() {
    if (tutorialStep === 'community-nav-intro') {
      setTutorialStep('community-nav')
      return
    }
    if (tutorialStep === 'community-post-intro') {
      setTutorialStep('community-post')
      return
    }
    if (tutorialStep === 'community-post') {
      setTutorialStep('profile-nav-intro')
      return
    }
    if (tutorialStep === 'profile-nav-intro') {
      setTutorialStep('profile-nav')
      return
    }
    if (tutorialStep === 'profile-fields') {
      finishFirstRunTutorial()
    }
  }

  function isRecoveryAuthFlow() {
    const searchParams = new URLSearchParams(window.location.search)
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    return searchParams.get('type') === 'recovery' || hashParams.get('type') === 'recovery'
  }

  if (supabaseConfigError) {
    return (
      <div className="min-h-screen bg-zone-bg flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-zone-card border border-zone-border rounded-2xl p-5 text-center">
          <p className="text-zone-text text-base font-body font-semibold">Configuração ausente</p>
          <p className="text-zone-muted text-sm font-body mt-2">{supabaseConfigError}</p>
          <div className="mt-4 text-left bg-zone-surface border border-zone-border rounded-xl p-3">
            <p className="text-zone-muted text-xs font-mono">VITE_SUPABASE_URL</p>
            <p className="text-zone-muted text-xs font-mono mt-1">VITE_SUPABASE_ANON_KEY</p>
          </div>
        </div>
      </div>
    )
  }

  useEffect(() => { profileRef.current = profile }, [profile])

  // "Online agora": heartbeat barato (1 update a cada 3 min com o app aberto).
  // Online = last_active_at nos ultimos ~4-10 min (Sala +18, chat, mural).
  useEffect(() => {
    if (!profile?.id) return undefined
    const beat = () => { supabase.rpc('touch_active').then(() => {}, () => {}) }
    beat()
    return startVisiblePolling(beat, 3 * 60 * 1000)
  }, [profile?.id])
  useEffect(() => { tabRef.current = tab }, [tab])
  useEffect(() => { notificationPrefsRef.current = notificationPrefs }, [notificationPrefs])
  useEffect(() => { modeRef.current = mode }, [mode])
  useEffect(() => { chatTargetRef.current = chatTarget }, [chatTarget])
  useEffect(() => { groupTargetRef.current = groupTarget }, [groupTarget])

  async function resolvePushSenderName(senderId) {
    if (!senderId) return ''
    if (pushSenderNamesRef.current[senderId]) return pushSenderNamesRef.current[senderId]
    if (chatTargetRef.current?.id === senderId && chatTargetRef.current?.username) {
      pushSenderNamesRef.current[senderId] = chatTargetRef.current.username
      return chatTargetRef.current.username
    }
    if (presenceMap?.[senderId]?.username) {
      pushSenderNamesRef.current[senderId] = presenceMap[senderId].username
      return presenceMap[senderId].username
    }
    try {
      const { data } = await supabase.from('profiles').select('username').eq('id', senderId).single()
      const username = data?.username || ''
      if (username) pushSenderNamesRef.current[senderId] = username
      return username
    } catch {
      return ''
    }
  }

  useEffect(() => {
    let cancelled = false

    async function loadAvatar() {
      const nextAvatarUrl = await resolveAvatarUrl(profile?.avatar_url || null)
      if (!cancelled) setProfileAvatarUrl(nextAvatarUrl)
    }

    loadAvatar()
    return () => { cancelled = true }
  }, [profile?.avatar_url])

  useEffect(() => {
    if (landingPage && (mode === 'landing' || mode === 'login')) applySeo(landingPage)
  }, [landingPage, mode])

  useEffect(() => {
    if (!profile) return
    const params = new URLSearchParams(window.location.search)
    const premiumStatus = params.get('premium_status')
    if (!premiumStatus) return

    if (premiumStatus === 'success') {
      toast.success('Pagamento recebido. Liberando Premium...')
      setTimeout(() => loadProfile(profile.id), 2500)
    } else if (premiumStatus === 'pending') {
      toast.info('Pagamento pendente. O Premium libera quando o Mercado Pago aprovar.')
    } else if (premiumStatus === 'failure') {
      toast.error('Pagamento não concluído.')
    }

    params.delete('premium_status')
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ''}`
    window.history.replaceState({}, '', next)
  }, [profile?.id])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      const recoveryFlow = isRecoveryAuthFlow()
      setSession(session)
      if (recoveryFlow) {
        setAuthRecoveryMode(true)
        setMode('login')
      } else if (session) loadProfile(session.user.id)
      else setMode(staffRoute ? 'login' : landingPage ? 'landing' : 'login')
    })
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const recoveryFlow = event === 'PASSWORD_RECOVERY' || isRecoveryAuthFlow()
      setSession(session)
      if (recoveryFlow) {
        setAuthRecoveryMode(true)
        setMode('login')
      } else if (session) {
        setAuthRecoveryMode(false)
        loadProfile(session.user.id)
      }
      else {
        if (profileRef.current && isPushSupported()) {
          removePushSubscription(profileRef.current).catch(() => {})
        }
        setProfile(null)
        setMode(staffRoute ? 'login' : landingPage ? 'landing' : 'login')
      }
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!profile) return
    setNotificationPrefs(getNotificationPrefs(profile))
    fetchUnread()
    return startVisiblePolling(fetchUnread, UNREAD_POLL_MS)
  }, [profile])

  useEffect(() => {
    if (!profile || !isPushSupported()) return

    let cancelled = false

    async function syncPush() {
      try {
        await syncPushSubscription(profile, notificationPrefs.browserEnabled)
      } catch (err) {
        if (cancelled || !notificationPrefs.browserEnabled) return
        const message = String(err?.message || '')
        if (message === 'push_missing_public_key') {
          toast.error('Configure VITE_WEB_PUSH_PUBLIC_KEY para ativar push real.')
        } else if (message === 'push_permission_denied') {
          toast.error('As notificações do navegador foram bloqueadas.')
        }
      }
    }

    syncPush()
    return () => { cancelled = true }
  }, [profile?.id, notificationPrefs.browserEnabled])

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    async function handlePushMessage(event) {
      if (event.data?.type !== 'zonechat-push') return

      const payload = event.data.payload || {}
      const currentProfile = profileRef.current
      const prefs = notificationPrefsRef.current
      if (!currentProfile || !prefs?.inAppEnabled) return

      const senderId = payload.senderId || null
      const groupId = payload.groupId || null

      if (payload.kind === 'direct_message' && senderId) {
        if (isConversationMuted(currentProfile.id, senderId)) return
        if (prefs.mode === 'focused') {
          const favorite = isConversationFavorited(currentProfile.id, senderId)
          const engaged = isConversationEngaged(currentProfile.id, senderId)
          if (!favorite && !engaged) return
        }
        if (modeRef.current === 'chat' && chatTargetRef.current?.id === senderId) return
      }

      if (payload.kind === 'group_message' && modeRef.current === 'group' && groupTargetRef.current?.id === groupId) {
        return
      }

      const senderName = await resolvePushSenderName(senderId)
      const body = String(payload.body || '').trim()
      const formatted =
        senderName && body && !body.startsWith(`${senderName}:`) && !body.startsWith(`${senderName} enviou`)
          ? `${senderName}: ${body}`
          : formatPushToastMessage(payload)

      toast.info(formatted)
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([120, 70, 140])
      }
      playNotificationBeep()
    }

    navigator.serviceWorker.addEventListener('message', handlePushMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', handlePushMessage)
    }
  }, [])

  useEffect(() => {
    if (!profile || mode !== 'app') return
    const storageKey = getTutorialStorageKey(profile.id)
    if (localStorage.getItem(storageKey) === 'done') {
      setTutorialStep(null)
      return
    }

    setTutorialStep((current) => {
      if (current) return current
      if (tab === 'profile') return 'profile-fields'
      if (tab === 'community') return 'community-post-intro'
      return 'community-nav-intro'
    })
  }, [profile?.id, mode])

  useEffect(() => {
    if (tutorialStep === 'community-nav' && tab === 'community') {
      setTutorialStep('community-post-intro')
    } else if (tutorialStep === 'profile-nav' && tab === 'profile') {
      setTutorialStep('profile-fields')
    }
  }, [tab, tutorialStep])

  // Contador do topo: pessoas online na Sala +18 (RPC agregado, a cada 3 min).
  // Substitui o canal de Presence global, que avisava cada entrada/saida a
  // todos os conectados e era um dos maiores gastos de cota (PLANO.md).
  useEffect(() => {
    if (!profile?.id) return undefined
    const load = () => {
      supabase.rpc('sala18_count').then(({ data }) => {
        const row = Array.isArray(data) ? data[0] : data
        if (row) setOnlineCount(row.online || 0)
      }, () => {})
    }
    load()
    return startVisiblePolling(load, 3 * 60 * 1000)
  }, [profile?.id])

  useEffect(() => {
    if (tab === 'convs') {
      setUnreadCount(0)
      lastUnreadRef.current = 0
    }
  }, [tab])

  async function fetchUnread() {
    const prof = profileRef.current
    if (!prof || tabRef.current === 'convs') return
    try {
      const prefs = notificationPrefsRef.current || getNotificationPrefs(prof)
      const { data: convs } = await supabase
        .from('conversations').select('id, user_a, user_b')
        .or(`user_a.eq.${prof.id},user_b.eq.${prof.id}`)
      if (!convs?.length) {
        setUnreadCount(0)
        lastUnreadRef.current = 0
        unreadReadyRef.current = true
        return
      }
      const otherUserByConversation = Object.fromEntries(
        convs.map((conv) => [conv.id, conv.user_a === prof.id ? conv.user_b : conv.user_a])
      )
      const convIds = convs.map(c => c.id)
      // So a contagem (head: sem linhas no corpo) a cada poll; a mensagem mais nova
      // so e buscada quando o numero sobe, que e quando o toast precisa dela.
      const { count, error: countError } = await supabase
        .from('messages').select('id', { count: 'exact', head: true })
        .in('conversation_id', convIds)
        .neq('sender_id', prof.id)
        .not('read_by', 'cs', `{"${prof.id}"}`)
      if (countError) return
      const nextCount = count || 0
      if (unreadReadyRef.current && nextCount > lastUnreadRef.current) {
        const { data: unreadRows } = await supabase
          .from('messages').select('id, conversation_id, sender_id, type, created_at')
          .in('conversation_id', convIds)
          .neq('sender_id', prof.id)
          .not('read_by', 'cs', `{"${prof.id}"}`)
          .order('created_at', { ascending: false })
          .limit(1)
        const newest = unreadRows?.[0]
        const targetId = newest ? otherUserByConversation[newest.conversation_id] : null
        const favorite = targetId ? isConversationFavorited(prof.id, targetId) : false
        const engaged = targetId ? isConversationEngaged(prof.id, targetId) : false
        const muted = targetId ? isConversationMuted(prof.id, targetId) : false
        const allowByMode = prefs.mode === 'all' || favorite || engaged
        const body =
          newest?.type === 'image' ? 'Nova foto recebida'
          : newest?.type === 'video' ? 'Novo vídeo recebido'
          : newest?.type === 'audio' ? 'Novo áudio recebido'
          : 'Nova mensagem recebida'

        if (!muted && allowByMode && prefs.inAppEnabled && (!prefs.browserEnabled || !isPushSupported())) {
          toast.info(body)
        }
        if (!muted && allowByMode && prefs.browserEnabled && !isPushSupported() && typeof Notification !== 'undefined' && Notification.permission === 'granted' && document.hidden) {
          new Notification('ZoneChat', { body, tag: `zonechat-${targetId || 'message'}` })
        }
      }
      unreadReadyRef.current = true
      lastUnreadRef.current = nextCount
      setUnreadCount(nextCount)
    } catch { }
  }

  async function loadProfile(userId) {
    const { data } = await supabase.from('profiles').select('*').eq('id', userId).single()
    if (data) {
      if (data.is_guest) touchGuestLastSeen(userId)
      setNotificationPrefs(getNotificationPrefs(data))
      setProfile(data)
      setMode(isBannedProfile(data) ? 'banned' : 'app')
    }
    // Entrada rapida +18 em andamento: o perfil esta sendo criado agora.
    else if (!adultSignupRef.current) setMode('onboarding')
  }

  async function touchGuestLastSeen(userId) {
    try {
      const key = `zonechat_guest_seen_${userId}`
      const last = Number(localStorage.getItem(key) || 0)
      if (Date.now() - last < 6 * 60 * 60 * 1000) return
      const now = new Date().toISOString()
      const { error } = await supabase.from('profiles').update({ last_seen_at: now }).eq('id', userId)
      if (!error) localStorage.setItem(key, String(Date.now()))
    } catch {
      // last_seen_at is a cleanup hint; login should not fail if the column is missing.
    }
  }

  async function recordProfileVisit(target, source = 'chat_open') {
    if (!profileRef.current?.id || !target?.id || profileRef.current.id === target.id) return
    try {
      await supabase.from('profile_visits').insert({
        viewer_id: profileRef.current.id,
        viewed_id: target.id,
        source,
      })
    } catch (err) {
      if (!String(err?.message || '').includes('profile_visits')) {
        console.error('recordProfileVisit:', err)
      }
    }
  }

  function openChat(target, source = 'chat_open') {
    recordProfileVisit(target, source)
    setChatTarget(target)
    setMode('chat')
  }
  function openGroup(group) {
    try {
      if (profile?.id && group?.id) {
        const storageKey = `zonechat_recent_groups_${profile.id}`
        const prev = JSON.parse(window.localStorage.getItem(storageKey) || '[]')
        const next = [{ id: group.id, viewed_at: new Date().toISOString() }, ...prev.filter((item) => item.id !== group.id)].slice(0, 12)
        window.localStorage.setItem(storageKey, JSON.stringify(next))
      }
    } catch {
      // ignore local persistence errors
    }
    setGroupTarget(group)
    setMode('group')
  }
  function closeChat() { setChatTarget(null); setMode('app'); setTimeout(fetchUnread, 800) }
  function closeGroup() { setGroupTarget(null); setMode('app') }

  // ── Telas fullscreen (sem header/nav) ─────────────────────
  if (mode === 'loading') {
    return (
      <div className="min-h-screen bg-zone-bg flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }
  if (legalPage) return <LegalPage page={legalPage} />
  if (staffRoute) {
    if (mode === 'loading') {
      return <StaffStatusScreen title="Carregando staff" message="Verificando sua sessão e permissões de admin." />
    }
    if (mode === 'login') {
      return withSuspense(<LoginPage onSuccess={() => setMode('loading')} recoveryMode={authRecoveryMode} onRecoveryResolved={() => setAuthRecoveryMode(false)} />)
    }
    if (mode === 'onboarding') {
      return withSuspense(<OnboardingFlow session={session} onComplete={(prof) => { setProfile(prof); setMode('app') }} />)
    }
    if (mode === 'banned') {
      return <BannedScreen profile={profile} />
    }
    if (mode === 'chat' && chatTarget) {
      return withSuspense(<ChatPage profile={profile} target={chatTarget} onBack={closeChat} />)
    }
    if (mode === 'app') {
      return withSuspense(
        <StaffErrorBoundary>
          <StaffPage profile={profile} onlineCount={onlineCount} presenceMap={presenceMap} onOpenChat={openChat} />
        </StaffErrorBoundary>
      )
    }
    return <StaffStatusScreen title="Preparando staff" message={`Estado atual: ${mode || 'desconhecido'}`} />
  }
  if (mode === 'banned') return <BannedScreen profile={profile} />
  if (mode === 'landing' && landingPage?.canonical === '/chat-18') {
    return withSuspense(
      <AdultLandingPage
        page={landingPage}
        onLogin={() => setMode('login')}
        onSignupStart={() => { adultSignupRef.current = true }}
        onSignupEnd={() => { adultSignupRef.current = false }}
        onEnter={(prof) => {
          try { localStorage.setItem(getTutorialStorageKey(prof.id), 'done') } catch { /* ignore */ }
          adultSignupRef.current = false
          setProfile(prof)
          setTab('sala')
          setMode('app')
          openWelcome()
        }}
      />
    )
  }
  if (mode === 'landing' && landingPage) return withSuspense(<SeoLandingPage page={landingPage} onStart={() => setMode('login')} />)
  if (mode === 'login') return withSuspense(<LoginPage onSuccess={() => setMode('loading')} recoveryMode={authRecoveryMode} onRecoveryResolved={() => setAuthRecoveryMode(false)} />)
  if (mode === 'onboarding') return withSuspense(<OnboardingFlow session={session} onComplete={(prof) => { setProfile(prof); setMode('app'); openWelcome() }} />)
  if (mode === 'app' && showWelcome) return withSuspense(<WelcomePage profile={profile} onContinue={closeWelcome} />)
  if (mode === 'chat' && chatTarget) return withSuspense(<ChatPage profile={profile} target={chatTarget} presenceMap={presenceMap} onBack={closeChat} />)
  if (mode === 'group' && groupTarget) return withSuspense(<GroupChatPage profile={profile} group={groupTarget} onBack={closeGroup} onOpenChat={openChat} />)

  // ── App principal: header + conteúdo + bottom nav ─────────
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', width: '100%', overflow: 'hidden', background: '#0a0a0f' }}>

      {/* ── Header fixo ── */}
      <div style={{
        flexShrink: 0, minHeight: 'calc(52px + env(safe-area-inset-top, 0px))', boxSizing: 'border-box',
        position: 'relative',
        display: 'grid',
        gridTemplateColumns: '1fr auto 1fr',
        alignItems: 'center',
        padding: 'env(safe-area-inset-top, 0px) max(16px, env(safe-area-inset-right, 0px)) 0 max(16px, env(safe-area-inset-left, 0px))',
        background: 'rgba(10,10,15,0.95)',
        borderBottom: '1px solid #2a2a3d',
        zIndex: 50,
      }}>
        {/* Avatar + nome */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, justifySelf: 'start' }}>
          {profile && (
            <>
              <div style={{
                width: 28, height: 28, borderRadius: 8,
                background: profileAvatarUrl ? 'transparent' : profile.avatar_color,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 700, fontFamily: 'Syne, sans-serif', color: '#fff',
                overflow: 'hidden',
              }}>
                {profileAvatarUrl
                  ? <img src={profileAvatarUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : profile.username[0].toUpperCase()}
              </div>
              <span style={{ fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: '#e8e8f0' }}>
                {profile.username}
              </span>
            </>
          )}
        </div>

        {/* Título */}
        <span style={{ fontSize: 15, fontFamily: 'Syne, sans-serif', fontWeight: 700, color: '#e8e8f0', letterSpacing: '-0.3px', pointerEvents: 'none', justifySelf: 'center' }}>
          ZoneChat
        </span>

        {/* Online + logout */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, justifySelf: 'end' }}>
          {(tab === 'community' || tab === 'sala') && onlineCount > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }} title="Online agora na Sala +18">
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: '#00d4aa', animation: 'pulse 2s infinite' }} />
              <span style={{ fontSize: 11, fontFamily: 'DM Mono, monospace', color: '#00d4aa', fontWeight: 500 }}>
                {onlineCount} na Sala +18
              </span>
            </div>
          )}
          <button
            onClick={() => supabase.auth.signOut()}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#7a7a9a', width: 40, height: 40, marginRight: -10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            aria-label="Sair"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>

      {/* ── Conteúdo das abas ── */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden', minHeight: 0 }}>
        <Suspense fallback={<TabFallback />}>

        {/* Sala +18 */}
        {tab === 'sala' && (
          <div style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
            <Sala18Page profile={profile} setProfile={setProfile} onOpenChat={openChat} />
          </div>
        )}

        {/* Mural */}
        {tab === 'community' && (
          <div style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
            <CommunityPage
              profile={profile}
              setProfile={setProfile}
              presenceMap={presenceMap}
              tutorialHighlightComposer={tutorialStep === 'community-post'}
              onNavigateToLogin={() => setMode('login')}
              onOpenChat={openChat}
            />
          </div>
        )}

        {/* Mensagens */}
        {tab === 'convs' && (
          <div style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
            <ConversationList profile={profile} presenceMap={presenceMap} onOpenChat={openChat} onOpenGroup={openGroup} onBack={() => setTab('community')} />
          </div>
        )}

        {/* Perfil */}
        {tab === 'profile' && (
          <div style={{ position: 'absolute', inset: 0, overflow: 'auto' }}>
            <ProfilePage
              profile={profile}
              setProfile={setProfile}
              notificationPrefs={notificationPrefs}
              tutorialHighlightIdentity={tutorialStep === 'profile-fields'}
              tutorialHighlightPhotos={tutorialStep === 'profile-fields'}
              onOpenChat={openChat}
              onUpdateNotificationPrefs={(nextPrefs) => {
                setNotificationPrefs(nextPrefs)
                saveNotificationPrefs(profile.id, nextPrefs)
              }}
              onLogout={() => supabase.auth.signOut()}
            />
          </div>
        )}
        </Suspense>
      </div>

      {/* ── Bottom Nav ── */}
      <div style={{
        flexShrink: 0,
        display: 'flex', alignItems: 'stretch',
        borderTop: '1px solid #2a2a3d',
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        background: 'rgba(10,10,15,0.95)',
      }}>
        {TABS.map(({ id, label, Icon }) => {
          const active = tab === id
          const badge = id === 'convs' ? unreadCount : 0
          const tutorialTarget = tutorialTargetTab(tutorialStep) === id
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              style={{
                flex: 1, display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 4,
                padding: '10px 0', minHeight: 56,
                background: tutorialTarget ? 'rgba(108,99,255,0.12)' : 'none',
                border: 'none',
                borderRadius: 14,
                cursor: 'pointer',
                color: active ? '#6c63ff' : '#7a7a9a',
                transition: 'color 0.15s',
                position: 'relative',
                zIndex: tutorialTarget ? 12020 : 'auto',
                boxShadow: tutorialTarget ? '0 0 0 1px rgba(108,99,255,0.45), 0 0 18px rgba(108,99,255,0.4), inset 0 0 20px rgba(108,99,255,0.12)' : 'none',
              }}
            >
              <div style={{ position: 'relative' }}>
                <Icon active={active} />
                {badge > 0 && (
                  <div style={{
                    position: 'absolute', top: -6, right: -8,
                    minWidth: 16, height: 16, background: '#ff6b6b',
                    borderRadius: 99, display: 'flex', alignItems: 'center', justifyContent: 'center',
                    padding: '0 4px',
                  }}>
                    <span style={{ fontSize: 9, color: '#fff', fontFamily: 'DM Mono, monospace', fontWeight: 700, lineHeight: 1 }}>
                      {badge > 99 ? '99+' : badge}
                    </span>
                  </div>
                )}
              </div>
              <span style={{ fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 500 }}>{label}</span>
            </button>
          )
        })}
      </div>
      <TutorialOverlay step={tutorialStep} onSkip={skipFirstRunTutorial} onNext={continueFirstRunTutorial} />
    </div>
  )
}
