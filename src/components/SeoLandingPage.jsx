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
  Plane,
  EyeOff,
  Globe,
  Flame,
  Heart,
  MessageCircle,
  Lock,
  Image as ImageIcon,
} from 'lucide-react'
import { applySeo, absoluteUrl } from '../lib/seo'
import { PASS_PRODUCTS, POST_PRODUCTS, PREMIUM_BENEFITS, formatBRL } from '../lib/products'
import { supabase } from '../lib/supabaseClient'

const SPLINE_HERO_URL = 'https://my.spline.design/followmaskcopycopy-I4rJ9ttBQrmI9DpJ2CedMBEP-kEf/'
const SPLINE_RADAR_URL = 'https://my.spline.design/radarmaskcopycopy-TodiaU5K5D0ihtoyfsyQjX4S-jzu/'
const SPLINE_FIRE_URL = 'https://my.spline.design/firecharactercopycopy-j9q9oROtWvfJ2KI6dgvMK3xD-mCP/'

const comparisons = [
  ['Omegle', 'Conversa aleatória pura', 'No ZoneChat você vê primeiro o que as pessoas da sua cidade estão postando e chama no privado quem fez sentido pra você.'],
  ['Buzzr', 'Chat rápido com desconhecidos', 'ZoneChat organiza o papo por cidade, estado e Brasil, num mural que fica movimentado o dia todo.'],
  ['Chat online comum', 'Salas amplas e sem contexto', 'ZoneChat aproxima pessoas da mesma cidade, sem precisar estarem online na mesma hora.'],
]

const faqs = [
  ['O ZoneChat é um chat anônimo?', 'Sim. Você pode entrar como convidado, escolher sua cidade e conversar só com apelido. Sua localização exata nunca é usada, só a cidade que você escolhe.'],
  ['Como funciona o mural da cidade?', 'Você posta algo curto (pergunta, rolê, desabafo, compra e venda) e quem é da sua cidade vê, responde e pode te chamar no privado. Os posts somem em 24h.'],
  ['Dá pra falar com gente de outras cidades?', 'Sim. Você alterna entre os murais da Cidade, do Estado e do Brasil, e pode chamar qualquer pessoa no privado. No modo turista você também vê o mural de qualquer outra cidade.'],
  ['Minha cidade aparece nos posts?', 'Só se você quiser. No perfil dá pra esconder sua cidade e mostrar apenas o estado. No mural do Brasil a cidade de ninguém aparece.'],
  ['Postar é grátis?', 'Sim. Postar e conversar no mural da sua cidade, do seu estado e do Brasil é sempre grátis.'],
  ['O que o Premium libera?', 'Postar no mural de qualquer cidade (modo turista), posts que duram 72h em vez de 24h, selo premium e trocar de cidade quando quiser. Passes a partir de R$ 4,90, sem assinatura.'],
  ['É parecido com Omegle?', 'A ideia de conversar com desconhecidos existe, mas no ZoneChat o papo começa num mural da sua cidade, não por sorte. Não temos afiliação com Omegle.'],
  ['Tem chat +18?', 'Sim, com consentimento: a conversa só muda para +18 quando as duas pessoas aceitam no próprio chat. Posts +18 no mural ficam separados e borrados.'],
  ['Dá para usar no celular?', 'Sim. A interface é mobile-first e pode ser instalada como app (PWA), com notificação de mensagens e respostas.'],
]

const USE_CASES = [
  {
    Icon: Flame,
    tag: 'Hoje, 19h · Rolê',
    title: 'Achar um rolê',
    desc: 'Você posta "alguém pra um chopp no centro hoje?" no mural da sua cidade. Em meia hora já tem gente respondendo.',
    messages: [
      { me: false, text: 'eu topo! que horas?' },
      { me: true, text: 'umas 20h, no bar da praça' },
      { me: false, text: 'fechou, vou chamar mais 2 amigos 🍻' },
    ],
  },
  {
    Icon: MessageCircle,
    tag: 'Pergunta · Cidade',
    title: 'Tirar uma dúvida local',
    desc: 'Mudou de cidade e não sabe onde comer, onde treinar ou qual bairro é tranquilo? Pergunta pra quem mora aí.',
    messages: [
      { me: true, text: 'qual o melhor açaí perto da faculdade?' },
      { me: false, text: 'o da esquina da biblioteca, sem dúvida' },
      { me: false, text: 'e é o mais barato também haha' },
    ],
  },
  {
    Icon: Plane,
    tag: 'Modo turista',
    title: 'Antes de viajar',
    desc: 'Vai pra outra cidade no fim de semana? Abra o mural de lá e veja o que está rolando antes de chegar.',
    messages: [
      { me: true, text: 'chego sábado em Floripa, alguma dica?' },
      { me: false, text: 'vai na Lagoa no fim da tarde!' },
      { me: false, text: 'se quiser companhia pra trilha me chama' },
    ],
  },
  {
    Icon: Globe,
    tag: 'Brasil · Agora',
    title: 'Papo com o Brasil todo',
    desc: 'Sua cidade tá quieta? Abra o mural do Brasil e converse com gente do país inteiro, sem mostrar sua cidade.',
    messages: [
      { me: false, text: 'alguém acordado ainda? 😅' },
      { me: true, text: 'eu! aqui do RS, e você?' },
      { me: false, text: 'BA! bora conversar no privado' },
    ],
  },
]

