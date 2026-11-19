const SITE_URL = 'https://zonechat.com.br'

export const landingPages = {
  '/': {
    title: "ZoneChat - Mural da sua cidade e chat anônimo online",
    description: "Veja o que a sua cidade está postando, responda e chame no privado. Chat anônimo com mural por cidade, estado e Brasil, chat +18 com consentimento e sem expor sua localização.",
    h1: "O mural da sua cidade",
    eyebrow: "Chat anônimo por cidade",
    intro: "Escolha sua cidade, veja o que as pessoas de lá estão postando agora e chame no privado quem fizer sentido. Cidade quieta? Abra o mural do estado ou do Brasil inteiro.",
    canonical: "/",
  },
  '/chat-anonimo': {
    title: "Chat anônimo online por cidade | ZoneChat",
    description: "Chat anônimo com mural por cidade: entre só com apelido, poste, responda e converse no privado. Dá até pra esconder sua cidade. Chat +18 só com consentimento.",
    h1: "Chat anônimo online",
    eyebrow: "Converse sem perfil público",
    intro: "Um chat anônimo feito para conhecer gente da sua cidade, não por seguidores, curtidas ou algoritmo. Você entra só com apelido e escolhe o quanto mostrar.",
    canonical: "/chat-anonimo",
  },
  '/chat-com-estranhos': {
    title: "Chat com estranhos da sua cidade | ZoneChat",
    description: "Converse com estranhos online a partir do mural da sua cidade, do seu estado ou do Brasil. Responda posts, chame no privado e converse sem mostrar sua localização.",
    h1: "Chat com estranhos da sua cidade",
    eyebrow: "Um assunto em comum antes da conversa",
    intro: "Veja o que pessoas da sua cidade estão postando, responda o que chamar sua atenção e continue a conversa no privado.",
    canonical: "/chat-com-estranhos",
  },
  '/chat-com-desconhecidos': {
    title: "Chat com desconhecidos online por cidade | ZoneChat",
    description: "Converse com desconhecidos online a partir de um mural por cidade, estado e Brasil. Chat anônimo, respostas nos posts, chat privado e +18 com consentimento.",
    h1: "Conversar com desconhecidos",
    eyebrow: "Chat com desconhecidos",
    intro: "Posts curtos da sua cidade ficam 24h no mural: responda no seu tempo e chame no privado quem quiser conhecer. Sem precisar estar online na mesma hora.",
    canonical: "/chat-com-desconhecidos",
  },
  '/chat-18': {
    title: "Chat +18 com consentimento | ZoneChat",
    description: "Chat +18 com consentimento no ZoneChat. A conversa só muda para +18 quando as duas pessoas aceitam dentro do chat. Posts +18 no mural ficam separados e borrados.",
    h1: "Chat +18 com consentimento",
    eyebrow: "Conversas adultas com aceite dos dois",
    intro: "No ZoneChat, o chat +18 precisa ser solicitado e aceito pelas duas pessoas. Se alguém recusar, conteúdo adulto fora desse modo pode ser denunciado.",
    canonical: "/chat-18",
  },
  '/chat-online': {
    title: "Chat online por cidade, estado e Brasil | ZoneChat",
    description: "Chat online com mural por cidade: poste, responda e converse no privado com pessoas da sua cidade, do seu estado ou do Brasil inteiro. Grátis.",
    h1: "Chat online por cidade",
    eyebrow: "Mural local + chat privado",
    intro: "O ZoneChat junta um mural por cidade com chat privado em tempo real. Você vê quem está por perto e conversa sem depender de match.",
    canonical: "/chat-online",
  },
  '/omegle': {
    title: "Alternativa ao Omegle por cidade | ZoneChat",
    description: "Procurando algo parecido com Omegle? O ZoneChat conecta pessoas pelo mural da sua cidade, do estado e do Brasil, com chat anônimo e chat privado.",
    h1: "Uma alternativa ao Omegle com contexto",
    eyebrow: "Não afiliado ao Omegle",
    intro: "Para quem sente falta de chats aleatórios, o ZoneChat adiciona contexto: a conversa começa num post da sua cidade, não por sorte.",
    canonical: "/omegle",
  },
  '/alternativa-omegle': {
    title: "Alternativa ao Omegle no Brasil | Chat anônimo ZoneChat",
    description: "O ZoneChat é uma alternativa ao Omegle no Brasil: chat anônimo com mural por cidade, estado e Brasil, respostas, chat privado e +18 com consentimento.",
    h1: "Alternativa ao Omegle no Brasil",
    eyebrow: "Chat anônimo com contexto local",
    intro: "Em vez de cair em qualquer conversa, veja o que a sua cidade está postando e chame no privado quem fizer sentido pra você.",
    canonical: "/alternativa-omegle",
  },
  '/buzzr': {
    title: "Alternativa ao Buzzr para chat online | ZoneChat",
    description: "Conheça o ZoneChat, uma alternativa ao Buzzr para conversar online com desconhecidos a partir de um mural por cidade, estado e Brasil.",
    h1: "Alternativa ao Buzzr com mural local",
    eyebrow: "Não afiliado ao Buzzr",
    intro: "O ZoneChat aposta num mural por cidade com chat privado para deixar a conversa com desconhecidos mais contextual e menos aleatória.",
    canonical: "/buzzr",
  },
  '/alternativa-buzzr': {
    title: "Alternativa ao Buzzr para chat anônimo | ZoneChat",
    description: "Chat anônimo por cidade para quem procura alternativas ao Buzzr. Poste no mural da sua cidade, responda e converse no privado em tempo real.",
    h1: "Chat anônimo parecido com Buzzr",
    eyebrow: "Conversas por cidade",
    intro: "Uma experiência de chat online com estranhos, mas organizada por cidade, estado e Brasil, com respostas nos posts e chat privado.",
    canonical: "/alternativa-buzzr",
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
    content: 'chat anônimo, chat anonimo, chat +18, chat adulto, chat adulto anônimo, chat com consentimento, chat com desconhecidos, conversar com desconhecidos, conversar online, conversar, chat com estranhos, chat online, omegle, buzzr, alternativa omegle, alternativa buzzr, mural da cidade, chat por cidade',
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
