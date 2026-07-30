import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Shuffle, X, Loader2, PartyPopper } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'

const STALE_AFTER_MS = 2 * 60 * 1000 // ignora gente esperando há mais de 2min (provavelmente já saiu)

async function resolveAvatar(userId, avatarUrlValue) {
  if (avatarUrlValue) {
    const { data } = await supabase.storage.from('media').createSignedUrl(avatarUrlValue, 3600)
    if (data?.signedUrl) return data.signedUrl
  }
  if (!userId) return null
  try {
    const { data: photo } = await supabase
      .from('profile_photos')
      .select('storage_path')
      .eq('user_id', userId)
      .eq('status', 'approved')
      .order('position', { ascending: true })
      .limit(1)
      .maybeSingle()
    if (!photo?.storage_path) return null
    const { data: signed } = await supabase.storage.from('media').createSignedUrl(photo.storage_path, 3600)
    return signed?.signedUrl || null
  } catch {
    return null
  }
}

async function fetchMatchedProfile(userId) {
  const { data } = await supabase
    .from('profiles')
    .select('id, username, avatar_color, avatar_url, gender, age, is_verified')
    .eq('id', userId)
    .maybeSingle()
  if (!data) return null
  return { ...data, avatar_signed_url: await resolveAvatar(data.id, data.avatar_url) }
}