const ABOUT_SECTIONS = {
  '/': {
    eyebrow: 'Sobre o ZoneChat',
    title: 'O mural da sua cidade, com chat no privado',
    body: 'Em chat aleatório você só fala com quem está online na mesma hora. No ZoneChat, o que as pessoas da sua cidade postam fica no mural o dia todo: você lê, responde e chama no privado quem quiser.',
    notice: 'O ZoneChat ainda está começando. Se sua cidade estiver quieta, abra o mural do Estado ou do Brasil. Lá sempre tem gente.',
  },
  '/chat-anonimo': {
    eyebrow: 'Sobre este chat',
    title: 'Anonimato com contexto local',
    body: 'O ZoneChat mantém a proposta de chat anônimo: você entra só com apelido, posta no mural da sua cidade e conversa no privado. Se preferir, esconde até o nome da cidade e mostra só o estado.',
  },
  '/chat-com-estranhos': {
    eyebrow: 'Sobre este chat',
    title: 'Estranhos, mas da sua cidade',
    body: 'Em vez de cair em qualquer sala aleatória, você vê o que pessoas da sua cidade estão postando e decide com quem quer falar. O papo com estranhos começa com um assunto em comum.',
  },
  '/chat-com-desconhecidos': {
    eyebrow: 'Sobre este chat',
    title: 'Desconhecidos com um ponto em comum',
    body: 'O diferencial do ZoneChat é simples: você conversa com desconhecidos a partir de um post no mural da cidade, do estado ou do Brasil. Isso deixa a conversa menos solta e mais natural.',
  },
  '/chat-18': {
    eyebrow: 'Sobre este chat',
    title: 'Consentimento no próprio chat',
    body: 'No ZoneChat, a conversa adulta não fica liberada por padrão. Posts +18 no mural ficam separados e borrados, e no privado o conteúdo +18 só acontece quando os dois aceitam explicitamente dentro da conversa.',
  },
  '/chat-online': {
    eyebrow: 'Sobre este chat',
    title: 'Chat online organizado por cidade',
    body: 'O ZoneChat funciona como um chat online mais direcionado: um mural por cidade, estado e Brasil, com respostas e chat privado. Sem depender de feed infinito, algoritmo ou match demorado.',
  },
  '/omegle': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Menos aleatório do que um chat tipo Omegle',
    body: 'Se a ideia é encontrar uma alternativa ao Omegle, aqui a diferença está no contexto. O ZoneChat continua anônimo e rápido, mas a conversa começa no mural da sua cidade, não por sorte pura.',
  },
  '/alternativa-omegle': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Uma alternativa ao Omegle com foco na sua cidade',
    body: 'Para quem quer algo no espírito do Omegle, mas com mais contexto, o ZoneChat junta um mural por cidade com chat privado. Você vê quem está por perto e chama quem fizer sentido.',
  },
  '/buzzr': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Uma alternativa ao Buzzr com mural local',
    body: 'O ZoneChat segue a ideia de conversar com desconhecidos online, mas adiciona um recorte regional. Em vez de trocar de conversa até achar algo interessante, você escolhe pelo que a pessoa postou.',
  },
  '/alternativa-buzzr': {
    eyebrow: 'Sobre esta alternativa',
    title: 'Chat anônimo com mais direção do que o Buzzr',
    body: 'Quem procura uma alternativa ao Buzzr encontra aqui uma proposta mais contextual: murais por cidade, estado e Brasil, respostas e chat privado, mantendo o formato leve e anônimo.',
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
      'mural por cidade',
      'mural do estado e do Brasil',
      'conversar com desconhecidos da sua cidade',
      'respostas nos posts',
      'chat privado com texto, foto, vídeo e áudio',
      'chat +18 com consentimento',
      'modo turista para ver o mural de outras cidades',
      'opção de esconder a cidade nos posts',
      'stories privados entre contatos',
      'presentes virtuais com moedas',
      'impulsionar posts em destaque',
      'perfil verificado',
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
  [Plane, 'Modo turista', 'Veja o mural de qualquer cidade antes de viajar ou se mudar.'],
  [EyeOff, 'Esconder sua cidade', 'Mostre só o estado nos seus posts. No mural do Brasil, a cidade de ninguém aparece.'],
  [MessageCircle, 'Respostas nos posts', 'Responda no próprio post ou chame a pessoa no privado.'],
  [BadgeCheck, 'Perfil verificado', 'Selo de verificado pra dar mais confiança em quem você conversa.'],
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

const MOCK_POSTS = [
  { user: 'luana_m', color: '#f06595', place: 'Campinas - SP', time: 'há 12 min', tag: 'Rolê', text: 'alguém pra um chopp hoje no Cambuí? 🍻', likes: 8, replies: 5, boosted: true },
  { user: 'rafa.dev', color: '#00d4aa', place: 'Campinas - SP', time: 'há 40 min', tag: 'Pergunta', text: 'onde tem academia 24h perto da Unicamp?', likes: 3, replies: 7 },
  { user: 'bia', color: '#ffa94d', place: 'SP', time: 'há 1h', tag: 'Desabafo', text: 'primeira semana morando sozinha e já sinto falta da comida da minha mãe kkkk', likes: 21, replies: 12 },
]

function MuralMockupCard() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.98 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      style={{
        position: 'relative',
        background: '#0f0f17',
        border: '1px solid rgba(108,99,255,0.25)',
        borderRadius: 22,
        padding: 16,
        boxShadow: '0 32px 90px rgba(0,0,0,0.5)',
        maxWidth: 380,
        width: '100%',
        margin: '0 auto',
      }}
      aria-hidden="true"
    >
      <div style={{ position: 'absolute', top: -60, left: -40, width: 180, height: 180, borderRadius: '50%', background: 'rgba(108,99,255,0.16)', filter: 'blur(60px)', pointerEvents: 'none' }} />

      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 15, color: '#f4f4fb' }}>
          <MapPin size={14} color="#6c63ff" /> Campinas - SP
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontFamily: 'DM Sans, sans-serif', fontSize: 10, fontWeight: 700, color: '#ffd166', border: '1px solid rgba(255,209,102,0.35)', borderRadius: 99, padding: '3px 8px' }}>
          <Plane size={10} /> Modo turista
        </span>
      </div>

      <div style={{ position: 'relative', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3, padding: 3, background: '#151520', border: '1px solid #2a2a3d', borderRadius: 10, marginBottom: 12 }}>
        {['Campinas', 'SP', 'Brasil'].map((label, i) => (
          <span key={label} style={{ textAlign: 'center', padding: '6px 0', borderRadius: 8, fontFamily: 'DM Sans, sans-serif', fontSize: 11, fontWeight: 700, background: i === 0 ? '#6c63ff' : 'transparent', color: i === 0 ? '#fff' : '#8a8aa5' }}>
            {label}
          </span>
        ))}
      </div>

      <div style={{ position: 'relative', display: 'grid', gap: 8 }}>
        {MOCK_POSTS.map((post) => (
          <div key={post.user} style={{ borderRadius: 13, padding: 11, border: `1px solid ${post.boosted ? 'rgba(255,209,102,0.45)' : '#2a2a3d'}`, background: post.boosted ? 'linear-gradient(180deg, rgba(255,209,102,0.07), #151520 70%)' : '#151520' }}>
            {post.boosted && (
              <p style={{ margin: '0 0 6px', fontFamily: 'DM Sans, sans-serif', fontSize: 9, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase', color: '#ffd166' }}>✦ Destaque · impulsionado</p>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 6 }}>
              <span style={{ width: 22, height: 22, borderRadius: 99, background: post.color, display: 'grid', placeItems: 'center', fontFamily: 'Syne, sans-serif', fontSize: 9, fontWeight: 800, color: '#fff' }}>
                {post.user.slice(0, 2).toUpperCase()}
              </span>
              <div style={{ minWidth: 0, flex: 1 }}>
                <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 11.5, fontWeight: 700, color: '#f4f4fb' }}>{post.user}</p>
                <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 9.5, color: '#7a7a9a' }}>{post.time} · 📍 {post.place}</p>
              </div>
              <span style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 9, fontWeight: 700, color: '#9f99ff', background: 'rgba(108,99,255,0.12)', borderRadius: 99, padding: '2px 7px' }}>{post.tag}</span>
            </div>
            <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 12, lineHeight: 1.5, color: '#e8e8f0' }}>{post.text}</p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, fontFamily: 'DM Sans, sans-serif', fontSize: 10.5, color: '#8a8aa5' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Heart size={11} /> {post.likes}</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><MessageCircle size={11} /> {post.replies}</span>
              <span style={{ marginLeft: 'auto', color: '#9f99ff', fontWeight: 700 }}>Chamar no privado</span>
            </div>
          </div>
        ))}
      </div>
    </motion.div>
  )
}

