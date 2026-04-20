const SITE_URL = 'https://zonechat.com.br'

export const landingPages = {
  '/': {
    title: 'ZoneChat - Chat anonimo por mapa para conversar online',
    description: 'Chat anonimo online por regioes. Selecione uma area no mapa e converse com estranhos proximos sem mostrar sua localizacao exata.',
    h1: 'Chat anonimo por mapa',
    eyebrow: 'Chat online por regioes',
    intro: 'Entre em uma area do mapa, encontre pessoas com zonas parecidas e comece conversas temporarias sem expor sua localizacao exata.',
    canonical: '/',
  },
  '/chat-anonimo': {
    title: 'Chat anonimo online por mapa | ZoneChat',
    description: 'Use o ZoneChat para entrar em um chat anonimo por regiao. Converse com estranhos online escolhendo uma area no mapa.',
    h1: 'Chat anonimo online',
    eyebrow: 'Converse sem perfil publico',
    intro: 'Um chat anonimo feito para descobrir pessoas por area, nao por seguidores, curtidas ou algoritmo.',
    canonical: '/chat-anonimo',
  },
  '/chat-com-estranhos': {
    title: 'Chat com estranhos online por regiao | ZoneChat',
    description: 'Converse com estranhos online escolhendo uma regiao no mapa. Uma alternativa moderna para encontrar pessoas em chats temporarios.',
    h1: 'Chat com estranhos por regiao',
    eyebrow: 'Escolha a area antes da conversa',
    intro: 'Selecione um bairro, cidade ou evento no mapa e encontre pessoas que tambem querem conversar naquela zona.',
    canonical: '/chat-com-estranhos',
  },
  '/chat-online': {
    title: 'Chat online por mapa e regioes | ZoneChat',
    description: 'Chat online com pessoas em regioes selecionadas no mapa. Crie zonas, encontre grupos e converse em tempo real.',
    h1: 'Chat online baseado em mapa',
    eyebrow: 'Pessoas e grupos por zona',
    intro: 'O ZoneChat combina mapa, areas temporarias e mensagens em tempo real para criar conversas locais sem depender de match.',
    canonical: '/chat-online',
  },
  '/omegle': {
    title: 'Alternativa ao Omegle por mapa | ZoneChat',
    description: 'Procurando algo parecido com Omegle? O ZoneChat conecta pessoas por regioes no mapa, com chat anonimo e zonas temporarias.',
    h1: 'Uma alternativa ao Omegle com mapa',
    eyebrow: 'Nao afiliado ao Omegle',
    intro: 'Para quem sente falta de chats aleatorios, o ZoneChat adiciona contexto: voce conversa com pessoas interessadas na mesma area do mapa.',
    canonical: '/omegle',
  },
  '/alternativa-omegle': {
    title: 'Alternativa ao Omegle no Brasil | Chat anonimo ZoneChat',
    description: 'O ZoneChat e uma alternativa ao Omegle para chat anonimo online, com areas no mapa, grupos regionais e conversas temporarias.',
    h1: 'Alternativa ao Omegle no Brasil',
    eyebrow: 'Chat anonimo com contexto local',
    intro: 'Em vez de cair em qualquer conversa, escolha uma zona no mapa e encontre pessoas que tambem estao naquela regiao digital.',
    canonical: '/alternativa-omegle',
  },
  '/buzzr': {
    title: 'Alternativa ao Buzzr para chat online | ZoneChat',
    description: 'Conheca o ZoneChat, uma alternativa ao Buzzr para conversar online com estranhos por regioes, grupos e mapa interativo.',
    h1: 'Alternativa ao Buzzr com mapa',
    eyebrow: 'Nao afiliado ao Buzzr',
    intro: 'O ZoneChat aposta em zonas no mapa e grupos regionais para deixar o chat com estranhos mais contextual e menos aleatorio.',
    canonical: '/buzzr',
  },
  '/alternativa-buzzr': {
    title: 'Alternativa ao Buzzr para chat anonimo | ZoneChat',
    description: 'Chat anonimo online por mapa para quem procura alternativas ao Buzzr. Escolha uma area e converse com pessoas em tempo real.',
    h1: 'Chat anonimo parecido com Buzzr',
    eyebrow: 'Conversas temporarias por regiao',
    intro: 'Uma experiencia de chat online com estranhos, mas organizada por areas, grupos e interesses locais.',
    canonical: '/alternativa-buzzr',
  },
}

export const seoPathAliases = {
  '/chat-anônimo': '/chat-anonimo',
}

export function normalizeSeoPath(pathname) {
  const clean = pathname.replace(/\/+$/, '') || '/'
  const decoded = decodeURI(clean)
  return seoPathAliases[decoded] || decoded
}

export function getLandingPage(pathname) {
  return landingPages[normalizeSeoPath(pathname)] || null
}

export function absoluteUrl(path = '/') {
  return `${SITE_URL}${path === '/' ? '' : path}`
}

export function applySeo(page) {
  if (!page || typeof document === 'undefined') return

  const canonicalUrl = absoluteUrl(page.canonical)
  document.title = page.title

  const upsertMeta = (selector, attrs) => {
    let element = document.head.querySelector(selector)
    if (!element) {
      element = document.createElement('meta')
      document.head.appendChild(element)
    }
    Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value))
  }

  upsertMeta('meta[name="description"]', { name: 'description', content: page.description })
  upsertMeta('meta[name="keywords"]', {
    name: 'keywords',
    content: 'chat anonimo, chat anônimo, chat com estranhos, chat online, omegle, buzzr, alternativa omegle, alternativa buzzr, chat por mapa',
  })
  upsertMeta('meta[property="og:title"]', { property: 'og:title', content: page.title })
  upsertMeta('meta[property="og:description"]', { property: 'og:description', content: page.description })
  upsertMeta('meta[property="og:url"]', { property: 'og:url', content: canonicalUrl })
  upsertMeta('meta[property="og:type"]', { property: 'og:type', content: 'website' })
  upsertMeta('meta[property="og:image"]', { property: 'og:image', content: absoluteUrl('/og-zonechat.svg') })
  upsertMeta('meta[name="twitter:card"]', { name: 'twitter:card', content: 'summary_large_image' })

  let canonical = document.head.querySelector('link[rel="canonical"]')
  if (!canonical) {
    canonical = document.createElement('link')
    canonical.rel = 'canonical'
    document.head.appendChild(canonical)
  }
  canonical.href = canonicalUrl
}
