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

  const origin = req.headers.get('Origin') || Deno.env.get('APP_URL') || 'http://localhost:5173'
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

  const preference = {
    items: [
      {
        id: PASS_ID,
        title: PASS_TITLE,
        description: 'Libera trocas de zona e limites premium por 6 horas.',
        quantity: 1,
        currency_id: 'BRL',
        unit_price: PASS_PRICE,
      },
    ],
    external_reference: externalReference,
    notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`,
    back_urls: {
      success: `${origin}/?premium_status=success`,
      pending: `${origin}/?premium_status=pending`,
      failure: `${origin}/?premium_status=failure`,
    },
    auto_return: 'approved',
    metadata: {
      user_id: userData.user.id,
      order_id: orderId,
      product_id: PASS_ID,
      hours: PASS_HOURS,
    },
  }

  const mpResponse = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(preference),
  })

  const mpData = await mpResponse.json()
  if (!mpResponse.ok) {
    console.error('mercadopago preference error:', mpData)
    await admin.from('premium_orders').update({ status: 'preference_failed', raw: mpData }).eq('id', orderId)
    return jsonResponse({ error: 'preference_create_failed', details: mpData }, 500)
  }

  await admin.from('premium_orders').update({
    preference_id: mpData.id,
    status: 'pending',
    raw: mpData,
  }).eq('id', orderId)

  return jsonResponse({
    id: mpData.id,
    init_point: mpData.init_point,
    sandbox_init_point: mpData.sandbox_init_point,
  })
})
