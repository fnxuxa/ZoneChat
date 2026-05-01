import { useEffect, useMemo, useState } from 'react'
import { X } from 'lucide-react'

function hoursUntil(dateStr) {
  if (!dateStr) return null
  const diff = new Date(dateStr).getTime() - Date.now()
  if (diff <= 0) return 'encerrou'
  return `${Math.ceil(diff / 3600000)}h`
}

export default function PollWidget({ profile, supabase }) {
  const [poll, setPoll] = useState(null)
  const [votes, setVotes] = useState([])
  const [userVote, setUserVote] = useState(null)
  const [dismissed, setDismissed] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const { data: nextPoll, error } = await supabase
          .from('polls')
          .select('id, question, options, ends_at')
          .eq('is_active', true)
          .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (error) throw error
        if (cancelled) return

        if (!nextPoll) {
          setPoll(null)
          setVotes([])
          setUserVote(null)
          setDismissed(false)
          return
        }

        const dismissedKey = `poll-dismissed-${nextPoll.id}`
        const wasDismissed = typeof window !== 'undefined' && window.sessionStorage?.getItem(dismissedKey)
        setDismissed(Boolean(wasDismissed))
        setPoll(nextPoll)

        const { data: pollVotes, error: votesError } = await supabase
          .from('poll_votes')
          .select('option_index, user_id')
          .eq('poll_id', nextPoll.id)

        if (votesError) throw votesError
        if (cancelled) return

        const nextVotes = pollVotes || []
        setVotes(nextVotes)
        const mine = nextVotes.find((item) => item.user_id === profile?.id)
        setUserVote(mine?.option_index ?? null)
      } catch (err) {
        console.error('poll widget:', err)
        if (!cancelled) {
          setPoll(null)
          setVotes([])
          setUserVote(null)
          setDismissed(false)
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => { cancelled = true }
  }, [profile?.id, supabase])

  const totalVotes = votes.length
  const footerText = useMemo(() => {
    if (!poll) return ''
    const parts = [`${totalVotes} voto${totalVotes !== 1 ? 's' : ''}`]
    if (poll.ends_at) {
      parts.push(`encerra em ${hoursUntil(poll.ends_at)}`)
    }
    return parts.join(' · ')
  }, [poll, totalVotes])

  if (loading || !poll || dismissed) return null

  async function handleVote(index) {
    if (!profile?.id || userVote !== null) return
    try {
      await supabase.from('poll_votes').insert({ poll_id: poll.id, user_id: profile.id, option_index: index })
      setVotes((prev) => [...prev, { option_index: index, user_id: profile.id }])
      setUserVote(index)
    } catch (err) {
      console.error('poll vote:', err)
    }
  }

  function dismissPoll() {
    setDismissed(true)
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(`poll-dismissed-${poll.id}`, '1')
    }
  }

  return (
    <div
      style={{
        position: 'absolute',
        bottom: 72,
        left: 12,
        zIndex: 900,
        width: 220,
        background: 'rgba(10,10,15,0.92)',
        border: '1px solid rgba(108,99,255,0.25)',
        borderRadius: 16,
        padding: '12px 12px 10px',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <p style={{ margin: 0, color: '#e8e8f0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 12, lineHeight: 1.4 }}>
          {poll.question}
        </p>
        <button
          type="button"
          onClick={dismissPoll}
          style={{ border: 0, background: 'transparent', color: '#7a7a9a', cursor: 'pointer', padding: 0, display: 'flex' }}
        >
          <X size={14} />
        </button>
      </div>

      <div style={{ marginTop: 10 }}>
        {(poll.options || []).map((option, index) => {
          const votesForOption = votes.filter((item) => item.option_index === index).length
          const percent = Math.round((votesForOption / totalVotes) * 100) || 0

          if (userVote !== null) {
            const isMine = userVote === index
            return (
              <div
                key={`${poll.id}-${index}`}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  borderRadius: 8,
                  border: `1px solid ${isMine ? 'rgba(108,99,255,0.5)' : 'rgba(108,99,255,0.16)'}`,
                  background: 'rgba(108,99,255,0.05)',
                  padding: '7px 8px',
                  marginBottom: 6,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    width: `${percent}%`,
                    background: 'rgba(108,99,255,0.15)',
                  }}
                />
                <div style={{ position: 'relative', zIndex: 1, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ color: isMine ? '#9f99ff' : '#e8e8f0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
                    {option}
                  </span>
                  <span style={{ color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Mono, monospace' }}>{percent}%</span>
                </div>
              </div>
            )
          }

          return (
            <button
              key={`${poll.id}-${index}`}
              type="button"
              disabled={!profile}
              onClick={() => handleVote(index)}
              style={{
                width: '100%',
                marginBottom: 6,
                borderRadius: 8,
                padding: '6px 8px',
                border: '1px solid rgba(108,99,255,0.2)',
                background: profile ? 'rgba(108,99,255,0.1)' : 'rgba(108,99,255,0.05)',
                color: profile ? '#e8e8f0' : '#7a7a9a',
                fontSize: 11,
                fontFamily: 'DM Sans, sans-serif',
                fontWeight: 700,
                cursor: profile ? 'pointer' : 'not-allowed',
                textAlign: 'left',
              }}
            >
              {option}
            </button>
          )
        })}
      </div>

      {!profile && userVote === null && (
        <p style={{ margin: '2px 0 0', color: '#ffa94d', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
          Crie uma conta para votar
        </p>
      )}

      <p style={{ margin: '8px 0 0', color: '#7a7a9a', fontSize: 10, fontFamily: 'DM Sans, sans-serif' }}>
        {footerText}
      </p>
    </div>
  )
}
