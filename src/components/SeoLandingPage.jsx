import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  MapPin,
  Shield,
  Users,
  Zap,
  ArrowRight,
  Search,
  BadgeCheck,
  GraduationCap,
  Music,
  Home,
  BookOpen,
  Calendar,
  Camera,
  Crown,
  PartyPopper,
  Shuffle,
  Gift,
  Rocket,
  BellRing,
  Star,
  TrendingUp,
} from 'lucide-react'
import { applySeo, absoluteUrl } from '../lib/seo'
import { supabase } from '../lib/supabaseClient'

const SPLINE_HERO_URL = 'https://my.spline.design/followmaskcopycopy-I4rJ9ttBQrmI9DpJ2CedMBEP-kEf/'
const SPLINE_RADAR_URL = 'https://my.spline.design/radarmaskcopycopy-TodiaU5K5D0ihtoyfsyQjX4S-jzu/'
const SPLINE_FIRE_URL = 'https://my.spline.design/firecharactercopycopy-j9q9oROtWvfJ2KI6dgvMK3xD-mCP/'

const comparisons = [
  ['Omegle', 'Conversa aleatória pura', 'ZoneChat tem chat aleatório instantâneo também, mas soma mapa, áreas e grupos regionais.'],
  ['Buzzr', 'Chat rápido com desconhecidos', 'ZoneChat organiza conversas por zonas escolhidas no mapa, além do bate-papo aleatório.'],
  ['Chat online comum', 'Salas amplas e sem contexto', 'ZoneChat aproxima pessoas que querem conversar na mesma região.'],
]

const faqs = [
  ['O ZoneChat é um chat anônimo?', 'Sim. Você pode entrar como convidado, selecionar uma área e conversar sem publicar sua localização exata.'],
  ['É parecido com Omegle?', 'A ideia de conversar com desconhecidos existe, mas o ZoneChat usa mapa e zonas temporárias para dar contexto às conversas. Não temos afiliação com Omegle.'],
  ['Dá para conversar com desconhecidos?', 'Sim. O ZoneChat foi feito para conversar com desconhecidos online, mas com o contexto de uma área escolhida no mapa.'],
  ['Tem chat +18?', 'Sim. O ZoneChat tem chat +18 com consentimento: a conversa só muda para +18 quando as duas pessoas aceitam no próprio chat.'],
  ['Dá para usar como chat online no celular?', 'Sim. A interface é mobile-first, com mapa, pessoas próximas, grupos regionais e mensagens em tempo real.'],
  ['Minha localização real aparece?', 'Não. O app trabalha com uma área selecionada no mapa, não com um pin exato da sua posição.'],
  ['O que é o passe premium de eventos?', 'Com o passe premium você marca um evento no mapa (festa, happy hour, treino, cinema e mais), define a duração e pode colocar uma foto no pin para divulgar. O pin some sozinho quando o horário termina.'],
  ['Preciso escolher uma área pra conversar?', 'Não necessariamente. Também tem o chat aleatório instantâneo: você cai direto numa conversa com quem também está disponível agora, sem selecionar zona.'],
  ['Dá pra anunciar meu bar ou evento no mapa?', 'Sim. Qualquer pessoa pode colocar um pin de destaque (dourado, com foto) pra divulgar um comércio ou evento, escolhendo entre 3 dias, 5 dias, 1 semana ou 1 mês.'],
]

const USE_CASES = [
  {
    Icon: GraduationCap,
    tag: 'Hoje, 12h · Campus',
    title: 'Na faculdade',
    desc: 'Você entra na zona do campus. Vê 11 pessoas disponíveis. Uma delas tá na fila do RU do seu lado e você nem sabia.',
    messages: [
      { me: false, text: 'oi, tô no RU também 👀' },
      { me: true, text: 'sério?? eu tô na fila agora' },
      { me: false, text: 'eu também haha vamo almoçar junto?' },
    ],
  },
  {
    Icon: Music,
    tag: 'Agora · Evento',
    title: 'Na festa',
    desc: 'Você marca o evento no mapa com foto e todo mundo por perto vê onde vai rolar. Quem também tá lá entra no grupo e já começa a conversar.',
    messages: [
      { me: false, text: 'você tá no show agora?' },
      { me: true, text: 'sim! perto do palco' },
      { me: false, text: 'eu também, vou te achar 🎶' },
    ],
  },
  {
    Icon: Home,
    tag: 'Área local',
    title: 'No seu bairro',
    desc: 'Você seleciona a área onde mora. Pessoas que passam por ali e querem conversar aparecem no mapa.',
    messages: [
      { me: false, text: 'você é daqui do bairro?' },
      { me: true, text: 'sim, moro aqui há 2 anos' },
      { me: false, text: 'eu mudei semana passada!' },
    ],
  },
  {
    Icon: BookOpen,
    tag: 'Silêncio · Foco',
    title: 'Na biblioteca',
    desc: 'Você e mais 4 pessoas estão na mesma zona silenciosa. Uma delas tá estudando pra mesma prova que você.',
    messages: [
      { me: false, text: 'estudando pra prova de cálculo?' },
      { me: true, text: 'sim!! você também?' },
      { me: false, text: 'vamo fazer grupo de estudo?' },
    ],
  },
]

