import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ImageOff, Crown, Shield, Ban, Clock3, BadgeCheck } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

async function getSignedUrl(storagePath) {
  if (!storagePath) return null
  const { data, error } = await supabase.storage.from('media').createSignedUrl(storagePath, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

function genderLabel(gender) {
  if (gender === 'male') return 'Homem'
  if (gender === 'female') return 'Mulher'
  return 'Não informado'
}

function isPremiumProfile(record) {
  return Boolean(
    record?.is_premium ||
    record?.plan === 'premium' ||
    record?.plan === 'premium_pass' ||
    (record?.premium_until && new Date(record.premium_until).getTime() > Date.now())
  )
}

function formatMemberSince(iso) {
  if (!iso) return null
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000)
  if (days < 1) return 'no ZoneChat desde hoje'
  if (days < 30) return `no ZoneChat há ${days}d`
  const months = Math.floor(days / 30)
  if (months < 12) return `no ZoneChat há ${months} ${months === 1 ? 'mês' : 'meses'}`
  const years = Math.floor(months / 12)
  return `no ZoneChat há ${years} ${years === 1 ? 'ano' : 'anos'}`
}

// Registra a visita real (abriu o perfil), separado de "abriu o chat".
async function recordProfileView(viewerId, viewedId) {
  if (!viewerId || !viewedId || viewerId === viewedId) return
  try {
    await supabase.from('profile_visits').insert({
      viewer_id: viewerId,
      viewed_id: viewedId,
      source: 'profile_view',
    })
  } catch (err) {
    if (!String(err?.message || '').includes('profile_visits')) {
      console.error('recordProfileView:', err)
    }
  }
}

export default function PublicProfileModal({ userId, viewerId, fallback, presenceMap = {}, onClose, onOpenChat }) {
  const [loading, setLoading] = useState(true)
  const [person, setPerson] = useState(null)
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [photos, setPhotos] = useState([])
  const [blocking, setBlocking] = useState(false)
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, username, bio, age, gender, avatar_color, avatar_url, is_guest, created_at, is_premium, plan, premium_until, is_verified')
          .eq('id', userId)
          .maybeSingle()
        if (error) throw error
        if (cancelled) return

        const resolved = data || fallback || null
        setPerson(resolved)

        const { data: photoRows, error: photoError } = await supabase
          .from('profile_photos')
          .select('id, storage_path, position, status')
          .eq('user_id', userId)
          .eq('status', 'approved')
          .order('position', { ascending: true })
        if (photoError) throw photoError

        const resolvedPhotos = await Promise.all((photoRows || []).map(async (photo) => ({
          ...photo,
          signed_url: await getSignedUrl(photo.storage_path),
        })))
        const validPhotos = resolvedPhotos.filter((photo) => photo.signed_url)
        if (cancelled) return
        setPhotos(validPhotos)

        // Se não tem avatar_url definido, usa a primeira foto aprovada como avatar
        // em vez de cair sempre nas iniciais.
        const directAvatar = await getSignedUrl(resolved?.avatar_url)
        setAvatarUrl(directAvatar || validPhotos[0]?.signed_url || null)
      } catch (err) {
        console.error('PublicProfileModal load:', err)
        if (!cancelled) {
          setPerson(fallback || null)
          setPhotos([])
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    if (userId) {
      load()
      recordProfileView(viewerId, userId)
    }

    return () => { cancelled = true }
  }, [userId, viewerId])

  const display = person || fallback

  async function handleBlock() {
    if (!viewerId || !userId || blocking) return
    setBlocking(true)
    try {
      const { error } = await supabase.from('blocks').upsert({
        blocker_id: viewerId,
        blocked_id: userId,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'blocker_id,blocked_id' })
      if (error) throw error
      setBlocked(true)
      toast.success(`${display?.username || 'Usuário'} bloqueado`)
    } catch (err) {
      console.error('handleBlock:', err)
      toast.error('Não foi possível bloquear agora')
    } finally {
      setBlocking(false)
    }
  }

  const initials = display?.username?.slice(0, 2).toUpperCase() || '??'
  const online = Boolean(userId && presenceMap[userId])
  const premium = isPremiumProfile(display)
  const memberSince = formatMemberSince(display?.created_at)
  const hasOverlap = typeof fallback?.overlap === 'number'

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[70] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={(e) => { if (e.target === e.currentTarget) onClose?.() }}
      >
        <motion.div
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          className="w-full sm:max-w-sm bg-zone-card border border-zone-border rounded-t-3xl sm:rounded-3xl max-h-[88vh] overflow-y-auto"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 border-b border-zone-border bg-zone-card/95 backdrop-blur">
            <p className="text-zone-text text-sm font-body font-semibold">Perfil</p>
            <button onClick={onClose} className="p-1.5 text-zone-muted hover:text-zone-text transition-colors">
              <X className="w-4.5 h-4.5" />
            </button>
          </div>

          {loading ? (
            <div className="py-16 flex items-center justify-center">
              <div className="w-7 h-7 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            </div>
          ) : !display ? (
            <div className="py-16 px-6 text-center">
              <p className="text-zone-text text-sm font-body font-medium">Perfil indisponível</p>
              <p className="text-zone-muted text-xs font-body mt-1">Esse usuário pode ter sido removido.</p>
            </div>
          ) : (
            <div className="p-4 space-y-5">
              <div className="flex flex-col items-center text-center gap-2 pt-1">
                <div className="relative">
                  <div
                    className="w-20 h-20 rounded-full flex items-center justify-center text-xl font-display font-bold text-white overflow-hidden flex-shrink-0"
                    style={{ background: avatarUrl ? '#0a0a0f' : (display.avatar_color || '#6c63ff') }}
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt={display.username} className="w-full h-full object-cover" />
                    ) : initials}
                  </div>
                  {online && (
                    <div className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-zone-teal border-2 border-zone-card" title="Online agora" />
                  )}
                </div>
                <div>
                  <div className="flex items-center justify-center gap-1.5">
                    <p className="text-zone-text text-base font-display font-bold">{display.username}</p>
                    {display.is_verified && <BadgeCheck className="w-4 h-4 text-[#6c63ff]" fill="#6c63ff33" />}
                    {premium && (
                      <span className="text-[9px] font-body font-bold text-[#ffd166] bg-[#ffd166]/10 border border-[#ffd166]/20 rounded-full px-1.5 py-0.5 inline-flex items-center gap-1">
                        <Crown className="w-2.5 h-2.5" />
                        destaque
                      </span>
                    )}
                  </div>
                  <p className="text-zone-muted text-xs font-body mt-0.5">
                    {online ? 'online agora' : genderLabel(display.gender)}
                    {!online && display.age ? ` · ${display.age} anos` : ''}
                    {' · '}{display.is_guest ? 'convidado' : 'conta'}
                  </p>
                  {memberSince && (
                    <p className="text-zone-muted text-[10px] font-body mt-1 flex items-center justify-center gap-1">
                      <Clock3 className="w-3 h-3" />
                      {memberSince}
                    </p>
                  )}
                </div>
              </div>

              {hasOverlap && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-zone-muted text-[10px] font-body">área em comum</span>
                      {fallback.scaleLabel && (
                        <span
                          style={{
                            fontSize: 9, fontFamily: 'DM Sans, sans-serif', fontWeight: 500,
                            background: (fallback.scaleColor || '#6c63ff') + '25',
                            color: fallback.scaleColor || '#6c63ff',
                            borderRadius: 99, padding: '1px 5px',
                          }}
                        >
                          {fallback.scaleLabel}
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] font-medium text-zone-accent">
                      {Math.round(fallback.overlap * 100)}%
                    </span>
                  </div>
                  <div className="h-1 bg-zone-surface rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.round(fallback.overlap * 100)}%`, background: fallback.scaleColor || '#6c63ff' }}
                    />
                  </div>
                </div>
              )}

              {display.bio && (
                <p className="text-zone-text text-sm font-body leading-relaxed bg-zone-surface border border-zone-border rounded-xl p-3">
                  {display.bio}
                </p>
              )}

              <div>
                <p className="text-zone-muted text-[11px] font-body font-semibold uppercase tracking-wide mb-2">Fotos</p>
                {photos.length === 0 ? (
                  <div className="rounded-xl border border-zone-border bg-zone-surface p-6 flex flex-col items-center gap-2 text-center">
                    <ImageOff className="w-6 h-6 text-zone-muted" />
                    <p className="text-zone-muted text-xs font-body">Sem fotos aprovadas ainda.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {photos.map((photo) => (
                      <div key={photo.id} className="aspect-[4/5] rounded-xl overflow-hidden bg-zone-surface border border-zone-border">
                        <img src={photo.signed_url} alt={`foto de ${display.username}`} className="w-full h-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {onOpenChat && (
                  <button onClick={() => onOpenChat(display)} className="btn-primary flex-1">
                    Conversar
                  </button>
                )}
                {viewerId && viewerId !== userId && (
                  <button
                    onClick={handleBlock}
                    disabled={blocking || blocked}
                    title="Bloquear usuário"
                    className="w-11 h-11 rounded-xl border border-zone-border bg-zone-surface flex items-center justify-center text-zone-muted hover:text-[#ff6b6b] hover:border-[#ff6b6b]/30 transition-colors disabled:opacity-50 flex-shrink-0"
                  >
                    {blocked ? <Shield className="w-4 h-4 text-[#ff6b6b]" /> : <Ban className="w-4 h-4" />}
                  </button>
                )}
              </div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
