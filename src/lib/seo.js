const SITE_URL = 'https://zonechat.com.br'

export const landingPages = {
  '/': {
    title: 'ZoneChat - Chat anônimo por mapa para conversar online',
    description: 'Chat anônimo online por regiões. Converse com desconhecidos, chats +18 com consentimento e grupos regionais sem mostrar sua localização exata. Também tem comunidade local e stories privados.',
    h1: 'Chat anônimo por mapa',
    eyebrow: 'Chat online por regiões',
    intro: 'Entre em uma área do mapa, encontre pessoas com zonas parecidas e comece a conversar com desconhecidos sem expor sua localização exata. O app também inclui comunidade local e stories privados.',
    canonical: '/',
  },
  '/chat-anonimo': {
    title: 'Chat anônimo online por mapa | ZoneChat',
    description: 'Use o ZoneChat para entrar em um chat anônimo por região. Converse com estranhos online escolhendo uma área no mapa, com opção de chat +18 consentido, comunidade local e stories privados.',
    h1: 'Chat anônimo online',
    eyebrow: 'Converse sem perfil público',
    intro: 'Um chat anônimo feito para descobrir pessoas por área, não por seguidores, curtidas ou algoritmo, com comunidade local e stories privados.',
    canonical: '/chat-anonimo',
  },
  '/chat-com-estranhos': {
    title: 'Chat com estranhos online por região | ZoneChat',
    description: 'Converse com estranhos online escolhendo uma região no mapa. Uma alternativa moderna para encontrar pessoas em chats temporários, com comunidade local e stories privados.',
    h1: 'Chat com estranhos por região',
    eyebrow: 'Escolha a área antes da conversa',
    intro: 'Selecione um bairro, cidade ou evento no mapa e encontre pessoas que também querem conversar naquela zona, além de usar comunidade local e stories privados.',
    canonical: '/chat-com-estranhos',
  },
  '/chat-com-desconhecidos': {
    title: 'Chat com desconhecidos online por mapa | ZoneChat',
    description: 'Use o ZoneChat para conversar com desconhecidos online escolhendo uma região no mapa. Chat anônimo, chat +18 com consentimento, grupos regionais, comunidade local e stories privados.',
    h1: 'Conversar com desconhecidos por mapa',
    eyebrow: 'Chat com desconhecidos',
    intro: 'Escolha uma área no mapa para conversar com desconhecidos que também estão procurando pessoas naquela região digital. O app ainda traz comunidade local e stories privados.',
    canonical: '/chat-com-desconhecidos',
  },
  '/chat-18': {
    title: 'Chat +18 com consentimento | ZoneChat',
    description: 'Chat +18 com consentimento no ZoneChat. A conversa só muda para +18 quando as duas pessoas aceitam dentro do chat. O app também tem comunidade local e stories privados.',
    h1: 'Chat +18 com consentimento',
    eyebrow: 'Conversas adultas com aceite dos dois',
    intro: 'No ZoneChat, o chat +18 precisa ser solicitado e aceito pelas duas pessoas. Se alguém recusar, conteúdo adulto fora desse modo pode ser denunciado. Também existe comunidade local e stories privados.',
    canonical: '/chat-18',
  },
  '/chat-online': {
    title: 'Chat online por mapa e regiões | ZoneChat',
    description: 'Chat online com pessoas em regiões selecionadas no mapa. Crie zonas, encontre grupos, participe da comunidade local e use stories privados.',
    h1: 'Chat online baseado em mapa',
    eyebrow: 'Pessoas e grupos por zona',
    intro: 'O ZoneChat combina mapa, áreas temporárias, comunidade local, stories privados e mensagens em tempo real para criar conversas locais sem depender de match.',
    canonical: '/chat-online',
  },
  '/omegle': {
    title: 'Alternativa ao Omegle por mapa | ZoneChat',
    description: 'Procurando algo parecido com Omegle? O ZoneChat conecta pessoas por regiões no mapa, com chat anônimo, comunidade local, stories privados e zonas temporárias.',
    h1: 'Uma alternativa ao Omegle com mapa',
    eyebrow: 'Não afiliado ao Omegle',
    intro: 'Para quem sente falta de chats aleatórios, o ZoneChat adiciona contexto: você conversa com pessoas interessadas na mesma área do mapa e ainda usa comunidade local e stories privados.',
    canonical: '/omegle',
  },
  '/alternativa-omegle': {
    title: 'Alternativa ao Omegle no Brasil | Chat anônimo ZoneChat',
    description: 'O ZoneChat é uma alternativa ao Omegle para chat anônimo online, com áreas no mapa, grupos regionais, conversas temporárias, comunidade local e stories privados.',
    h1: 'Alternativa ao Omegle no Brasil',
    eyebrow: 'Chat anônimo com contexto local',
    intro: 'Em vez de cair em qualquer conversa, escolha uma zona no mapa e encontre pessoas que também estão naquela região digital, além de usar comunidade local e stories privados.',
    canonical: '/alternativa-omegle',
  },
  '/buzzr': {
    title: 'Alternativa ao Buzzr para chat online | ZoneChat',
    description: 'Conheça o ZoneChat, uma alternativa ao Buzzr para conversar online com desconhecidos por regiões, grupos, comunidade local, stories privados e mapa interativo.',
    h1: 'Alternativa ao Buzzr com mapa',
    eyebrow: 'Não afiliado ao Buzzr',
    intro: 'O ZoneChat aposta em zonas no mapa, grupos regionais, comunidade local e stories privados para deixar o chat com desconhecidos mais contextual e menos aleatório.',
    canonical: '/buzzr',
  },
  '/alternativa-buzzr': {
    title: 'Alternativa ao Buzzr para chat anônimo | ZoneChat',
    description: 'Chat anônimo online por mapa para quem procura alternativas ao Buzzr. Escolha uma área, converse com pessoas em tempo real e use comunidade local e stories privados.',
    h1: 'Chat anônimo parecido com Buzzr',
    eyebrow: 'Conversas temporárias por região',
    intro: 'Uma experiência de chat online com estranhos, mas organizada por áreas, grupos, comunidade local, stories privados e interesses locais.',
    canonical: '/alternativa-buzzr',
  },
}

export const seoPathAliases = {
  '/chat-anônimo': '/chat-anonimo',
  '/conversar-com-desconhecidos': '/chat-com-desconhecidos',
  '/chat-adulto': '/chat-18',
  '/chat-adulto-anonimo': '/chat-18',
  '/chat-adulto-anônimo': '/chat-18',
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
    content: 'chat anônimo, chat anonimo, chat +18, chat adulto, chat adulto anônimo, chat com consentimento, chat com desconhecidos, conversar com desconhecidos, conversar online, conversar, chat com estranhos, chat online, omegle, buzzr, alternativa omegle, alternativa buzzr, chat por mapa',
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
