// Catalogo de exibicao. O preco cobrado de verdade vem de
// supabase/functions/_shared/products.ts — mantenha os dois em sincronia.

export const PASS_PRODUCTS = [
  { id: 'pass_24h', label: '24 horas', price: 4.9, hours: 24 },
  { id: 'pass_7d', label: '7 dias', price: 14.9, hours: 24 * 7, badge: 'mais popular' },
  { id: 'pass_30d', label: '30 dias', price: 29.9, hours: 24 * 30, badge: 'melhor preço' },
]

export const POST_PRODUCTS = [
  {
    id: 'boost_city',
    label: 'Destacar na cidade',
    description: 'Seu post fica fixado no topo da sua cidade por 1h, com selo "Destaque".',
    price: 1.99,
  },
  {
    id: 'boost_national',
    label: 'Levar para o Brasil',
    description: 'Seu post aparece no topo do feed Brasil por 2h.',
    price: 3.99,
  },
  {
    id: 'revive_post',
    label: 'Reviver post',
    description: 'Seu post ganha mais 24h no mural.',
    price: 0.99,
  },
]

export const PREMIUM_BENEFITS = [
  'Postar no mural de qualquer cidade (modo turista)',
  'Seus posts duram 72h em vez de 24h',
  'Selo premium nos seus posts',
  'Trocar de cidade quando quiser',
  'Ver quem visitou seu perfil',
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