function MuralFeatureSection({ onStart }) {
  return (
    <section className="landing-section landing-section--premium">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          gap: 'clamp(24px, 4vw, 56px)',
          alignItems: 'center',
        }}
      >
        <div>
          <div className="landing-section__head" style={{ marginBottom: 20 }}>
            <p style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <MapPin size={13} /> Como funciona
            </p>
            <h2>Um mural por cidade, e o Brasil inteiro a um toque</h2>
          </div>

          <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.65, color: '#b8b8d0', maxWidth: 560, margin: '0 0 14px' }}>
            Você escolhe sua cidade e cai direto no mural dela: perguntas, rolês, desabafos, compra e venda.
            Os posts ficam no ar por <strong style={{ color: '#e8e8f0' }}>24h</strong>, então quem entra à noite ainda vê o que rolou de manhã.
          </p>
          <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.65, color: '#b8b8d0', maxWidth: 560, margin: '0 0 28px' }}>
            Cidade quieta? Troque para o mural do <strong style={{ color: '#e8e8f0' }}>Estado</strong> ou do <strong style={{ color: '#e8e8f0' }}>Brasil</strong>.
            Curtiu um post? Responda ali mesmo ou chame a pessoa no privado, de qualquer cidade.
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 14, marginBottom: 28 }}>
            {[
              [MapPin, 'Sua cidade', 'Poste grátis e veja quem está por perto, sem expor sua localização exata.'],
              [Globe, 'Estado e Brasil', 'Alterne o alcance do mural quando quiser ver mais gente.'],
              [Flame, 'Em alta e tags', 'Filtre por rolê, pergunta, desabafo, compra e venda ou +18.'],
              [Lock, 'Chat privado', 'Texto, foto, vídeo e áudio, com bloqueio e denúncia.'],
            ].map(([Icon, title, text]) => (
              <article key={title} className="landing-feature">
                <Icon size={20} />
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>

          <button onClick={onStart} className="landing-primary">
            Ver o mural da minha cidade <ArrowRight size={17} />
          </button>
        </div>

        <MuralMockupCard />
      </div>
    </section>
  )
}

function PricingSection({ onStart }) {
  return (
    <section id="premium" className="landing-section" style={{ borderTop: '1px solid rgba(255,209,102,0.15)' }}>
      <div className="landing-section__head" style={{ marginBottom: 18 }}>
        <p style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#ffd166' }}>
          <Crown size={13} /> Grátis pra usar · Premium opcional
        </p>
        <h2>Postar e conversar na sua cidade é sempre grátis</h2>
      </div>

      <p style={{ fontFamily: 'DM Sans, sans-serif', fontSize: 15, lineHeight: 1.65, color: '#b8b8d0', maxWidth: 620, margin: '0 0 24px' }}>
        O Premium é um passe sem assinatura: pague uma vez, use pelo tempo escolhido. E se quiser que um post seu seja visto por mais gente, dá pra impulsionar só ele.
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
        <div style={{ background: '#12121a', border: '1px solid rgba(255,209,102,0.25)', borderRadius: 20, padding: 20 }}>
          <p style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 7, fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, color: '#ffd166' }}>
            <Crown size={15} /> Passe Premium
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, margin: '14px 0' }}>
            {PASS_PRODUCTS.map((item) => (
              <div key={item.id} style={{ padding: '10px 8px', borderRadius: 12, textAlign: 'center', border: '1px solid rgba(255,209,102,0.25)', background: 'rgba(255,209,102,0.05)' }}>
                <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 11.5, fontWeight: 700, color: '#e8e8f0' }}>{item.label}</p>
                <p style={{ margin: '3px 0 0', fontFamily: 'DM Mono, monospace', fontSize: 13, fontWeight: 700, color: '#ffd166' }}>{formatBRL(item.price)}</p>
              </div>
            ))}
          </div>
          {PREMIUM_BENEFITS.slice(0, 4).map((item) => (
            <div key={item} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', marginTop: 9 }}>
              <span style={{ width: 6, height: 6, borderRadius: 99, background: '#ffd166', flexShrink: 0, marginTop: 7 }} />
              <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 13, color: '#c8c8dc', lineHeight: 1.5 }}>{item}</p>
            </div>
          ))}
        </div>

        <div style={{ background: '#12121a', border: '1px solid rgba(108,99,255,0.25)', borderRadius: 20, padding: 20 }}>
          <p style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: 7, fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, color: '#9f99ff' }}>
            <Rocket size={15} /> Impulsionar um post
          </p>
          <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
            {POST_PRODUCTS.map((item) => (
              <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '10px 12px', borderRadius: 12, border: '1px solid #2a2a3d', background: 'rgba(255,255,255,0.02)' }}>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 12.5, fontWeight: 700, color: '#e8e8f0' }}>{item.label}</p>
                  <p style={{ margin: '2px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: '#8a8aa5', lineHeight: 1.4 }}>{item.description}</p>
                </div>
                <span style={{ fontFamily: 'DM Mono, monospace', fontSize: 13, fontWeight: 700, color: '#9f99ff', whiteSpace: 'nowrap' }}>{formatBRL(item.price)}</span>
              </div>
            ))}
          </div>
          <p style={{ margin: '12px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 11, color: '#7a7a9a' }}>
            Posts impulsionados aparecem com o selo “Destaque”, pra ninguém confundir com resultado normal.
          </p>
        </div>
      </div>

      <p style={{ margin: '16px 0 22px', fontFamily: 'DM Sans, sans-serif', fontSize: 12, color: '#7a7a9a' }}>
        Pagamento via Pix ou cartão pelo Mercado Pago.
      </p>

      <button onClick={onStart} className="landing-primary">
        Começar grátis <ArrowRight size={17} />
      </button>
    </section>
  )
}