const ABOUT_SECTIONS = {
  '/': {
    eyebrow: 'Sobre o ZoneChat',
    title: 'Conversa por região, não por sorte',
    body: 'Cansou de chat aleatório que conecta você com qualquer pessoa do mundo? No ZoneChat, a ideia é diferente: você escolhe a região no mapa e conversa com pessoas que também têm interesse naquela área.',
    notice: 'O ZoneChat ainda está começando. Para encontrar mais pessoas, entre nos horários de pico: todos os dias às 21h.',
  },
  '/chat-anonimo': {
    eyebrow: 'Sobre este chat',
    title: 'Anonimato com contexto local',
    body: 'O ZoneChat mantém a proposta de chat anônimo, mas troca a conversa jogada ao acaso por uma área escolhida no mapa. Você entra sem perfil público e fala com quem também quer conversar naquela região digital.',
  },
  '/chat-com-estranhos': {
    eyebrow: 'Sobre este chat',
    title: 'Estranhos, mas dentro de uma área escolhida',
    body: 'Em vez de cair em qualquer sala aleatória, aqui você define a região antes da conversa. Isso deixa o papo com estranhos mais contextual, seja para bairro, cidade, evento ou campus.',
  },
  '/chat-com-desconhecidos': {
    eyebrow: 'Sobre este chat',
    title: 'Desconhecidos com um ponto em comum',
    body: 'O diferencial do ZoneChat é simples: você conversa com desconhecidos, mas dentro de uma zona que também faz sentido para a outra pessoa. Isso reduz a sensação de chat solto e aproxima conversas mais naturais.',
  },
  '/chat-18': {
    eyebrow: 'Sobre este chat',
    title: 'Área escolhida e consentimento no próprio chat',
    body: 'No chat +18 do ZoneChat, a conversa adulta não fica liberada por padrão. Primeiro existe a escolha da área no mapa; depois, qualquer conteúdo +18 só pode acontecer quando os dois aceitam explicitamente dentro da conversa.',
  },
  '/chat-online': {
    eyebrow: 'Sobre este chat',
    title: 'Chat online com recorte de região',
    body: 'O ZoneChat funciona como um chat online mais direcionado: você marca uma zona, vê quem também está disponível por ali e entra no papo sem depender de feed, algoritmo ou match demorado.',
  },
  '/omegle': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Menos aleatório do que um chat tipo Omegle',
    body: 'Se a ideia é encontrar uma alternativa ao Omegle, aqui a diferença está no contexto. O ZoneChat continua anônimo e rápido, mas você entra em conversas guiadas por uma área do mapa, não por sorte pura.',
  },
  '/alternativa-omegle': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Uma alternativa ao Omegle com foco em região',
    body: 'Para quem quer algo no espírito do Omegle, mas com mais contexto, o ZoneChat organiza as conversas por zonas temporárias no mapa. Você escolhe a área antes e conversa com quem também se interessa por ela.',
  },
  '/buzzr': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Uma alternativa ao Buzzr com mapa',
    body: 'O ZoneChat segue a ideia de conversar com desconhecidos online, mas adiciona um recorte regional. Em vez de trocar de conversa até achar algo interessante, você entra direto em uma área que faz sentido para você.',
  },
  '/alternativa-buzzr': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Chat anônimo com mais direção do que o Buzzr',
    body: 'Quem procura uma alternativa ao Buzzr encontra aqui uma proposta mais contextual. O mapa ajuda a filtrar o papo por região, evento ou bairro, mantendo o formato leve e anônimo.',
  },
}

function useDeferredSpline(delay = 700) {
  const [enabled, setEnabled] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    if (!window.matchMedia('(min-width: 901px)').matches) return undefined

    let timeoutId
    let idleId
    const show = () => setEnabled(true)

    if ('requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(show, { timeout: delay + 900 })
    } else {
      timeoutId = window.setTimeout(show, delay)
    }

    return () => {
      if (idleId) window.cancelIdleCallback?.(idleId)
      if (timeoutId) window.clearTimeout(timeoutId)
    }
  }, [delay])

  return enabled
}


function useOnlineCount() {
  const [count, setCount] = useState(null)

  useEffect(() => {
    // Apenas se inscreve no canal de presença — sem track, pois o usuário não está logado.
    // O presenceState() reflete exatamente os mesmos usuários que o App conta em onlineCount.
    const channel = supabase.channel('presence:online')

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState()
        setCount(Object.keys(state).length)
      })
      .subscribe()

    return () => {
      channel.unsubscribe()
    }
  }, [])

  return count
}

function useNewProfilesCount(days = 7) {
  const [count, setCount] = useState(null)

  useEffect(() => {
    let cancelled = false
    supabase.rpc('count_new_profiles', { p_days: days }).then(({ data, error }) => {
      if (error) { console.error('count_new_profiles:', error); return }
      if (!cancelled) setCount(data)
    })
    return () => { cancelled = true }
  }, [days])

  return count
}

