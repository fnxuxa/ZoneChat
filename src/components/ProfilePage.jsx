import { useState, useRef, useEffect } from 'react'
import { motion } from 'framer-motion'
import { Camera, Check, LogOut, User, Bell, BellOff, Shield, Crown, Eye, MessageCircle, Sparkles } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { toast } from 'sonner'
import PremiumPassModal from './PremiumPassModal.jsx'

const AVATAR_COLORS = [
  '#6c63ff', '#00d4aa', '#ff6b6b', '#ffa94d',
  '#74c0fc', '#f06595', '#a9e34b', '#da77f2',
]

function hasPremiumProfile(record) {
  return Boolean(
    record?.is_premium ||
    record?.plan === 'premium' ||
    record?.plan === 'premium_pass' ||
    record?.subscription_tier === 'premium' ||
    (record?.premium_until && new Date(record.premium_until).getTime() > Date.now())
  )
}

function formatVisitorTime(iso) {
  if (!iso) return 'agora'
  const delta = Date.now() - new Date(iso).getTime()
  const minutes = Math.max(1, Math.round(delta / 60000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  return `${days}d`
}

export default function ProfilePage({
  profile,
  setProfile,
  notificationPrefs,
  onUpdateNotificationPrefs,
  onLogout,
  onOpenChat,
}) {
  const [username, setUsername] = useState(profile.username || '')
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color || '#6c63ff')
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [askingPermission, setAskingPermission] = useState(false)
  const [profileVisitors, setProfileVisitors] = useState([])
  const [loadingVisitors, setLoadingVisitors] = useState(false)
  const [showPremiumModal, setShowPremiumModal] = useState(false)
  const fileRef = useRef(null)

  const initials = username?.slice(0, 2).toUpperCase() || '??'
  const genderLabel = profile.gender === 'male' ? 'Homem' : profile.gender === 'female' ? 'Mulher' : 'Não informado'
  const browserPermission = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  const premiumProfile = hasPremiumProfile(profile)
  const premiumUntilLabel = profile?.premium_until
    ? new Date(profile.premium_until).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null

  useEffect(() => {
    let cancelled = false

    async function loadVisitors() {
      if (!premiumProfile) {
        setProfileVisitors([])
        return
      }

      setLoadingVisitors(true)
      try {
        const { data, error } = await supabase
          .from('profile_visits')
          .select('viewer_id, source, created_at')
          .eq('viewed_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(50)

        if (error) throw error

        const latestByViewer = new Map()
        for (const visit of data || []) {
          if (!latestByViewer.has(visit.viewer_id)) latestByViewer.set(visit.viewer_id, visit)
        }

        const ids = Array.from(latestByViewer.keys())
        if (!ids.length) {
          if (!cancelled) setProfileVisitors([])
          return
        }

        const { data: visitors, error: visitorsError } = await supabase
          .from('profiles')
          .select('id, username, avatar_color, avatar_url, gender, premium_until, is_premium, plan')
          .in('id', ids)

        if (visitorsError) throw visitorsError

        const visitorMap = Object.fromEntries((visitors || []).map(item => [item.id, item]))
        const rows = ids
          .map(id => {
            const visitor = visitorMap[id]
            if (!visitor) return null
            return { ...visitor, ...latestByViewer.get(id) }
          })
          .filter(Boolean)

        if (!cancelled) setProfileVisitors(rows)
      } catch (err) {
        if (!String(err?.message || '').includes('profile_visits')) {
          console.error('loadVisitors:', err)
        }
        if (!cancelled) setProfileVisitors([])
      } finally {
        if (!cancelled) setLoadingVisitors(false)
      }
    }

    loadVisitors()
    return () => { cancelled = true }
  }, [premiumProfile, profile.id])

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { toast.error('Foto máx 5MB'); return }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `avatars/${profile.id}.${ext}`
      const { error: upErr } = await supabase.storage.from('media').upload(path, file, {
        contentType: file.type, upsert: true,
      })
      if (upErr) throw upErr
      const { data: { publicUrl } } = supabase.storage.from('media').getPublicUrl(path)
      setAvatarUrl(publicUrl)
      toast.success('Foto atualizada')
    } catch {
      toast.error('Erro ao enviar foto')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  async function handleSave() {
    if (username.trim().length < 3) { toast.error('Nome muito curto'); return }
    setSaving(true)
    try {
      const updates = {
        username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''),
        avatar_color: avatarColor,
        avatar_url: avatarUrl,
      }
      const { error } = await supabase.from('profiles').update(updates).eq('id', profile.id)
      if (error) {
        if (error.code === '23505') throw new Error('Nome já em uso')
        throw error
      }
      setProfile({ ...profile, ...updates })
      toast.success('Perfil salvo')
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  async function enableBrowserNotifications() {
    if (!('Notification' in window)) {
      toast.error('Esse navegador não suporta notificações')
      return
    }
    setAskingPermission(true)
    try {
      const permission = await Notification.requestPermission()
      const nextPrefs = { ...notificationPrefs, browserEnabled: permission === 'granted' }
      onUpdateNotificationPrefs(nextPrefs)
      toast[permission === 'granted' ? 'success' : 'error'](
        permission === 'granted' ? 'Notificações do navegador ativadas' : 'Permissão de notificação negada'
      )
    } finally {
      setAskingPermission(false)
    }
  }

  function setInAppEnabled(value) {
    onUpdateNotificationPrefs({ ...notificationPrefs, inAppEnabled: value })
  }

  function setNotificationMode(mode) {
    onUpdateNotificationPrefs({ ...notificationPrefs, mode })
  }

  return (
    <div className="relative h-full flex flex-col bg-zone-bg overflow-y-auto">
      <div className="flex items-center justify-between px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur flex-shrink-0">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-zone-muted" />
          <span className="text-zone-text text-sm font-body font-medium">Meu perfil</span>
        </div>
        <button onClick={onLogout} className="flex items-center gap-1.5 text-zone-muted hover:text-zone-coral text-xs font-body transition-colors">
          <LogOut className="w-3.5 h-3.5" /> Sair
        </button>
      </div>

      <div className="p-6 space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center text-2xl font-display font-bold text-white overflow-hidden"
              style={{ background: avatarUrl ? 'transparent' : avatarColor }}
            >
              {avatarUrl ? <img src={avatarUrl} alt="avatar" className="w-full h-full object-cover" /> : initials}
            </div>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="absolute -bottom-1 -right-1 w-8 h-8 bg-zone-accent rounded-full flex items-center justify-center border-2 border-zone-bg hover:bg-zone-accent/80 transition-colors"
            >
              {uploading
                ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <Camera className="w-3.5 h-3.5 text-white" />}
            </button>
            <input ref={fileRef} type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
          </div>
          <div className="text-center">
            <p className="text-zone-text text-sm font-body font-medium">{profile.username}</p>
            <p className="text-zone-muted text-xs font-body">{genderLabel} · {profile.is_guest ? 'Convidado' : 'Cadastrado'}</p>
          </div>
        </div>

        <div>
          <label className="text-zone-muted text-xs font-body block mb-2">Apelido</label>
          <input
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
            maxLength={24}
            className="input-field"
            placeholder="seu_apelido"
          />
          <p className="text-zone-muted text-[10px] font-body mt-1">Apenas letras minúsculas, números e _</p>
        </div>

        {!avatarUrl && (
          <div>
            <label className="text-zone-muted text-xs font-body block mb-2">Cor do avatar</label>
            <div className="flex gap-2 flex-wrap">
              {AVATAR_COLORS.map((color) => (
                <button
                  key={color}
                  onClick={() => setAvatarColor(color)}
                  style={{ background: color }}
                  className={`w-9 h-9 rounded-full transition-all duration-150 ${
                    avatarColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-zone-card scale-110' : 'opacity-60 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {avatarUrl && (
          <button
            onClick={() => setAvatarUrl(null)}
            className="text-zone-muted text-xs font-body hover:text-zone-coral transition-colors"
          >
            Remover foto e usar cor
          </button>
        )}

        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-zone-muted text-xs font-body">Gênero</span>
            <span className="text-zone-text text-xs font-body">{genderLabel}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zone-muted text-xs font-body">Tipo de conta</span>
            <span className="text-zone-text text-xs font-body">{profile.is_guest ? 'Convidado' : 'Email'}</span>
          </div>
          {profile.is_guest && (
            <p className="text-zone-muted text-[10px] font-body border-t border-zone-border pt-2">
              Contas convidadas podem perder dados. Crie uma conta com e-mail para salvar seu perfil.
            </p>
          )}
        </div>

        <motion.div layout className="card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Bell className="w-4 h-4 text-zone-accent" />
                Notificações
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Toques in-app e alerta do navegador quando houver mensagem nova.
              </p>
            </div>
            <button
              onClick={enableBrowserNotifications}
              disabled={askingPermission || browserPermission === 'denied'}
              className="btn-ghost text-xs disabled:opacity-50"
            >
              {notificationPrefs.browserEnabled ? 'Ativas' : browserPermission === 'denied' ? 'Bloqueadas' : 'Ativar'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-zone-border bg-zone-surface px-3 py-2">
            <div>
              <p className="text-zone-text text-xs font-body font-medium">Toasts dentro do app</p>
              <p className="text-zone-muted text-[10px] font-body mt-0.5">Aviso rápido enquanto você navega no ZoneChat.</p>
            </div>
            <button
              onClick={() => setInAppEnabled(!notificationPrefs.inAppEnabled)}
              className={`w-11 h-6 rounded-full transition-colors ${notificationPrefs.inAppEnabled ? 'bg-zone-accent' : 'bg-zone-border'}`}
            >
              <div className={`w-5 h-5 rounded-full bg-white transition-transform ${notificationPrefs.inAppEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>

          <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
            <p className="text-zone-text text-xs font-body font-medium flex items-center gap-2">
              <Shield className="w-4 h-4 text-zone-amber" />
              Modo de aviso
            </p>
            <div className="grid grid-cols-1 gap-2 mt-3">
              <button
                onClick={() => setNotificationMode('all')}
                className={`text-left rounded-xl border px-3 py-2 ${notificationPrefs.mode === 'all' ? 'border-zone-accent bg-zone-accent/10 text-zone-text' : 'border-zone-border text-zone-muted'}`}
              >
                <p className="text-xs font-body font-medium">Todas as conversas</p>
                <p className="text-[10px] font-body mt-1">Avisa qualquer mensagem nova.</p>
              </button>
              <button
                onClick={() => setNotificationMode('focused')}
                className={`text-left rounded-xl border px-3 py-2 ${notificationPrefs.mode === 'focused' ? 'border-zone-accent bg-zone-accent/10 text-zone-text' : 'border-zone-border text-zone-muted'}`}
              >
                <p className="text-xs font-body font-medium">Só favoritos e chats que você já respondeu</p>
                <p className="text-[10px] font-body mt-1">Reduz spam sem travar as conversas que você decidiu manter.</p>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-body text-zone-muted">
            {notificationPrefs.browserEnabled ? <Bell className="w-3.5 h-3.5 text-zone-teal" /> : <BellOff className="w-3.5 h-3.5" />}
            <span>
              Navegador: {notificationPrefs.browserEnabled ? 'habilitado' : browserPermission === 'denied' ? 'bloqueado pelo navegador' : 'desligado'}
            </span>
          </div>
        </motion.div>

        <motion.div layout className="card p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-zone-amber" />
                Planos e passes
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Compre seu passe premium quando quiser, sem depender do aviso de troca de zona.
              </p>
            </div>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-body font-semibold ${premiumProfile ? 'border-[#ffd166]/25 bg-[#ffd166]/10 text-[#ffd166]' : 'border-zone-border bg-zone-surface text-zone-muted'}`}>
              {premiumProfile ? <Crown className="w-3 h-3" /> : null}
              {premiumProfile ? 'premium ativo' : 'gratuito'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
              <p className="text-zone-text text-xs font-body font-semibold">Plano atual</p>
              <p className="text-zone-muted text-[11px] font-body mt-1">
                {premiumProfile
                  ? `Seu passe está ativo até ${premiumUntilLabel}.`
                  : 'Você está no plano gratuito, com limites menores de zona e sem destaque na descoberta.'}
              </p>
              <div className="mt-3 space-y-2 text-[10px] font-body text-zone-muted">
                <p>• Zona grátis por 4h</p>
                <p>• 1 grupo ativo</p>
                <p>• Sem destaque na lista da zona</p>
              </div>
            </div>

            <div className="rounded-xl border border-zone-amber/25 bg-[#ffd166]/[0.06] p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-zone-text text-xs font-body font-semibold">Passe premium 6h</p>
                  <p className="text-[#ffd166] text-sm font-body font-bold mt-1">R$ 4,90</p>
                </div>
                <div className="w-9 h-9 rounded-xl border border-[#ffd166]/25 bg-[#ffd166]/10 flex items-center justify-center text-[#ffd166]">
                  <Crown className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 space-y-2 text-[10px] font-body text-zone-text">
                <p>• Troque de zona sem esperar o cooldown</p>
                <p>• Veja quem visitou seu perfil</p>
                <p>• Apareça em destaque na lista da sua zona</p>
              </div>
              <button onClick={() => setShowPremiumModal(true)} className="btn-primary w-full mt-4">
                {premiumProfile ? 'Comprar mais 6h' : 'Comprar passe agora'}
              </button>
            </div>
          </div>
        </motion.div>

        <motion.div layout className="card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Eye className="w-4 h-4 text-zone-accent" />
                Quem visitou seu perfil
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Conta quando alguém abre sua conversa a partir da descoberta da zona.
              </p>
            </div>
            {premiumProfile && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#ffd166]/25 bg-[#ffd166]/10 px-2 py-1 text-[10px] font-body font-semibold text-[#ffd166]">
                <Crown className="w-3 h-3" />
                premium
              </span>
            )}
          </div>

          {!premiumProfile ? (
            <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
              <p className="text-zone-text text-xs font-body font-medium">Recurso premium</p>
              <p className="text-zone-muted text-[10px] font-body mt-1">
                Veja quem abriu seu perfil recentemente e retome conversas com mais intenção.
              </p>
            </div>
          ) : loadingVisitors ? (
            <div className="py-4 flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            </div>
          ) : profileVisitors.length === 0 ? (
            <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
              <p className="text-zone-text text-xs font-body font-medium">Nenhuma visita recente</p>
              <p className="text-zone-muted text-[10px] font-body mt-1">
                Assim que alguém abrir sua conversa pela lista da zona, ela aparece aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {profileVisitors.map(visitor => (
                <div key={visitor.id} className="flex items-center gap-3 rounded-xl border border-zone-border bg-zone-surface px-3 py-2">
                  <div
                    className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center text-sm font-display font-bold text-white"
                    style={{ background: visitor.avatar_url ? 'transparent' : visitor.avatar_color || '#6c63ff' }}
                  >
                    {visitor.avatar_url ? <img src={visitor.avatar_url} alt={visitor.username} className="w-full h-full object-cover" /> : visitor.username?.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-zone-text text-sm font-body font-medium truncate">{visitor.username}</p>
                    <p className="text-zone-muted text-[10px] font-body">
                      {visitor.source === 'people_discovery' ? 'veio da lista da zona' : 'abriu sua conversa'} · há {formatVisitorTime(visitor.created_at)}
                    </p>
                  </div>
                  <button
                    onClick={() => onOpenChat?.(visitor, 'profile_visitors')}
                    className="w-9 h-9 rounded-xl border border-zone-accent/30 bg-zone-accent/10 flex items-center justify-center text-zone-accent hover:bg-zone-accent/20 transition-colors"
                    title="Abrir chat"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        <button onClick={handleSave} disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
          {saving
            ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            : <><Check className="w-4 h-4" /> Salvar alterações</>}
        </button>
      </div>
      {showPremiumModal && <PremiumPassModal profile={profile} onClose={() => setShowPremiumModal(false)} />}
    </div>
  )
}
