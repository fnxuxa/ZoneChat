// Catalogo de produtos pagos. O preco SEMPRE vem daqui (servidor), nunca do cliente.
// Manter em sincronia visual com src/lib/products.js (que so serve para exibicao).

export type ProductKind = 'pass' | 'boost_city' | 'boost_national' | 'revive_post'

export type Product = {
  id: string
  kind: ProductKind
  title: string
  price: number
  hours: number
  // false = fora do catalogo (nao vende mais), mas pedidos antigos continuam validos
  sellable?: boolean
}

export const PRODUCTS: Record<string, Product> = {
  pass_24h: { id: 'pass_24h', kind: 'pass', title: 'ZoneChat Premium 24h', price: 4.9, hours: 24 },
  pass_7d: { id: 'pass_7d', kind: 'pass', title: 'ZoneChat Premium 7 dias', price: 14.9, hours: 24 * 7 },
  pass_30d: { id: 'pass_30d', kind: 'pass', title: 'ZoneChat Premium 30 dias', price: 29.9, hours: 24 * 30, sellable: false },
  boost_city: { id: 'boost_city', kind: 'boost_city', title: 'Destaque do post na cidade (1h)', price: 1.99, hours: 1, sellable: false },
  boost_national: { id: 'boost_national', kind: 'boost_national', title: 'Post no topo do Brasil (2h)', price: 3.99, hours: 2, sellable: false },
  revive_post: { id: 'revive_post', kind: 'revive_post', title: 'Reviver post (+24h)', price: 0.99, hours: 24, sellable: false },
}

export const DEFAULT_PRODUCT_ID = 'pass_24h'

export function getProduct(id: unknown): Product | null {
  const key = String(id || '')
  return PRODUCTS[key] || null
}

export function productNeedsTarget(product: Product) {
  return product.kind !== 'pass'
}

function extendFrom(current: string | null | undefined, hours: number) {
  const now = Date.now()
  const base = Math.max(current ? new Date(current).getTime() : 0, now)
  return new Date(base + hours * 60 * 60 * 1000).toISOString()
}

type Order = {
  id: string
  user_id: string
  product_id: string
  hours: number | null
  target_id: string | null
}

// Aplica o efeito de um pedido aprovado. Idempotente: so aplica se conseguir
// "reivindicar" o pedido (granted_at null -> now) antes.
// deno-lint-ignore no-explicit-any
export async function grantOrder(admin: any, orderId: string) {
  const nowIso = new Date().toISOString()
  const { data: claimed, error: claimError } = await admin
    .from('premium_orders')
    .update({ granted_at: nowIso, status: 'approved', updated_at: nowIso })
    .eq('id', orderId)
    .is('granted_at', null)
    .select('id, user_id, product_id, hours, target_id')
    .maybeSingle()

  if (claimError) {
    console.error('grantOrder claim error:', claimError)
    return { granted: false, error: 'claim_failed' }
  }
  if (!claimed) return { granted: false, alreadyProcessed: true }

  const order = claimed as Order
  const product = getProduct(order.product_id)
  // Pedidos antigos (premium_6h etc.) continuam funcionando como passe.
  const kind: ProductKind = product?.kind || 'pass'
  const hours = Number(product?.hours || order.hours || 6)

  try {
    if (kind === 'pass') {
      const { data: profile, error } = await admin
        .from('profiles').select('premium_until').eq('id', order.user_id).single()
      if (error) throw error
      const premiumUntil = extendFrom(profile?.premium_until, hours)
      const { error: updateError } = await admin
        .from('profiles')
        .update({ premium_until: premiumUntil, is_premium: true, plan: 'premium_pass' })
        .eq('id', order.user_id)
      if (updateError) throw updateError
      return { granted: true, premium_until: premiumUntil }
    }

    if (!order.target_id) throw new Error('missing_target')
    const { data: post, error: postError } = await admin
      .from('community_posts')
      .select('id, user_id, boosted_until, national_until, expires_at')
      .eq('id', order.target_id)
      .single()
    if (postError) throw postError

    const patch: Record<string, string> = {}
    if (kind === 'boost_city') patch.boosted_until = extendFrom(post.boosted_until, hours)
    if (kind === 'boost_national') patch.national_until = extendFrom(post.national_until, hours)
    if (kind === 'revive_post') patch.expires_at = extendFrom(post.expires_at, hours)
    // Um destaque nao pode durar mais que o proprio post.
    if (kind !== 'revive_post') {
      const until = patch.boosted_until || patch.national_until
      if (!post.expires_at || new Date(post.expires_at).getTime() < new Date(until).getTime()) {
        patch.expires_at = until
      }
    }

    const { error: updateError } = await admin.from('community_posts').update(patch).eq('id', post.id)
    if (updateError) throw updateError
    return { granted: true, ...patch }
  } catch (err) {
    console.error('grantOrder apply error:', err)
    // Libera para nova tentativa pelo webhook.
    await admin.from('premium_orders').update({ granted_at: null, status: 'grant_failed' }).eq('id', order.id)
    return { granted: false, error: 'apply_failed' }
  }
}