function OnlineCounter({ count }) {
  if (count === null) return null

  return (
    <>
      <style>{`@keyframes pulse-dot { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(1.3)} }`}</style>
      <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.32, duration: 0.5 }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        marginTop: 14,
        background: 'rgba(0,212,170,0.08)',
        border: '1px solid rgba(0,212,170,0.2)',
        borderRadius: 99,
        padding: '6px 14px',
      }}
    >
      <span style={{
        width: 7, height: 7, borderRadius: '50%',
        background: '#00d4aa',
        boxShadow: '0 0 6px #00d4aa',
        flexShrink: 0,
        animation: 'pulse-dot 2s ease-in-out infinite',
      }} />
      <span style={{
        fontFamily: 'DM Sans, sans-serif',
        fontSize: 13,
        fontWeight: 600,
        color: '#00d4aa',
      }}>
        <strong style={{ fontFamily: 'DM Mono, monospace' }}>{count}</strong>
        {' '}pessoa{count !== 1 ? 's' : ''} online agora
      </span>
    </motion.div>
    </>
  )
}

function SeoJsonLd({ page }) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'ZoneChat',
    url: absoluteUrl(page.canonical),
    applicationCategory: 'CommunicationApplication',
    operatingSystem: 'Web',
    description: page.description,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
    featureList: [
      'chat anônimo online',
      'chat com desconhecidos por mapa',
      'conversar com desconhecidos',
      'chat +18 com consentimento',
      'chat com estranhos por mapa',
      'grupos regionais',
      'comunidade local com posts',
      'stories privados entre contatos',
      'zonas temporárias',
      'conversas em tempo real',
      'marcar eventos no mapa com passe premium',
      'foto do evento no mapa atualizada a cada hora',
      'grupo de chat para encontrar pessoas em eventos grandes',
      'chat aleatório instantâneo',
      'presentes virtuais com moedas',
      'impulsionar perfil em destaque',
      'perfil verificado',
      'alerta de área no mapa',
    ],
  }

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  }

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
    </>
  )
}

function SplineHeroScene() {
  const loadSpline = useDeferredSpline(450)

  return (
    <div className="landing-visual" aria-hidden="true">
      <motion.div
        className="landing-spline-frame"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.75, ease: 'easeOut' }}
      >
        {loadSpline && (
          <iframe
            title="ZoneChat follow mask animation"
            src={SPLINE_HERO_URL}
            loading="lazy"
            referrerPolicy="no-referrer"
            allowTransparency="true"
            allow="autoplay; fullscreen; xr-spatial-tracking"
          />
        )}
      </motion.div>
    </div>
  )
}

function RadarFeatureScene() {
  const loadSpline = useDeferredSpline(900)

  return (
    <motion.div
      className="landing-feature-radar"
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: 0.7, ease: 'easeOut' }}
      aria-hidden="true"
    >
      {loadSpline && (
        <iframe
          title="ZoneChat radar animation"
          src={SPLINE_RADAR_URL}
          loading="lazy"
          referrerPolicy="no-referrer"
          allowTransparency="true"
          allow="autoplay; fullscreen; xr-spatial-tracking"
        />
      )}
    </motion.div>
  )
}

function FireSplineScene() {
  const loadSpline = useDeferredSpline(1000)

  if (!loadSpline) return null

  return (
    <iframe
      title="ZoneChat fire animation"
      src={SPLINE_FIRE_URL}
      loading="lazy"
      referrerPolicy="no-referrer"
      allowTransparency="true"
      allow="autoplay; fullscreen; xr-spatial-tracking"
    />
  )
}

function UseCaseBubble({ me, text }) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: me ? 'flex-end' : 'flex-start',
        marginBottom: 6,
      }}
    >
      <span
        style={{
          background: me ? 'var(--zone-accent, #6c63ff)' : 'rgba(255,255,255,0.08)',
          color: '#e8e8f0',
          fontSize: 11,
          lineHeight: 1.45,
          padding: '5px 10px',
          borderRadius: me ? '12px 12px 2px 12px' : '12px 12px 12px 2px',
          maxWidth: '85%',
          fontFamily: 'DM Sans, sans-serif',
        }}
      >
        {text}
      </span>
    </div>
  )
}

function UseCaseCard({ Icon, tag, title, desc, messages, index }) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 28 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, delay: index * 0.1, ease: 'easeOut' }}
      style={{
        background: 'rgba(255,255,255,0.03)',
        border: '1px solid rgba(108,99,255,0.18)',
        borderRadius: 18,
        padding: '22px 20px 18px',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 }}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: 'rgba(108,99,255,0.15)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <Icon size={18} color="#6c63ff" />
        </div>
        <span
          style={{
            fontSize: 10,
            fontFamily: 'DM Mono, monospace',
            color: '#00d4aa',
            background: 'rgba(0,212,170,0.1)',
            padding: '3px 9px',
            borderRadius: 99,
            whiteSpace: 'nowrap',
            marginTop: 2,
          }}
        >
          {tag}
        </span>
      </div>

      <div>
        <h3
          style={{
            fontSize: 15,
            fontFamily: 'Syne, sans-serif',
            fontWeight: 700,
            color: '#e8e8f0',
            margin: '0 0 6px',
          }}
        >
          {title}
        </h3>
        <p
          style={{
            fontSize: 13,
            fontFamily: 'DM Sans, sans-serif',
            color: 'rgba(232,232,240,0.55)',
            lineHeight: 1.55,
            margin: 0,
          }}
        >
          {desc}
        </p>
      </div>

      <div
        style={{
          background: 'rgba(0,0,0,0.25)',
          borderRadius: 12,
          padding: '12px 10px 8px',
          marginTop: 'auto',
        }}
      >
        {messages.map((message, messageIndex) => (
          <UseCaseBubble key={messageIndex} me={message.me} text={message.text} />
        ))}
      </div>
    </motion.article>
  )
}

