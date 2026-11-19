// Catalogo de exibicao. O preco cobrado de verdade vem de
// supabase/functions/_shared/products.ts — mantenha os dois em sincronia.

export const PASS_PRODUCTS = [
  { id: 'pass_24h', label: '24 horas', price: 4.9, hours: 24, badge: 'mais escolhido' },
  { id: 'pass_7d', label: '7 dias', price: 14.9, hours: 24 * 7, badge: 'R$ 2,13/dia' },
]

// Impulsionar post e reviver post sairam do catalogo (19/nov): ninguem paga
// destaque num mural com pouco volume. Ver PLANO.md.
export const POST_PRODUCTS = []

export const PREMIUM_BENEFITS = [
  'Conversas novas ilimitadas na Sala +18 (grátis: 5 por dia)',
  'Aparece acima dos perfis grátis na Sala +18, com selo',
  'Ver quem visitou seu perfil',
  'Postar no mural de qualquer cidade e trocar de cidade quando quiser',
  'Seus posts duram 72h em vez de 24h',
]

export function findProduct(id) {
  return [...PASS_PRODUCTS, ...POST_PRODUCTS].find((item) => item.id === id) || null
}

export function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function isPremiumActive(record) {
  return Boolean(record?.premium_until && new Date(record.premium_until).getTime() > Date.now())
}

// Boost de perfil: aparece na faixa "Em destaque agora" no topo do mural.
// Preco real em supabase/functions/create-boost-payment (BOOST_PLANS).
export const BOOST_PLANS = [
  { minutes: 30, label: '30 min', price: 2.9 },
  // 2h (R$ 6,90) volta quando o de 30 min passar de 10 vendas.
]
