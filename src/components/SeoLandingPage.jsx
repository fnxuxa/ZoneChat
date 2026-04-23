import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { MapPin, MessageCircle, Shield, Users, Zap, ArrowRight, Search, BadgeCheck } from 'lucide-react'
import { applySeo, absoluteUrl } from '../lib/seo'

const SPLINE_HERO_URL = 'https://my.spline.design/followmaskcopycopy-I4rJ9ttBQrmI9DpJ2CedMBEP-kEf/'
const SPLINE_RADAR_URL = 'https://my.spline.design/radarmaskcopycopy-TodiaU5K5D0ihtoyfsyQjX4S-jzu/'
const SPLINE_FIRE_URL = 'https://my.spline.design/firecharactercopycopy-j9q9oROtWvfJ2KI6dgvMK3xD-mCP/'

const comparisons = [
  ['Omegle', 'Conversa aleatória pura', 'ZoneChat adiciona mapa, áreas e grupos regionais.'],
  ['Buzzr', 'Chat rápido com desconhecidos', 'ZoneChat organiza conversas por zonas escolhidas no mapa.'],
  ['Chat online comum', 'Salas amplas e sem contexto', 'ZoneChat aproxima pessoas que querem conversar na mesma região.'],
]

const faqs = [
  ['O ZoneChat é um chat anônimo?', 'Sim. Você pode entrar como convidado, selecionar uma área e conversar sem publicar sua localização exata.'],
  ['É parecido com Omegle?', 'A ideia de conversar com estranhos existe, mas o ZoneChat usa mapa e zonas temporárias para dar contexto às conversas. Não temos afiliação com Omegle.'],
  ['Dá para conversar com desconhecidos?', 'Sim. O ZoneChat foi feito para conversar com desconhecidos online, mas com o contexto de uma área escolhida no mapa.'],
  ['Tem chat +18?', 'Sim. O ZoneChat tem chat +18 com consentimento: a conversa só muda para +18 quando as duas pessoas aceitam no próprio chat.'],
  ['Dá para usar como chat online no celular?', 'Sim. A interface é mobile-first, com mapa, pessoas próximas, grupos regionais e mensagens em tempo real.'],
  ['Minha localização real aparece?', 'Não. O app trabalha com uma área selecionada no mapa, não com um pin exato da sua posição.'],
]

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
      'zonas temporárias',
      'conversas em tempo real',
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

function MapScene() {
  return (
    <div className="landing-map" aria-hidden="true">
      <div className="landing-map__grid" />
      <motion.div
        className="landing-map__zone landing-map__zone--one"
        animate={{ opacity: [0.45, 0.85, 0.45], scale: [1, 1.04, 1] }}
        transition={{ duration: 4.5, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="landing-map__zone landing-map__zone--two"
        animate={{ opacity: [0.25, 0.55, 0.25], scale: [1.04, 1, 1.04] }}
        transition={{ duration: 5.2, repeat: Infinity, ease: 'easeInOut' }}
      />
      <motion.div
        className="landing-map__chat landing-map__chat--one"
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span>chat online</span>
      </motion.div>
      <motion.div
        className="landing-map__chat landing-map__chat--two"
        animate={{ y: [0, 8, 0] }}
        transition={{ duration: 4.2, repeat: Infinity, ease: 'easeInOut' }}
      >
        <span>grupo local</span>
      </motion.div>
    </div>
  )
}

function SplineHeroScene({ page }) {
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

export default function SeoLandingPage({ page, onStart }) {
  useEffect(() => {
    applySeo(page)
  }, [page])

  return (
    <div className="landing-page">
      <SeoJsonLd page={page} />
      <header className="landing-nav">
        <a href="/" className="landing-brand" aria-label="ZoneChat inicio">
          <span className="landing-brand__mark"><MapPin size={17} /></span>
          <span>ZoneChat</span>
        </a>
        <nav className="landing-nav__links" aria-label="Paginas de chat">
          <a href="/chat-anonimo">Chat anônimo</a>
          <a href="/chat-com-desconhecidos">Desconhecidos</a>
          <a href="/chat-18">Chat +18</a>
          <a href="/chat-com-estranhos">Estranhos</a>
          <a href="/omegle">Omegle</a>
          <a href="/buzzr">Buzzr</a>
          <a href="/termos-de-uso">Termos</a>
        </nav>
        <button onClick={onStart} className="landing-nav__button">Entrar</button>
      </header>

      <main>
        <section className="landing-hero">
          <SplineHeroScene page={page} />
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
                Comecar agora <ArrowRight size={17} />
              </button>
              <a href="/chat-online" className="landing-secondary">Ver como funciona</a>
            </motion.div>
            <div className="landing-keywords" aria-label="Topicos">
              {['chat anônimo', 'chat com desconhecidos', 'chat +18 consentido', 'conversar com desconhecidos', 'chat online', 'alternativa ao Omegle'].map(item => (
                <span key={item}>{item}</span>
              ))}
            </div>
          </div>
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
              [Shield, 'Mais privacidade', 'A conversa parte de uma região, não de um ponto exato da sua localização.'],
              [Users, 'Grupos regionais', 'Crie grupos por bairro, cidade, evento ou qualquer área que faça sentido.'],
              [Zap, 'Sem match demorado', 'Entre, selecione uma zona e veja quem está disponível para conversar.'],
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

        <section className="landing-section landing-section--adult">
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
      </footer>
    </div>
  )
}