const EXTRA_PERKS = [
  [Rocket, 'Impulsionar perfil', 'Fique em destaque na lista da sua área por 30 minutos.'],
  [BadgeCheck, 'Perfil verificado', 'Selo de verificado pra dar mais confiança em quem você conversa.'],
  [BellRing, 'Alerta de área', 'Seja avisado quando alguém entrar na zona que você salvou.'],
  [Search, 'Busca por local', 'Digite o nome do bairro ou cidade e vá direto pra zona.'],
]

function ExtrasStrip() {
  return (
    <section className="landing-section" style={{ paddingTop: 0, paddingBottom: 'clamp(30px, 5vw, 56px)', borderTop: 'none' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: 12,
        }}
      >
        {EXTRA_PERKS.map(([Icon, title, text]) => (
          <div
            key={title}
            style={{
              display: 'flex', alignItems: 'flex-start', gap: 10,
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.07)',
              borderRadius: 14,
              padding: '13px 14px',
            }}
          >
            <div style={{
              width: 30, height: 30, borderRadius: 9, flexShrink: 0,
              background: 'rgba(108,99,255,0.14)',
              display: 'grid', placeItems: 'center',
            }}>
              <Icon size={15} color="#9f99ff" />
            </div>
            <div>
              <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 12.5, fontWeight: 700, color: '#e8e8f0' }}>{title}</p>
              <p style={{ margin: '2px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 11.5, color: '#8a8aa5', lineHeight: 1.45 }}>{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

const EVENT_TYPES = [
  { emoji: '📍', label: 'Geral', active: true },
  { emoji: '🏃', label: 'Treino' },
  { emoji: '🍻', label: 'Happy hour' },
  { emoji: '🍔', label: 'Comida' },
  { emoji: '🎬', label: 'Cinema' },
  { emoji: '🎵', label: 'Festa' },
]

function EventMockupCard() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      style={{
        position: 'relative',
        background: '#12121a',
        border: '1px solid rgba(108,99,255,0.25)',
        borderRadius: 20,
        padding: '22px 22px 24px',
        boxShadow: '0 32px 90px rgba(0,0,0,0.5)',
        maxWidth: 380,
        width: '100%',
        margin: '0 auto',
      }}
    >
      <div style={{
        position: 'absolute', top: -60, left: -40,
        width: 180, height: 180, borderRadius: '50%',
        background: 'rgba(108,99,255,0.16)', filter: 'blur(60px)',
        pointerEvents: 'none',
      }} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, position: 'relative', zIndex: 1 }}>
        <div style={{
          width: 34, height: 34, borderRadius: 10,
          background: 'rgba(0,212,170,0.15)', border: '1px solid rgba(0,212,170,0.35)',
          display: 'grid', placeItems: 'center', flexShrink: 0,
        }}>
          <Camera size={16} color="#00d4aa" />
        </div>
        <div>
          <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, color: '#f4f4fb' }}>
            Marcar evento no mapa
          </p>
          <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: '#7a7a9a' }}>
            Aparece pra quem tá perto, com pin temporário
          </p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, marginBottom: 16, position: 'relative', zIndex: 1 }}>
        {EVENT_TYPES.map(({ emoji, label, active }) => (
          <div key={label} style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5,
            padding: '9px 4px',
            borderRadius: 10,
            background: active ? 'rgba(108,99,255,0.18)' : 'rgba(255,255,255,0.04)',
            border: active ? '1px solid rgba(108,99,255,0.5)' : '1px solid rgba(255,255,255,0.06)',
          }}>
            <span style={{ fontSize: 15 }}>{emoji}</span>
            <span style={{ fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 600, color: active ? '#a89dff' : '#9a9ab5' }}>{label}</span>
          </div>
        ))}
      </div>

      <div style={{
        borderRadius: 12, overflow: 'hidden', marginBottom: 16, position: 'relative', zIndex: 1,
        border: '1px solid rgba(255,255,255,0.08)', aspectRatio: '16 / 10',
        background: 'linear-gradient(135deg, rgba(255,107,107,0.18), rgba(108,99,255,0.18))',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
      }}>
        <div style={{ textAlign: 'center' }}>
          <PartyPopper size={24} color="#ff9b9b" style={{ marginBottom: 6 }} />
          <p style={{ margin: 0, fontFamily: 'Syne, sans-serif', fontWeight: 800, fontSize: 13, color: '#fff' }}>
            foto do evento
          </p>
          <p style={{ margin: '2px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 10, color: 'rgba(255,255,255,0.75)' }}>
            atualiza a cada 1h
          </p>
        </div>
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        borderRadius: 12, padding: '10px 12px', marginBottom: 14,
        background: 'rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.06)',
        position: 'relative', zIndex: 1,
      }}>
        <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: '#9a9ab5' }}>Duração</span>
        <div style={{ display: 'flex', gap: 6 }}>
          {['1h', '2h', '4h'].map((d, i) => (
            <span key={d} style={{
              fontFamily: 'DM Mono, monospace', fontSize: 10, fontWeight: 700,
              padding: '4px 9px', borderRadius: 99,
              color: i === 0 ? '#00d4aa' : '#7a7a9a',
              background: i === 0 ? 'rgba(0,212,170,0.14)' : 'transparent',
              border: i === 0 ? '1px solid rgba(0,212,170,0.4)' : '1px solid rgba(255,255,255,0.08)',
            }}>{d}</span>
          ))}
        </div>
      </div>

      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
        height: 42, borderRadius: 11,
        background: 'linear-gradient(135deg, #6c63ff, #4a3fd9)',
        fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 800, color: '#fff',
        position: 'relative', zIndex: 1,
      }}>
        <Crown size={14} /> Marcar no mapa
      </div>
    </motion.div>
  )
}