export default function RandomMatchCard({ profile, onOpenChat }) {
  const [status, setStatus] = useState('idle') // idle | searching | matched | error
  const [matchedPerson, setMatchedPerson] = useState(null)
  const channelRef = useRef(null)
  const pollRef = useRef(null)
  const statusRef = useRef('idle')

  useEffect(() => { statusRef.current = status }, [status])

  async function cleanupQueue() {
    try { await supabase.from('random_queue').delete().eq('user_id', profile.id) } catch { /* ignore */ }
  }

  function teardownChannel() {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current)
      channelRef.current = null
    }
  }

  function teardownPoll() {
    if (pollRef.current) {
      clearInterval(pollRef.current)
      pollRef.current = null
    }
  }

  useEffect(() => () => {
    teardownChannel()
    teardownPoll()
    if (statusRef.current === 'searching') cleanupQueue()
  }, [])

  async function tryClaim(candidateId) {
    const { data, error } = await supabase
      .from('random_queue')
      .update({ matched_with: profile.id })
      .eq('user_id', candidateId)
      .is('matched_with', null)
      .select()
    if (error || !data?.length) return false
    await supabase.from('random_queue').update({ matched_with: candidateId }).eq('user_id', profile.id)
    return true
  }

  async function completeMatch(candidateId) {
    teardownChannel()
    teardownPoll()
    const candidate = await fetchMatchedProfile(candidateId)
    setMatchedPerson(candidate)
    setStatus('matched')
    supabase.from('random_queue').delete().in('user_id', [profile.id, candidateId]).then(() => {})
  }

  // Busca candidatos abertos e tenta reivindicar um. Retorna true se casou.
  async function attemptClaim() {
    const cutoff = new Date(Date.now() - STALE_AFTER_MS).toISOString()
    const { data: candidates, error } = await supabase
      .from('random_queue')
      .select('user_id, created_at')
      .is('matched_with', null)
      .neq('user_id', profile.id)
      .gte('created_at', cutoff)
      .order('created_at', { ascending: true })
      .limit(5)
    if (error) throw error

    for (const candidate of candidates || []) {
      // eslint-disable-next-line no-await-in-loop
      const claimed = await tryClaim(candidate.user_id)
      if (claimed) {
        await completeMatch(candidate.user_id)
        return true
      }
    }
    return false
  }

  async function waitForMatch() {
    const channel = supabase
      .channel(`random_match_${profile.id}`)
      .on('postgres_changes', {
        event: 'UPDATE', schema: 'public', table: 'random_queue', filter: `user_id=eq.${profile.id}`,
      }, (payload) => {
        const matchedWith = payload.new?.matched_with
        if (matchedWith) completeMatch(matchedWith)
      })
      .subscribe()
    channelRef.current = channel

    // Reforço além do realtime: se a policy/realtime não estiver configurado
    // certinho, ou se os dois lados começarem a esperar ao mesmo tempo (corrida),
    // essa varredura periódica garante que alguém acaba puxando o outro.
    pollRef.current = setInterval(async () => {
      if (statusRef.current !== 'searching') { teardownPoll(); return }
      try {
        await attemptClaim()
      } catch (err) {
        console.error('random match poll:', err)
      }
    }, 4000)
  }

  async function startSearch() {
    setStatus('searching')
    setMatchedPerson(null)
    try {
      await supabase.from('random_queue').upsert({
        user_id: profile.id,
        matched_with: null,
        created_at: new Date().toISOString(),
      }, { onConflict: 'user_id' })

      const found = await attemptClaim()
      if (!found) waitForMatch()
    } catch (err) {
      console.error('startSearch (random match):', err)
      setStatus('error')
      toast.error(err?.message?.includes('random_queue') ? 'Recurso ainda não configurado no banco' : 'Não foi possível buscar agora')
    }
  }

  function cancelSearch() {
    teardownChannel()
    teardownPoll()
    cleanupQueue()
    setStatus('idle')
  }

  function goToChat() {
    if (!matchedPerson) return
    onOpenChat(matchedPerson, 'random_match')
    setStatus('idle')
    setMatchedPerson(null)
  }

  return (
    <div className="flex flex-col items-center justify-center h-full gap-5 text-center px-6">
      <AnimatePresence mode="wait">
        {status === 'idle' && (
          <motion.div key="idle" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4">
            <div className="w-16 h-16 bg-zone-accent/10 border border-zone-accent/25 rounded-2xl flex items-center justify-center">
              <Shuffle className="w-8 h-8 text-zone-accent" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-semibold">Bater papo aleatório</p>
              <p className="text-zone-muted text-xs font-body mt-1 max-w-[260px]">
                Te conecta na hora com qualquer pessoa esperando, em qualquer lugar — sem depender de área.
              </p>
            </div>
            <button onClick={startSearch} className="btn-primary px-6">Encontrar alguém agora</button>
          </motion.div>
        )}

        {status === 'searching' && (
          <motion.div key="searching" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4">
            <div className="w-16 h-16 bg-zone-accent/10 border border-zone-accent/25 rounded-2xl flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-zone-accent animate-spin" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-semibold">Procurando alguém...</p>
              <p className="text-zone-muted text-xs font-body mt-1">Isso é rápido quando tem gente esperando também.</p>
            </div>
            <button onClick={cancelSearch} className="text-zone-muted text-xs font-body flex items-center gap-1 hover:text-zone-text">
              <X className="w-3.5 h-3.5" />
              Cancelar
            </button>
          </motion.div>
        )}

        {status === 'matched' && matchedPerson && (
          <motion.div key="matched" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4">
            <div className="w-16 h-16 bg-zone-teal/10 border border-zone-teal/30 rounded-2xl flex items-center justify-center">
              <PartyPopper className="w-8 h-8 text-zone-teal" />
            </div>
            <div className="flex items-center gap-2">
              <div
                className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-display font-bold text-white overflow-hidden"
                style={{ background: matchedPerson.avatar_signed_url ? '#0a0a0f' : (matchedPerson.avatar_color || '#6c63ff') }}
              >
                {matchedPerson.avatar_signed_url ? (
                  <img src={matchedPerson.avatar_signed_url} alt={matchedPerson.username} className="w-full h-full object-cover" />
                ) : (matchedPerson.username || '??').slice(0, 2).toUpperCase()}
              </div>
              <p className="text-zone-text text-sm font-body font-semibold">Você caiu com {matchedPerson.username}!</p>
            </div>
            <button onClick={goToChat} className="btn-primary px-6">Ir para a conversa</button>
          </motion.div>
        )}

        {status === 'error' && (
          <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-3">
            <p className="text-zone-muted text-xs font-body">Algo deu errado. Tenta de novo?</p>
            <button onClick={startSearch} className="btn-ghost px-5">Tentar novamente</button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
