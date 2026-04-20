import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'

const PASS_ID = 'premium_6h'
const PASS_TITLE = 'ZoneChat Premium 6h'
const PASS_PRICE = 4.9
const PASS_HOURS = 6

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const accessToken = Deno.env.get('MERCADO_PAGO_ACCESS_TOKEN')
  if (!accessToken) return jsonResponse({ error: 'missing_mercado_pago_access_token' }, 500)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const authHeader = req.headers.get('Authorization') || ''

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const admin = createClient(supabaseUrl, serviceRoleKey)

  const { data: userData, error: userError } = await supabase.auth.getUser()
  if (userError || !userData.user) return jsonResponse({ error: 'unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))
  const formData = body?.formData || body
  const paymentMethodId = formData.payment_method_id || formData.paymentMethodId
  const payerEmail = formData.payer?.email || userData.user.email
  const orderId = crypto.randomUUID()
  const externalReference = `${userData.user.id}:${orderId}:${PASS_ID}`

  const { error: orderError } = await admin.from('premium_orders').insert({
    id: orderId,
    user_id: userData.user.id,
    provider: 'mercadopago',
    product_id: PASS_ID,
    hours: PASS_HOURS,
    amount: PASS_PRICE,
    currency: 'BRL',
    status: 'created',
    external_reference: externalReference,
  })

  if (orderError) {
    console.error('premium_orders insert error:', orderError)
    return jsonResponse({ error: 'order_create_failed' }, 500)
  }

  const paymentBody = {
    transaction_amount: PASS_PRICE,
    description: PASS_TITLE,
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
      user_id: userData.user.id,
      order_id: orderId,
      product_id: PASS_ID,
      hours: PASS_HOURS,
    },
  }

  const idempotencyKey = `${orderId}-${Date.now()}`
  const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': idempotencyKey,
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

  if (payment.status === 'approved') {
    const { data: profile } = await admin
      .from('profiles')
      .select('premium_until')
      .eq('id', userData.user.id)
      .single()
    const now = Date.now()
    const currentUntil = profile?.premium_until ? new Date(profile.premium_until).getTime() : 0
    const premiumUntil = new Date(Math.max(currentUntil, now) + PASS_HOURS * 60 * 60 * 1000).toISOString()
    await admin
      .from('profiles')
      .update({ premium_until: premiumUntil, is_premium: true, plan: 'premium_pass' })
      .eq('id', userData.user.id)
    await admin
      .from('premium_orders')
      .update({ granted_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq('id', orderId)
  }

  return jsonResponse({
    id: payment.id,
    status: payment.status,
    status_detail: payment.status_detail,
    point_of_interaction: payment.point_of_interaction,
    payment_method_id: payment.payment_method_id,
  })
})