function EventsFeatureSection({ onStart }) {
  return (
    <section className="landing-section landing-section--premium">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(320px, 0.85fr)',
          gap: 'clamp(24px, 4vw, 56px)',
          alignItems: 'center',
        }}
      >
        <div>
          <div className="landing-section__head" style={{ marginBottom: 20 }}>
            <p style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Crown size={13} /> Passe premium · Novo
            </p>
            <h2>Marque seu evento no mapa e traga todo mundo pra zona</h2>
          </div>

          <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.65, color: '#b8b8d0', maxWidth: 560, margin: '0 0 14px' }}>
            Com o passe premium, dá pra marcar um evento no mapa — festa, happy hour, treino, cinema, o que for — e colocar uma <strong style={{ color: '#e8e8f0' }}>foto do evento</strong> no próprio pin, trocada a cada hora. Fica bem visível pra todo mundo que tá perto ver onde vai rolar.
          </p>
          <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.65, color: '#b8b8d0', maxWidth: 560, margin: '0 0 28px' }}>
            E o ZoneChat não serve só pra puxar papo: em eventos grandes — show, festival, formatura — dá pra abrir uma conversa em grupo ligada ao evento e as pessoas se encontram por lá antes mesmo de se cruzar pessoalmente.
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 14,
              marginBottom: 28,
            }}
          >
            {[
              [Calendar, 'Marque o evento', 'Escolha o tipo, o que vai rolar e por quanto tempo o pin fica ativo no mapa.'],
              [Camera, 'Foto que atualiza', 'Coloque uma foto de divulgação no pin — pode trocar a cada hora pra manter o evento em destaque.'],
              [Users, 'Grupo do evento', 'Quem chega perto encontra a conversa do evento e já entra no papo com quem também vai estar lá.'],
              [Crown, 'Exclusivo do premium', 'Recurso liberado pra quem tem o passe premium, com mais visibilidade no mapa.'],
            ].map(([Icon, title, text]) => (
              <article key={title} className="landing-feature">
                <Icon size={20} />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>

          <button onClick={onStart} className="landing-primary">
            Ver passe premium <ArrowRight size={17} />
          </button>
        </div>

        <EventMockupCard />
      </div>
    </section>
  )
}

const SPONSOR_PITCH_TIERS = [
  { label: '3 dias', price: 'R$ 500' },
  { label: '5 dias', price: 'R$ 700' },
  { label: '1 semana', price: 'R$ 900' },
  { label: '1 mês', price: 'R$ 2.500' },
]

function SponsorPitchSection({ onStart, onlineNow }) {
  const newThisWeek = useNewProfilesCount(7)

  return (
    <section id="anunciar" className="landing-section" style={{ borderTop: '1px solid rgba(255,209,102,0.15)' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(260px, 0.75fr)',
          gap: 'clamp(24px, 4vw, 56px)',
          alignItems: 'center',
        }}
      >
        <div>
          <div className="landing-section__head" style={{ marginBottom: 18 }}>
            <p style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#ffd166' }}>
              <Star size={13} /> Pra comércios e eventos
            </p>
            <h2>Coloque seu bar, evento ou negócio em destaque no mapa</h2>
          </div>

          <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.65, color: '#b8b8d0', maxWidth: 540, margin: '0 0 22px' }}>
            Um pin dourado, com foto e nome do seu negócio, aparecendo primeiro pra quem tá navegando na região — sem precisar ser desenvolvedor nem configurar nada. Só escolher o ponto no mapa e pagar.
          </p>

          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 24 }}>
            <div>
              <p style={{ margin: 0, fontFamily: 'DM Mono, monospace', fontSize: 26, fontWeight: 700, color: '#00d4aa' }}>
                {onlineNow === null ? '—' : onlineNow}
              </p>
              <p style={{ margin: '2px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: '#8a8aa5' }}>
                online agora
              </p>
            </div>
            <div>
              <p style={{ margin: 0, fontFamily: 'DM Mono, monospace', fontSize: 26, fontWeight: 700, color: '#9f99ff' }}>
                {newThisWeek === null ? '—' : `+${newThisWeek}`}
              </p>
              <p style={{ margin: '2px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: '#8a8aa5' }}>
                pessoas novas essa semana
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 10, marginBottom: 26 }}>
            {SPONSOR_PITCH_TIERS.map((tier) => (
              <div
                key={tier.label}
                style={{
                  padding: '11px 12px', borderRadius: 12,
                  border: '1px solid rgba(255,209,102,0.25)',
                  background: 'rgba(255,209,102,0.05)',
                }}
              >
                <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700, color: '#e8e8f0' }}>{tier.label}</p>
                <p style={{ margin: '2px 0 0', fontFamily: 'DM Mono, monospace', fontSize: 13, fontWeight: 700, color: '#ffd166' }}>{tier.price}</p>
              </div>
            ))}
          </div>

          <button onClick={onStart} className="landing-primary">
            Anunciar meu negócio <ArrowRight size={17} />
          </button>
        </div>

        <div
          style={{
            background: '#12121a',
            border: '1px solid rgba(255,209,102,0.25)',
            borderRadius: 20,
            padding: 22,
            boxShadow: '0 24px 70px rgba(0,0,0,0.45)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <TrendingUp size={16} color="#ffd166" />
            <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 12.5, fontWeight: 700, color: '#e8e8f0' }}>
              Por que anunciar no mapa
            </p>
          </div>
          {[
            'Pin dourado com foto, aparece primeiro entre os eventos da região',
            'Alcança quem já tá navegando ali perto, no momento certo',
            'Sem contrato — escolhe os dias e paga só por isso',
            'Configura sozinho, direto pelo app, em poucos minutos',
          ].map((item) => (
            <div key={item} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginTop: 12 }}>
              <span style={{ width: 6, height: 6, borderRadius: 99, background: '#ffd166', flexShrink: 0, marginTop: 6 }} />
              <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: '#c8c8dc', lineHeight: 1.5 }}>{item}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function UseCasesSection() {
  return (
    <section className="landing-section landing-section--usecases">
      <div className="landing-section__head">
        <p>Onde as pessoas usam</p>
        <h2>De festas a faculdades, a zona é onde você está</h2>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: 16,
          marginTop: 32,
        }}
      >
        {USE_CASES.map((useCase, index) => (
          <UseCaseCard key={useCase.title} {...useCase} index={index} />
        ))}
      </div>
    </section>
  )
}

