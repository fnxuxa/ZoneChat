import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowRight, Ban, Crown, EyeOff, Flame, Lock, MessageCircle, Rocket, ShieldCheck, Users, X, Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { applySeo, absoluteUrl } from '../lib/seo'
import { adultErrorMessage, quickAdultSignup } from '../lib/adult'
import { BOOST_PLANS, PASS_PRODUCTS, formatBRL } from '../lib/products'
import AdultEntryForm from './AdultEntryForm.jsx'

const ACCENT = '#ff4d6d'
const BG = '#0a0a0f'

const FAQ = [
  ['O chat +18 do ZoneChat é grátis?', 'Sim. Entrar, ver quem está online e conversar é grátis. Contas grátis abrem até 5 conversas novas sem resposta por dia; o Passe 24h libera conversas ilimitadas.'],
  ['Precisa de cadastro ou e-mail?', 'Não. Você entra como convidado em 1 toque: só confirma a data de nascimento e escolhe com quem quer conversar. Se quiser, cria conta depois para não perder suas conversas.'],
  ['Como funciona a Sala +18?', 'A Sala mostra quem está online agora com o +18 ativado. Você filtra por mulheres, homens ou todos, e por cidade, estado ou Brasil, e chama no privado quem quiser.'],
  ['É anônimo?', 'Sim. Você usa um apelido, sua localização exata nunca é usada e dá para esconder até a cidade. As mensagens são apagadas automaticamente em 48 horas.'],
  ['É seguro?', 'Só maiores de 18 entram. Toda conversa tem denunciar e bloquear a 1 toque, convidados não enviam fotos no +18 e quem desrespeita as regras é banido.'],
  ['Posso vender conteúdo ou pedir dinheiro?', 'Não. É proibido vender conteúdo, fazer programa ou pedir pagamento a outros usuários. Contas assim são banidas.'],
]

function useAdultCount() {
  const [count, setCount] = useState(null)
  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const { data } = await supabase.rpc('sala18_count')
        const row = Array.isArray(data) ? data[0] : data
        if (!cancelled && row) setCount(row)
      } catch { /* sem contador */ }
    }
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, 60 * 1000)
    return () => { cancelled = true; clearInterval(timer) }
  }, [])
  return count
}

function FaqJsonLd({ page }) {
  const data = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'ZoneChat — Chat +18',
      url: absoluteUrl(page.canonical),
      applicationCategory: 'CommunicationApplication',
      operatingSystem: 'Web',
      description: page.description,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
    },
  ]
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />
}

function LiveBadge({ count }) {
  const online = count?.online ?? null
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '7px 12px', borderRadius: 999, background: 'rgba(255,77,109,0.12)', border: '1px solid rgba(255,77,109,0.35)', color: '#ffd0d8', fontSize: 12.5, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>
      <span style={{ width: 8, height: 8, borderRadius: 99, background: ACCENT, boxShadow: `0 0 0 4px rgba(255,77,109,0.25)`, animation: 'pulse 1.6s infinite' }} />
      {online === null ? 'Sala +18 ao vivo' : online > 0 ? `${online} online agora na Sala +18` : 'Sala +18 aberta agora'}
    </span>
  )
}