function UseCasesSection() {
  return (
    <section className="landing-section landing-section--usecases">
      <div className="landing-section__head">
        <p>Onde as pessoas usam</p>
        <h2>Do rolê de hoje à dica de quem mora aí</h2>
      </div>
      <div
        className="landing-usecase-grid"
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
          <a href="#premium" style={{ color: '#ffd166' }}>Premium</a>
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
              mural da cidade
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
              {['chat anônimo', 'mural da cidade', 'chat com desconhecidos', 'chat +18 consentido', 'modo turista', 'stories privados', 'alternativa ao Omegle'].map((item) => (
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
                <p>Além do mural e do chat privado, o ZoneChat tem enquetes, ranking de cidades e stories privados, visíveis só para quem já trocou mensagem com você.</p>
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
                  [MapPin, 'Mural da sua cidade', 'Escolha sua cidade e veja o que as pessoas de lá estão postando agora.'],
                  [Globe, 'Estado e Brasil', 'Cidade quieta? Abra o mural do seu estado ou do Brasil inteiro com um toque.'],
                  [Zap, 'Sem precisar estar online junto', 'Os posts ficam 24h no ar: você responde no seu tempo e a conversa não se perde.'],
                  [MessageCircle, 'Chamar no privado', 'Gostou de um post? Fale com a pessoa no privado, de qualquer cidade.'],
                  [Shield, 'Mais privacidade', 'Só a cidade que você escolhe, nunca sua localização exata. E dá pra esconder até a cidade.'],
                  [ImageIcon, 'Foto, vídeo e áudio', 'No chat privado você manda texto, foto, vídeo e áudio, com bloqueio e denúncia.'],
                  [BadgeCheck, 'Stories privados', 'Compartilhe stories de 24h visíveis só para quem já trocou mensagem com você.'],
                  [Gift, 'Presentes e moedas', 'Mande presentes virtuais no chat com moedas, um jeito leve de puxar assunto ou agradecer.'],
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

        <MuralFeatureSection onStart={onStart} />

        <UseCasesSection />

        <PricingSection onStart={onStart} />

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
                O ZoneChat ainda tá crescendo — e o Discord é onde a comunidade se reúne, tira dúvidas, dá sugestões e se conhece fora do app. Toda hora tem gente nova chegando.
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
                  { user: 'Kira_', color: '#ffa94d', msg: 'sim! zona sul 😄' },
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