export default function SeoLandingPage({ page, onStart }) {
  useEffect(() => {
    applySeo(page)
  }, [page])

  const onlineNow = useOnlineCount()
  const aboutSection = ABOUT_SECTIONS[page.canonical] || ABOUT_SECTIONS['/']

  return (
    <div className="landing-page">
      <SeoJsonLd page={page} />

      <header className="landing-nav">
        <a href="/" className="landing-brand" aria-label="ZoneChat início">
          <span className="landing-brand__mark"><MapPin size={17} /></span>
          <span>ZoneChat</span>
        </a>
        <nav className="landing-nav__links" aria-label="Páginas de chat">
          <a href="/chat-anonimo">Chat anônimo</a>
          <a href="/chat-com-desconhecidos">Desconhecidos</a>
          <a href="/chat-18">Chat +18</a>
          <a href="#anunciar" style={{ color: '#ffd166' }}>Anunciar</a>
          <a href="https://discord.gg/RzjSqSqjxJ" target="_blank" rel="noopener noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" style={{ opacity: 0.8 }}><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.03.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 13.995 13.995 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>
            Discord
          </a>
          <a href="/termos-de-uso">Termos</a>
        </nav>
        <button onClick={onStart} className="landing-nav__button">Entrar</button>
      </header>

      <main>
        <section className="landing-hero">
          <SplineHeroScene />
          <div className="landing-map" aria-hidden="true">
            <div className="landing-map__grid" />
            <motion.div
              className="landing-map__zone landing-map__zone--one"
              animate={{ x: [0, 10, 0], y: [0, -8, 0] }}
              transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              className="landing-map__zone landing-map__zone--two"
              animate={{ x: [0, -12, 0], y: [0, 10, 0], scale: [1, 1.04, 1] }}
              transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
            />
            <motion.div
              className="landing-map__chat landing-map__chat--one"
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
            >
              chat online
            </motion.div>
          </div>
          <div className="landing-hero__content">
            <motion.p
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="landing-eyebrow"
            >
              {page.eyebrow}
            </motion.p>
            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.08 }}
            >
              {page.h1}
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.16 }}
              className="landing-lead"
            >
              {page.intro}
            </motion.p>
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.24 }}
              className="landing-hero__actions"
            >
              <button onClick={onStart} className="landing-primary">
                Começar agora <ArrowRight size={17} />
              </button>
              <a href="/chat-online" className="landing-secondary">Ver como funciona</a>
            </motion.div>
            <OnlineCounter count={onlineNow} />
            <div className="landing-keywords" aria-label="Tópicos">
              {['chat anônimo', 'chat aleatório', 'chat com desconhecidos', 'chat +18 consentido', 'comunidade local', 'stories privados', 'alternativa ao Omegle'].map((item) => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
        </section>

        <section className="landing-section landing-section--about">
          <motion.div
            className="landing-about"
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-80px' }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
          >
            <div className="landing-section__head">
              <p>{aboutSection.eyebrow}</p>
              <h2>{aboutSection.title}</h2>
            </div>
            <div className="landing-about__cards">
              <article className="landing-about__card">
                <p>{aboutSection.body}</p>
                <p>Além do chat por mapa, o ZoneChat também tem comunidade para posts locais e stories privados, visíveis para quem já trocou mensagem com você.</p>
              </article>
              {aboutSection.notice ? (
                <article className="landing-about__card landing-about__card--notice">
                  <span className="landing-about__dot" aria-hidden="true" />
                  <p>{aboutSection.notice}</p>
                </article>
              ) : null}
            </div>
          </motion.div>
        </section>

        <section className="landing-section landing-section--features">
          <div className="landing-feature-layout">
            <div>
              <div className="landing-section__head">
                <p>Por que usar</p>
                <h2>Chat com anônimos e desconhecidos, mas com contexto</h2>
              </div>
              <div className="landing-feature-grid">
                {[
                  [MapPin, 'Escolha uma área', 'Selecione uma zona no mapa e encontre pessoas com áreas sobrepostas.'],
                  [Shuffle, 'Chat aleatório na hora', 'Sem paciência pra escolher zona? Caia direto numa conversa com quem também tá disponível agora, em qualquer lugar.'],
                  [Shield, 'Mais privacidade', 'A conversa parte de uma região, não de um ponto exato da sua localização.'],
                  [Users, 'Grupos regionais', 'Crie grupos por bairro, cidade, evento ou qualquer área que faça sentido.'],
                  [Zap, 'Sem match demorado', 'Entre, selecione uma zona e veja quem está disponível para conversar.'],
                  [BookOpen, 'Comunidade local', 'Publique no mural da comunidade para movimentar sua região e aparecer para mais gente no app.'],
                  [BadgeCheck, 'Stories privados', 'Compartilhe stories de 24h visíveis só para quem já trocou mensagem com você.'],
                  [Gift, 'Presentes e moedas', 'Mande presentes virtuais no chat com moedas — um jeito leve de puxar assunto ou agradecer.'],
                ].map(([Icon, title, text]) => (
                  <article key={title} className="landing-feature">
                    <Icon size={20} />
                    <h3>{title}</h3>
                    <p>{text}</p>
                  </article>
                ))}
              </div>
            </div>
            <RadarFeatureScene />
          </div>
        </section>

        <ExtrasStrip />

        <EventsFeatureSection onStart={onStart} />

        <SponsorPitchSection onStart={onStart} onlineNow={onlineNow} />

        <UseCasesSection />

        <section className="landing-section landing-section--adult">
          <div className="landing-adult-grid">
            <div className="landing-adult-note">
            <BadgeCheck size={19} />
            <div>
              <p>Chat +18 com consentimento</p>
              <h2>Conversas adultas só mudam para +18 quando as duas pessoas aceitam.</h2>
              <span>
                O ZoneChat permite solicitar chat +18 dentro da conversa. Se a outra pessoa recusar, conteúdo adulto fora desse modo pode ser denunciado e gerar cooldown ou banimento.
              </span>
            </div>
            <div className="landing-adult-fire" aria-hidden="true">
              <FireSplineScene />
            </div>
            </div>
            <div className="landing-support-note">
              <Shield size={19} />
              <div>
                <p>Suporte ativo e denúncias</p>
                <h2>Mensagens individuais podem ser denunciadas e analisadas com rapidez.</h2>
                <span>
                  O ZoneChat tem moderação ativa, denúncia por mensagem e controles para reduzir abuso, spam e conteúdo fora das regras sem travar o resto da conversa.
                </span>
              </div>
              <div className="landing-support-points">
                <span>Denúncia por mensagem</span>
                <span>Bloqueio e silêncio</span>
                <span>Suporte ativo</span>
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section landing-section--compare">
          <div className="landing-section__head">
            <p>Alternativas pesquisadas</p>
            <h2>Para quem procura Omegle, Buzzr ou chat anônimo online</h2>
          </div>
          <div className="landing-compare">
            {comparisons.map(([name, oldWay, zoneWay]) => (
              <article key={name}>
                <Search size={18} />
                <h3>{name}</h3>
                <p><strong>Busca comum:</strong> {oldWay}</p>
                <p><strong>No ZoneChat:</strong> {zoneWay}</p>
              </article>
            ))}
          </div>
          <p className="landing-disclaimer">
            ZoneChat não é afiliado a Omegle, Buzzr ou outras marcas citadas. As comparações servem para explicar a categoria de chat online com desconhecidos.
          </p>
        </section>

        {/* ── Discord Community Section ── */}
        <section className="landing-section landing-section--discord">
          <motion.div
            className="landing-discord-card"
            initial={{ opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-60px' }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
            style={{
              background: 'linear-gradient(135deg, rgba(88,101,242,0.12), rgba(0,212,170,0.06))',
              border: '1px solid rgba(88,101,242,0.28)',
              borderRadius: 24,
              padding: '40px 36px',
              display: 'flex',
              alignItems: 'center',
              gap: 40,
              flexWrap: 'wrap',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            {/* decorative glow */}
            <div style={{
              position: 'absolute', top: -60, right: -60,
              width: 220, height: 220, borderRadius: '50%',
              background: 'rgba(88,101,242,0.12)',
              filter: 'blur(60px)',
              pointerEvents: 'none',
            }} />

            <div style={{ flex: '1 1 280px', position: 'relative', zIndex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
                <div style={{
                  width: 48, height: 48, borderRadius: 14,
                  background: 'rgba(88,101,242,0.2)',
                  border: '1px solid rgba(88,101,242,0.4)',
                  display: 'grid', placeItems: 'center', flexShrink: 0,
                }}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none">
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.03.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 13.995 13.995 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" fill="#7289DA"/>
                  </svg>
                </div>
                <div>
                  <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700, color: '#7289DA', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                    Servidor oficial
                  </p>
                  <h2 style={{ margin: '2px 0 0', fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 22, color: '#f4f4fb', lineHeight: 1.2 }}>
                    Comunidade ZoneChat no Discord
                  </h2>
                </div>
              </div>

              <p style={{ margin: '0 0 20px', fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.6, color: '#b8b8d0', maxWidth: 480 }}>
                O ZoneChat ainda tá crescendo — e o Discord é onde a comunidade se reúne, tira dúvidas, dá sugestões e se conhece fora do mapa. Toda hora tem gente nova chegando.
              </p>

              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 24 }}>
                {[
                  { icon: '💬', label: 'Bate-papo geral' },
                  { icon: '🛠️', label: 'Suporte e feedback' },
                  { icon: '🚀', label: 'Novidades em primeira mão' },
                ].map(({ icon, label }) => (
                  <div key={label} style={{
                    display: 'flex', alignItems: 'center', gap: 7,
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.09)',
                    borderRadius: 99,
                    padding: '6px 12px',
                    fontFamily: 'DM Sans, sans-serif',
                    fontSize: 12,
                    color: '#c8c8e0',
                    fontWeight: 500,
                  }}>
                    <span>{icon}</span>
                    <span>{label}</span>
                  </div>
                ))}
              </div>

              <a
                href="https://discord.gg/RzjSqSqjxJ"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  height: 50,
                  padding: '0 24px',
                  borderRadius: 14,
                  background: 'linear-gradient(135deg, #5865F2, #4752C4)',
                  border: '1px solid rgba(88,101,242,0.5)',
                  color: '#fff',
                  fontFamily: 'DM Sans, sans-serif',
                  fontSize: 15,
                  fontWeight: 800,
                  textDecoration: 'none',
                  boxShadow: '0 12px 32px rgba(88,101,242,0.3)',
                  transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                }}
                onMouseEnter={e => { e.currentTarget.style.transform = 'translateY(-2px)'; e.currentTarget.style.boxShadow = '0 18px 40px rgba(88,101,242,0.4)' }}
                onMouseLeave={e => { e.currentTarget.style.transform = ''; e.currentTarget.style.boxShadow = '0 12px 32px rgba(88,101,242,0.3)' }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                  <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.03.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 13.995 13.995 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" fill="white"/>
                </svg>
                Entrar no servidor
              </a>
            </div>

            {/* Right side decorative chat mockup */}
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.7, delay: 0.2, ease: 'easeOut' }}
              style={{
                flex: '0 0 auto',
                width: 240,
                background: 'rgba(10,10,20,0.7)',
                border: '1px solid rgba(255,255,255,0.08)',
                borderRadius: 18,
                overflow: 'hidden',
                position: 'relative', zIndex: 1,
              }}
            >
              {/* discord header mock */}
              <div style={{ background: 'rgba(32,34,37,0.95)', padding: '10px 14px', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 7 }}>
                <span style={{ color: '#72767d', fontSize: 14, fontWeight: 700 }}>#</span>
                <span style={{ color: '#dcddde', fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 600 }}>geral</span>
              </div>
              <div style={{ padding: '12px 12px 14px', display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[
                  { user: 'ZoneBot', color: '#5865F2', msg: '👋 Bem-vindo ao ZoneChat!' },
                  { user: 'Usuário42', color: '#00d4aa', msg: 'alguém de SP aqui?' },
                  { user: 'Kira_', color: '#ffa94d', msg: 'sim! zona sul 🗺️' },
                  { user: 'dev_zone', color: '#f06595', msg: 'nova feature chegando essa semana 🔥' },
                ].map(({ user, color, msg }) => (
                  <div key={user} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <div style={{ width: 28, height: 28, borderRadius: '50%', background: color + '33', border: `1px solid ${color}66`, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 10, fontFamily: 'DM Mono, monospace', fontWeight: 700, color }}>{user[0]}</span>
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, color }}>{user}</p>
                      <p style={{ margin: '2px 0 0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', color: '#dcddde', lineHeight: 1.4 }}>{msg}</p>
                    </div>
                  </div>
                ))}
                <div style={{ marginTop: 4, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)', borderRadius: 10, padding: '7px 10px', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontSize: 11, color: '#72767d', fontFamily: 'DM Sans, sans-serif' }}>Escrever mensagem…</span>
                </div>
              </div>
            </motion.div>
          </motion.div>
        </section>

        <section className="landing-section landing-section--faq">
          <div className="landing-section__head">
            <p>Perguntas frequentes</p>
            <h2>Antes de entrar no chat</h2>
          </div>
          <div className="landing-faq">
            {faqs.map(([question, answer]) => (
              <details key={question}>
                <summary>{question}</summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <span>ZoneChat</span>
        <a href="/chat-anonimo">chat anônimo</a>
        <a href="/chat-online">chat online</a>
        <a href="/chat-18">chat +18</a>
        <a href="/chat-com-desconhecidos">chat com desconhecidos</a>
        <a href="/chat-com-estranhos">chat com estranhos</a>
        <a href="/politica-de-privacidade">privacidade</a>
        <a href="/termos-de-uso">termos</a>
        <a href="https://discord.gg/RzjSqSqjxJ" target="_blank" rel="noopener noreferrer">discord</a>
      </footer>
    </div>
  )
}