function SalaPreview({ count }) {
  const online = count?.online || 0
  const rows = Math.min(Math.max(online, 3), 5)
  const tones = ['#f06595', '#74c0fc', '#ffa94d', '#a9e34b', '#da77f2']
  return (
    <div aria-hidden="true" style={{ position: 'relative', borderRadius: 22, border: '1px solid rgba(255,77,109,0.25)', background: '#11111a', padding: 14, boxShadow: '0 30px 80px rgba(0,0,0,0.55)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#f4f4fb', fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 15 }}>
          <Flame size={15} color={ACCENT} /> Sala +18
        </span>
        <span style={{ color: '#00d4aa', fontSize: 11, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>● online agora</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4, padding: 3, background: '#181824', borderRadius: 10, marginBottom: 10 }}>
        {['Mulheres', 'Homens', 'Todos'].map((label, i) => (
          <span key={label} style={{ textAlign: 'center', padding: '6px 0', borderRadius: 8, fontSize: 11, fontWeight: 700, fontFamily: 'DM Sans, sans-serif', background: i === 0 ? ACCENT : 'transparent', color: i === 0 ? '#fff' : '#8a8aa5' }}>{label}</span>
        ))}
      </div>
      <div style={{ display: 'grid', gap: 7, filter: 'blur(3.5px)', userSelect: 'none' }}>
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: 9, borderRadius: 12, background: '#181824', border: '1px solid #262636' }}>
            <span style={{ width: 36, height: 36, borderRadius: 99, background: tones[i % tones.length], flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', height: 9, width: `${55 + (i * 9) % 30}%`, borderRadius: 6, background: '#3a3a52' }} />
              <span style={{ display: 'block', height: 7, width: '38%', borderRadius: 6, background: '#2a2a3d', marginTop: 6 }} />
            </span>
            <span style={{ width: 62, height: 28, borderRadius: 99, background: ACCENT, opacity: 0.85 }} />
          </div>
        ))}
      </div>
      <div style={{ position: 'absolute', inset: 'auto 14px 14px 14px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '9px 10px', borderRadius: 12, background: 'rgba(10,10,15,0.88)', border: '1px solid #2a2a3d', color: '#e8e8f0', fontSize: 12, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }}>
        <Lock size={13} /> Entre para ver quem está online
      </div>
    </div>
  )
}

