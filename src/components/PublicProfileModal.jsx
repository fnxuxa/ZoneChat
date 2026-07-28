import { useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, ImageOff } from 'lucide-react'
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

export default function PublicProfileModal({ userId, viewerId, fallback, onClose, onOpenChat }) {
  const [loading, setLoading] = useState(true)
  const [person, setPerson] = useState(null)
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [photos, setPhotos] = useState([])

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, username, bio, age, gender, avatar_color, avatar_url, is_guest')
          .eq('id', userId)
          .maybeSingle()
        if (error) throw error
        if (cancelled) return

        setPerson(data || fallback || null)
        setAvatarUrl(await getSignedUrl(data?.avatar_url))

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
        if (!cancelled) setPhotos(resolvedPhotos.filter((photo) => photo.signed_url))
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
  const initials = display?.username?.slice(0, 2).toUpperCase() || '??'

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
                <div
                  className="w-20 h-20 rounded-full flex items-center justify-center text-xl font-display font-bold text-white overflow-hidden flex-shrink-0"
                  style={{ background: avatarUrl ? '#0a0a0f' : (display.avatar_color || '#6c63ff') }}
                >
                  {avatarUrl ? (
                    <img src={avatarUrl} alt={display.username} className="w-full h-full object-cover" />
                  ) : initials}
                </div>
                <div>
                  <p className="text-zone-text text-base font-display font-bold">{display.username}</p>
                  <p className="text-zone-muted text-xs font-body mt-0.5">
                    {genderLabel(display.gender)}{display.age ? ` · ${display.age} anos` : ''} · {display.is_guest ? 'convidado' : 'conta'}
                  </p>
                </div>
              </div>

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

              {onOpenChat && (
                <button
                  onClick={() => onOpenChat(display)}
                  className="btn-primary w-full"
                >
                  Conversar
                </button>
              )}
            </div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
