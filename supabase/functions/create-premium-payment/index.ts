import { createClient } from 'npm:@supabase/supabase-js@2'
import { getUserFromAuthApi } from '../_shared/auth.ts'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { DEFAULT_PRODUCT_ID, getProduct, grantOrder, productNeedsTarget } from '../_shared/products.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const accessToken = Deno.env.get('MERCADO_PAGO_ACCESS_TOKEN')
  if (!accessToken) return jsonResponse({ error: 'missing_mercado_pago_access_token' }, 500)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') || ''

  const admin = createClient(supabaseUrl, serviceRoleKey)

  const { user, error: userError } = await getUserFromAuthApi(supabaseUrl, anonKey, authHeader)
  if (userError || !user) return jsonResponse({ error: 'unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))
  const formData = body?.formData || body
  const product = getProduct(body?.productId || DEFAULT_PRODUCT_ID)
  if (!product) return jsonResponse({ error: 'invalid_product' }, 400)
  if (product.sellable === false) return jsonResponse({ error: 'product_unavailable' }, 400)

  let targetId: string | null = null
  if (productNeedsTarget(product)) {
    targetId = String(body?.targetId || '')
    if (!targetId) return jsonResponse({ error: 'missing_target' }, 400)
    const { data: post } = await admin
      .from('community_posts')
      .select('id, user_id, is_visible')
      .eq('id', targetId)
      .maybeSingle()
    if (!post || post.user_id !== user.id) return jsonResponse({ error: 'invalid_target' }, 403)
    if (post.is_visible === false) return jsonResponse({ error: 'post_hidden' }, 400)
  }

  const paymentMethodId = formData.payment_method_id || formData.paymentMethodId
  const payerEmail = formData.payer?.email || user.email
  const orderId = crypto.randomUUID()
  const externalReference = `${user.id}:${orderId}:${product.id}`

  const { error: orderError } = await admin.from('premium_orders').insert({
    id: orderId,
    user_id: user.id,
    provider: 'mercadopago',
    product_id: product.id,
    hours: product.hours,
    amount: product.price,
    currency: 'BRL',
    status: 'created',
    external_reference: externalReference,
    target_id: targetId,
  })

  if (orderError) {
    console.error('premium_orders insert error:', orderError)
    return jsonResponse({ error: 'order_create_failed' }, 500)
  }

  const paymentBody = {
    transaction_amount: product.price,
    description: product.title,
    payment_method_id: paymentMethodId,
    token: formData.token,
    installments: Number(formData.installments || 1),
    issuer_id: formData.issuer_id,
    payer: {
      email: payerEmail,
      identification: formData.payer?.identification,
    },
    external_reference: externalReference,
    notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`,
    metadata: {
      user_id: user.id,
      order_id: orderId,
      product_id: product.id,
      target_id: targetId,
    },
  }

  const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': orderId,
    },
    body: JSON.stringify(paymentBody),
  })

  const payment = await mpResponse.json()
  await admin.from('premium_orders').update({
    provider_payment_id: payment?.id ? String(payment.id) : null,
    status: payment?.status || 'payment_failed',
    raw: payment,
    updated_at: new Date().toISOString(),
  }).eq('id', orderId)

  if (!mpResponse.ok) {
    console.error('mercadopago payment error:', payment)
    return jsonResponse({ error: 'payment_create_failed', details: payment }, 400)
  }

  let grant = null
  if (payment.status === 'approved') {
    grant = await grantOrder(admin, orderId)
  }

  return jsonResponse({
    id: payment.id,
    status: payment.status,
    status_detail: payment.status_detail,
    point_of_interaction: payment.point_of_interaction,
    payment_method_id: payment.payment_method_id,
    product_id: product.id,
    grant,
  })
})