export default function AdultLandingPage({ page, onLogin, onEnter, onSignupStart, onSignupEnd }) {
  const count = useAdultCount()
  const [sheetOpen, setSheetOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => { applySeo(page) }, [page])

  async function handleSubmit(values) {
    setBusy(true)
    onSignupStart?.()
    try {
      const profile = await quickAdultSignup(values)
      onEnter?.(profile)
    } catch (err) {
      console.error('adult signup:', err)
      toast.error(adultErrorMessage(err))
      onSignupEnd?.()
    } finally {
      setBusy(false)
    }
  }

  const cta = (label = 'Entrar agora — tenho 18+') => (
    <button
      type="button"
      onClick={() => setSheetOpen(true)}
      style={{
        width: '100%', maxWidth: 420, minHeight: 56, borderRadius: 16, border: 0, cursor: 'pointer',
        background: 'linear-gradient(135deg, #ff4d6d, #c2185b)', color: '#fff',
        fontFamily: 'DM Sans, sans-serif', fontSize: 17, fontWeight: 800,
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        boxShadow: '0 16px 40px rgba(255,77,109,0.35)',
      }}
    >
      {label} <ArrowRight size={19} />
    </button>
  )

  const pass24 = PASS_PRODUCTS.find((p) => p.id === 'pass_24h')
  const boost30 = BOOST_PLANS.find((p) => p.minutes === 30)

  return (
    <div style={{ minHeight: '100dvh', background: BG, color: '#e8e8f0', overflowX: 'hidden' }}>
      <FaqJsonLd page={page} />

      <header style={{ position: 'sticky', top: 0, zIndex: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: 'calc(10px + env(safe-area-inset-top, 0px)) 16px 10px', background: 'rgba(10,10,15,0.9)', backdropFilter: 'blur(10px)', borderBottom: '1px solid #1d1d2b' }}>
        <a href="/" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#f4f4fb', textDecoration: 'none', fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 16 }}>
          <span style={{ width: 30, height: 30, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'rgba(255,77,109,0.16)' }}><Flame size={16} color={ACCENT} /></span>
          ZoneChat
        </a>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" onClick={onLogin} style={{ minHeight: 38, padding: '0 12px', borderRadius: 10, border: '1px solid #2a2a3d', background: 'transparent', color: '#c9c9db', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
            Já tenho conta
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1040, margin: '0 auto', padding: '0 16px' }}>
        {/* Hero */}
        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 28, alignItems: 'center', padding: '28px 0 36px' }}>
          <div style={{ display: 'grid', gap: 16, justifyItems: 'start' }}>
            <LiveBadge count={count} />
            <h1 style={{ margin: 0, fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 'clamp(32px, 9vw, 54px)', lineHeight: 1.02, letterSpacing: '-0.02em', color: '#fff' }}>
              Chat +18 anônimo com quem está <span style={{ color: ACCENT }}>online agora</span>
            </h1>
            <p style={{ margin: 0, color: '#b8b8d0', fontSize: 16.5, lineHeight: 1.55, fontFamily: 'DM Sans, sans-serif', maxWidth: 520 }}>
              Sem e-mail, sem cadastro chato. Confirme que tem 18+, escolha se quer conversar com mulheres, homens ou todos, e chame no privado quem estiver online.
            </p>
            {cta()}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, color: '#8a8aa5', fontSize: 12.5, fontFamily: 'DM Sans, sans-serif' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><Zap size={13} color="#ffd166" /> Entra em 10 segundos</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><EyeOff size={13} color="#9f99ff" /> Anônimo</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><ShieldCheck size={13} color="#00d4aa" /> Só maiores de 18</span>
            </div>
          </div>
          <SalaPreview count={count} />
        </section>

        {/* Como funciona */}
        <section style={{ padding: '28px 0', borderTop: '1px solid #1d1d2b' }}>
          <p style={eyebrow}>Como funciona</p>
          <h2 style={h2}>Do Google à conversa em 3 toques</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 18 }}>
            {[
              [ShieldCheck, '1. Confirme 18+', 'Só sua data de nascimento. Nada de e-mail ou senha.'],
              [Users, '2. Veja quem está online', 'Filtre por mulheres, homens ou todos, na sua cidade, estado ou no Brasil.'],
              [MessageCircle, '3. Chame no privado', 'Conversa 1:1 já no modo +18, com quem também escolheu estar lá.'],
            ].map(([Icon, title, text]) => (
              <article key={title} style={card}>
                <Icon size={20} color={ACCENT} />
                <h3 style={h3}>{title}</h3>
                <p style={pText}>{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Preco transparente */}
        <section style={{ padding: '28px 0', borderTop: '1px solid #1d1d2b' }}>
          <p style={eyebrow}>Preço claro</p>
          <h2 style={h2}>Grátis para entrar e conversar</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, marginTop: 18 }}>
            <article style={card}>
              <p style={{ ...h3, marginTop: 0 }}>Grátis</p>
              <p style={pText}>Entrar na Sala, ver quem está online e até 5 conversas novas sem resposta por dia.</p>
            </article>
            <article style={{ ...card, borderColor: 'rgba(255,209,102,0.4)', background: 'linear-gradient(180deg, rgba(255,209,102,0.07), #13131c)' }}>
              <p style={{ ...h3, marginTop: 0, display: 'flex', alignItems: 'center', gap: 6, color: '#ffd166' }}><Crown size={16} /> Passe 24h · {formatBRL(pass24?.price || 4.9)}</p>
              <p style={pText}>Conversas ilimitadas, seu perfil acima dos grátis na Sala com selo e ver quem visitou. Sem assinatura.</p>
            </article>
            <article style={{ ...card, borderColor: 'rgba(159,153,255,0.35)' }}>
              <p style={{ ...h3, marginTop: 0, display: 'flex', alignItems: 'center', gap: 6, color: '#c4bfff' }}><Rocket size={16} /> Destaque 30 min · {formatBRL(boost30?.price || 2.9)}</p>
              <p style={pText}>Seu perfil em 1º lugar na Sala por 30 minutos. Mais gente te vê e te chama.</p>
            </article>
          </div>
          <p style={{ ...pText, marginTop: 12, fontSize: 12 }}>Pagamento por Pix ou cartão. Você nunca paga para ver conteúdo e ninguém pode cobrar você dentro do chat.</p>
        </section>

        {/* Regras */}
        <section style={{ padding: '28px 0', borderTop: '1px solid #1d1d2b' }}>
          <p style={eyebrow}>Regras da Sala</p>
          <h2 style={h2}>Adulto, mas com respeito</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginTop: 18 }}>
            {[
              [ShieldCheck, 'Só maiores de 18', 'Menores são proibidos e banidos. Data de nascimento obrigatória.'],
              [MessageCircle, 'Consentimento', 'Só aparece na Sala quem ativou o +18. "Não" é não: insistência dá ban.'],
              [Ban, 'Denunciar e bloquear', 'Em 1 toque, em qualquer conversa. Bloqueado some da sua Sala.'],
              [Lock, 'Sem venda de conteúdo', 'Proibido vender fotos, fazer programa ou pedir Pix a outros usuários.'],
            ].map(([Icon, title, text]) => (
              <article key={title} style={card}>
                <Icon size={18} color="#9f99ff" />
                <h3 style={h3}>{title}</h3>
                <p style={pText}>{text}</p>
              </article>
            ))}
          </div>
        </section>

        {/* FAQ (SEO) */}
        <section style={{ padding: '28px 0', borderTop: '1px solid #1d1d2b' }}>
          <p style={eyebrow}>Perguntas frequentes</p>
          <h2 style={h2}>Chat +18 online: antes de entrar</h2>
          <div style={{ display: 'grid', gap: 8, marginTop: 16 }}>
            {FAQ.map(([q, a]) => (
              <details key={q} style={{ ...card, padding: '14px 16px' }}>
                <summary style={{ cursor: 'pointer', color: '#f4f4fb', fontWeight: 700, fontSize: 14.5, fontFamily: 'DM Sans, sans-serif' }}>{q}</summary>
                <p style={{ ...pText, marginTop: 8 }}>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section style={{ padding: '30px 0 44px', borderTop: '1px solid #1d1d2b', display: 'grid', justifyItems: 'center', gap: 14, textAlign: 'center' }}>
          <h2 style={{ ...h2, margin: 0 }}>Tem gente online esperando conversa</h2>
          {cta('Entrar na Sala +18')}
          <p style={{ ...pText, fontSize: 12 }}>
            Prefere algo sem +18? <a href="/" style={{ color: '#c9c5ff' }}>Conheça o mural da sua cidade</a>.
          </p>
        </section>
      </main>

      <footer style={{ borderTop: '1px solid #1d1d2b', padding: '18px 16px calc(96px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexWrap: 'wrap', gap: 14, justifyContent: 'center', color: '#6f6f8a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>
        <a href="/termos-de-uso" style={{ color: '#8a8aa5' }}>Termos de uso</a>
        <a href="/politica-de-privacidade" style={{ color: '#8a8aa5' }}>Privacidade</a>
        <a href="/chat-anonimo" style={{ color: '#8a8aa5' }}>Chat anônimo</a>
        <span>© ZoneChat · somente maiores de 18 anos</span>
      </footer>

      {/* Sticky CTA no celular */}
      {!sheetOpen && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 30, padding: '10px 16px calc(10px + env(safe-area-inset-bottom, 0px))', background: 'linear-gradient(180deg, rgba(10,10,15,0), rgba(10,10,15,0.96) 35%)', display: 'flex', justifyContent: 'center' }}>
          {cta()}
        </div>
      )}

      <AnimatePresence>
        {sheetOpen && (
          <motion.div
            key="sheet-bg"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !busy && setSheetOpen(false)}
            style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(5,5,10,0.78)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
          >
            <motion.div
              key="sheet"
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(event) => event.stopPropagation()}
              style={{ width: '100%', maxWidth: 480, maxHeight: '92dvh', overflowY: 'auto', background: '#14141e', borderTop: '1px solid #2a2a3d', borderRadius: '22px 22px 0 0', padding: '18px 16px calc(20px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#fff', fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 19 }}>
                  <Flame size={18} color={ACCENT} /> Entrar na Sala +18
                </span>
                <button type="button" aria-label="Fechar" onClick={() => !busy && setSheetOpen(false)} style={{ width: 40, height: 40, margin: '-8px -8px 0 0', display: 'grid', placeItems: 'center', background: 'none', border: 0, color: '#8a8aa5', cursor: 'pointer' }}>
                  <X size={18} />
                </button>
              </div>
              <AdultEntryForm busy={busy} onSubmit={handleSubmit} submitLabel="Entrar agora" />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

const eyebrow = { margin: 0, color: ACCENT, fontSize: 12, fontWeight: 800, letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: 'DM Sans, sans-serif' }
const h2 = { margin: '6px 0 0', color: '#fff', fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 'clamp(22px, 6vw, 32px)', lineHeight: 1.15 }
const h3 = { margin: '10px 0 4px', color: '#f4f4fb', fontSize: 15.5, fontWeight: 800, fontFamily: 'DM Sans, sans-serif' }
const pText = { margin: 0, color: '#a5a5bd', fontSize: 14, lineHeight: 1.55, fontFamily: 'DM Sans, sans-serif' }
const card = { borderRadius: 16, border: '1px solid #23233a', background: '#13131c', padding: 16 }
