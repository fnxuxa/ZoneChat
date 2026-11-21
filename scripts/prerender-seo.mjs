// Gera um HTML por pagina de entrada (SEO) depois do `vite build`.
//
// O app e um SPA: sem isto, todo HTML inicial tem o titulo/descricao/canonical
// da home ate o JavaScript rodar. Aqui cada rota de src/lib/seo.js ganha um
// arquivo dist/<rota>.html com title, description, canonical, Open Graph e um
// texto <noscript> proprios. O vercel.json faz rewrite /<rota> -> /<rota>.html.
//
// Rotas novas em landingPages precisam de um rewrite equivalente no vercel.json
// (o script avisa se faltar).

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { landingPages, staticSeoPages, absoluteUrl } from '../src/lib/seo.js'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const template = readFileSync(join(dist, 'index.html'), 'utf8')
const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')

function setTag(html, regex, replacement, label, route) {
  if (!regex.test(html)) throw new Error(`[prerender] ${route}: tag nao encontrada (${label})`)
  return html.replace(regex, replacement)
}

function render(route, page) {
  const url = absoluteUrl(page.canonical || route)
  let html = template
  html = setTag(html, /<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`, 'title', route)
  html = setTag(html, /<meta name="description" content="[^"]*"\s*\/?>/, `<meta name="description" content="${esc(page.description)}" />`, 'description', route)
  html = setTag(html, /<link rel="canonical" href="[^"]*"\s*\/?>/, `<link rel="canonical" href="${esc(url)}" />`, 'canonical', route)
  html = setTag(html, /<meta property="og:title" content="[^"]*"\s*\/?>/, `<meta property="og:title" content="${esc(page.title)}" />`, 'og:title', route)
  html = setTag(html, /<meta property="og:description" content="[^"]*"\s*\/?>/, `<meta property="og:description" content="${esc(page.description)}" />`, 'og:description', route)
  html = setTag(html, /<meta property="og:url" content="[^"]*"\s*\/?>/, `<meta property="og:url" content="${esc(url)}" />`, 'og:url', route)
  html = setTag(html, /<meta name="twitter:title" content="[^"]*"\s*\/?>/, `<meta name="twitter:title" content="${esc(page.title)}" />`, 'twitter:title', route)
  html = setTag(html, /<meta name="twitter:description" content="[^"]*"\s*\/?>/, `<meta name="twitter:description" content="${esc(page.description)}" />`, 'twitter:description', route)
  if (page.keywords) {
    html = setTag(html, /<meta name="keywords" content="[^"]*"\s*\/?>/, `<meta name="keywords" content="${esc(page.keywords)}" />`, 'keywords', route)
  }
  // A home mantem o texto estatico completo do index.html; as outras rotas
  // trocam pelo h1/intro proprios. O React substitui esse bloco ao carregar.
  if (route !== '/') {
    html = setTag(
      html,
      /<!--seo-static-->[\s\S]*?<!--\/seo-static-->/,
      `<!--seo-static--><main style="font-family:Arial,sans-serif;background:#0a0a0f;color:#e8e8f0;min-height:100vh;margin:0;padding:40px 20px;box-sizing:border-box">
      <div style="max-width:640px;margin:0 auto">
        <h1 style="font-size:28px;line-height:1.2;margin:0 0 16px">${esc(page.h1)}</h1>
        <p style="line-height:1.6;color:#c5c5d6">${esc(page.intro)}</p>
        <p style="line-height:1.6;color:#c5c5d6">ZoneChat é um chat anônimo com pessoas da sua cidade: mural local, respostas e conversa no privado.</p>
        <p><a href="${esc(url)}" style="color:#ff4d6d">Entrar no ZoneChat</a></p>
      </div>
    </main><!--/seo-static-->`,
      'seo-static',
      route,
    )
  }
  return html
}

const rewriteSources = new Set((vercel.rewrites || []).map((r) => r.source))
const missing = []
let count = 0

for (const [route, page] of Object.entries({ ...landingPages, ...staticSeoPages })) {
  const html = render(route, page)
  if (route === '/') {
    writeFileSync(join(dist, 'index.html'), html)
  } else {
    const file = `${route.replace(/^\//, '')}.html`
    writeFileSync(join(dist, file), html)
    if (!rewriteSources.has(route)) missing.push(route)
  }
  count += 1
}

console.log(`[prerender] ${count} paginas com SEO proprio geradas em dist/`)
if (missing.length) {
  console.warn(`[prerender] AVISO: faltam rewrites no vercel.json para: ${missing.join(', ')}`)
}
