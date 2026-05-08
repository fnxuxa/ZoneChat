import { useMemo, useState } from 'react'
import { AlertTriangle, Eye, EyeOff, Flag, Heart, X } from 'lucide-react'
import { toast } from 'sonner'

const REPORT_OPTIONS = [
  { value: 'adult_outside_adult_zone', label: 'Conteúdo +18 sem blur/tag +18' },
  { value: 'harassment', label: 'Assédio ou ameaça' },
  { value: 'spam', label: 'Spam ou golpe' },
  { value: 'illegal', label: 'Conteúdo ilegal' },
  { value: 'other', label: 'Outro' },
]

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime()
  const min = Math.floor(diff / 60000)
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `há ${h}h`
  return `há ${Math.floor(h / 24)} dia(s)`
}

function audienceLabel(item) {
  return item?.liked ? 'heart' : 'eye'
}

export default function StoryViewer({
  story,
  isOwner = false,
  canHide = false,
  onClose,
  onToggleLike,
  onReport,
  onHideOwner,
  audience = [],
}) {
  const [revealed, setRevealed] = useState(false)
  const [reportOpen, setReportOpen] = useState(false)
  const [reportReason, setReportReason] = useState('adult_outside_adult_zone')
  const [busy, setBusy] = useState(false)
  const [showAudience, setShowAudience] = useState(false)

  const hiddenByBlur = story?.adult_blur && !revealed && !isOwner
  const liked = Boolean(story?.liked)
  const hasAudience = audience.length > 0
  const audienceSummary = useMemo(() => {
    return audience.map((item) => ({
      ...item,
      marker: audienceLabel(item),
    }))
  }, [audience])

  if (!story) return null

  async function handleLike() {
    if (!onToggleLike || busy) return
    setBusy(true)
    try {
      await onToggleLike()
    } catch (err) {
      console.error('handleLike:', err)
      toast.error('Não foi possível curtir esse story agora.')
    } finally {
      setBusy(false)
    }
  }

  async function handleReport() {
    if (!onReport || busy) return
    setBusy(true)
    try {
      await onReport(reportReason)
      setReportOpen(false)
    } catch (err) {
      console.error('handleReport:', err)
      toast.error('Não foi possível denunciar esse story agora.')
    } finally {
      setBusy(false)
    }
  }

  async function handleHide() {
    if (!onHideOwner || busy) return
    setBusy(true)
    try {
      await onHideOwner()
    } catch (err) {
      console.error('handleHide:', err)
      toast.error('Não foi possível ocultar os stories dessa pessoa.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 15020, background: 'rgba(6,7,10,0.9)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: 'min(440px, 100%)', maxHeight: '92vh', overflow: 'hidden', borderRadius: 24, border: '1px solid rgba(108,99,255,0.28)', background: '#0f1018', boxShadow: '0 24px 80px rgba(0,0,0,0.45)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '14px 16px', borderBottom: '1px solid #242436' }}>
          <div style={{ minWidth: 0 }}>
            <p style={{ margin: 0, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {story.profile?.username || 'Story'}
            </p>
            <p style={{ margin: '4px 0 0', color: '#7a7a9a', fontSize: 11 }}>
              {timeAgo(story.created_at)} · expira em 24h
            </p>
          </div>
          <button type="button" onClick={onClose} style={{ width: 34, height: 34, borderRadius: 999, border: '1px solid #2a2a3d', background: '#141522', color: '#e8e8f0', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ position: 'relative', background: '#0a0a0f' }}>
          <img
            src={story.signed_url}
            alt={story.caption || 'story'}
            style={{
              display: 'block',
              width: '100%',
              maxHeight: '60vh',
              objectFit: 'contain',
              background: '#0a0a0f',
              filter: hiddenByBlur ? 'blur(28px) saturate(0.85)' : 'none',
              transform: hiddenByBlur ? 'scale(1.03)' : 'none',
              transition: 'filter 180ms ease, transform 180ms ease',
            }}
          />

          {story.adult_blur && (
            <div style={{ position: 'absolute', top: 14, left: 14, display: 'inline-flex', alignItems: 'center', gap: 6, borderRadius: 999, border: '1px solid rgba(255,107,107,0.35)', background: 'rgba(28,12,16,0.72)', color: '#ffb8b8', padding: '6px 10px', fontSize: 11, fontWeight: 700 }}>
              <AlertTriangle size={12} />
              +18 com blur
            </div>
          )}

          {hiddenByBlur && (
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
              <div style={{ maxWidth: 280, textAlign: 'center', borderRadius: 18, border: '1px solid rgba(255,107,107,0.28)', background: 'rgba(12,13,20,0.85)', padding: 16 }}>
                <p style={{ margin: 0, color: '#f4f4fb', fontWeight: 700, fontSize: 15, fontFamily: 'Syne, sans-serif' }}>Story marcado como +18</p>
                <p style={{ margin: '8px 0 0', color: '#c5c5d6', fontSize: 12, lineHeight: 1.55 }}>
                  O autor marcou esse story com blur. Revele só se quiser ver.
                </p>
                <button type="button" onClick={() => setRevealed(true)} className="btn-primary" style={{ marginTop: 14, width: '100%', justifyContent: 'center', display: 'inline-flex', gap: 8, alignItems: 'center' }}>
                  <Eye size={14} />
                  Revelar story
                </button>
              </div>
            </div>
          )}
        </div>

        <div style={{ padding: 16, display: 'grid', gap: 12 }}>
          {story.caption ? (
            <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, lineHeight: 1.65, fontFamily: 'DM Sans, sans-serif', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {story.caption}
            </p>
          ) : (
            <p style={{ margin: 0, color: '#7a7a9a', fontSize: 12 }}>Sem legenda.</p>
          )}

          {isOwner ? (
            <div style={{ borderRadius: 16, border: '1px solid #2a2a3d', background: '#141522', padding: 14 }}>
              <button type="button" onClick={() => setShowAudience((prev) => !prev)} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, border: 0, background: 'transparent', color: '#e8e8f0', cursor: 'pointer', padding: 0 }}>
                <div>
                  <p style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Quem viu / curtiu</p>
                  <p style={{ margin: '4px 0 0', fontSize: 11, color: '#7a7a9a' }}>{audience.length} interação(ões)</p>
                </div>
                <span style={{ fontSize: 11, color: '#9f99ff' }}>{showAudience ? 'fechar' : 'expandir'}</span>
              </button>
              {showAudience && (
                <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
                  {!hasAudience ? (
                    <p style={{ margin: 0, color: '#7a7a9a', fontSize: 12 }}>Ninguém viu ainda.</p>
                  ) : audienceSummary.map((item) => (
                    <div key={item.viewer_id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 12,
                          background: item.profile?.avatar_color || '#6c63ff',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 700,
                          fontFamily: 'Syne, sans-serif',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {item.profile?.avatar_signed_url ? <img src={item.profile.avatar_signed_url} alt={item.profile.username} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : String(item.profile?.username || '?').slice(0, 2).toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontWeight: 600 }}>{item.profile?.username || item.viewer_id}</p>
                        <p style={{ margin: '2px 0 0', color: '#7a7a9a', fontSize: 11 }}>{timeAgo(item.viewed_at)}</p>
                      </div>
                      {item.marker === 'heart' ? (
                        <Heart size={16} color="#ff6b6b" fill="#ff6b6b" />
                      ) : (
                        <Eye size={16} color="#74c0fc" />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" onClick={handleLike} className="btn-ghost text-xs" disabled={busy} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Heart size={14} color={liked ? '#ff6b6b' : 'currentColor'} fill={liked ? '#ff6b6b' : 'none'} />
                {liked ? 'Curtido' : 'Curtir'}
              </button>
              {canHide && (
                <button type="button" onClick={handleHide} className="btn-ghost text-xs" disabled={busy} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <EyeOff size={14} />
                  Ocultar stories
                </button>
              )}
              <button type="button" onClick={() => setReportOpen((prev) => !prev)} className="btn-ghost text-xs" disabled={busy} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Flag size={14} />
                Denunciar
              </button>
            </div>
          )}

          {!isOwner && reportOpen && (
            <div style={{ borderRadius: 16, border: '1px solid #2a2a3d', background: '#141522', padding: 14, display: 'grid', gap: 10 }}>
              <div>
                <p style={{ margin: 0, color: '#f4f4fb', fontWeight: 700, fontSize: 14 }}>Denunciar story</p>
                <p style={{ margin: '4px 0 0', color: '#7a7a9a', fontSize: 11 }}>
                  Se era conteúdo +18 sem blur/tag, use a primeira opção.
                </p>
              </div>
              {REPORT_OPTIONS.map((reason) => (
                <label key={reason.value} style={{ display: 'flex', alignItems: 'center', gap: 10, borderRadius: 12, border: '1px solid #2a2a3d', background: reportReason === reason.value ? 'rgba(108,99,255,0.12)' : '#101019', padding: '10px 12px', cursor: 'pointer' }}>
                  <input type="radio" name="story-report-reason" value={reason.value} checked={reportReason === reason.value} onChange={(event) => setReportReason(event.target.value)} />
                  <span style={{ color: '#e8e8f0', fontSize: 12 }}>{reason.label}</span>
                </label>
              ))}
              <button type="button" onClick={handleReport} className="btn-primary" disabled={busy}>
                Enviar denúncia
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
