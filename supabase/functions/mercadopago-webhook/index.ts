import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'

function parseNotificationUrl(req: Request, body: Record<string, unknown>) {
  const url = new URL(req.url)
  const id = body?.data && typeof body.data === 'object' ? (body.data as { id?: unknown }).id : null
  return {
    type: String(body.type || body.topic || url.searchParams.get('type') || ''),
    id: String(id || body.id || url.searchParams.get('data.id') || url.searchParams.get('id') || ''),
  }
}

function parseExternalReference(value: string | null | undefined) {
  const [userId, orderId, productId] = String(value || '').split(':')
  if (!userId || !orderId || !productId) return null
  return { userId, orderId, productId }
}

async function hmacSha256Hex(message: string, secret: string) {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message))
  return [...new Uint8Array(signature)].map(byte => byte.toString(16).padStart(2, '0')).join('')
}

async function verifyMercadoPagoSignature(req: Request, body: Record<string, unknown>) {
  const secret = Deno.env.get('MERCADO_PAGO_WEBHOOK_SECRET')
  if (!secret) return true

  const xSignature = req.headers.get('x-signature') || ''
  const xRequestId = req.headers.get('x-request-id') || ''
  const url = new URL(req.url)
  const bodyDataId = body?.data && typeof body.data === 'object' ? (body.data as { id?: unknown }).id : ''
  const dataId = url.searchParams.get('data.id') || String(bodyDataId || '')

  let ts = ''
  let hash = ''
  for (const part of xSignature.split(',')) {
    const [key, value] = part.split('=')
    if (key?.trim() === 'ts') ts = value?.trim() || ''
    if (key?.trim() === 'v1') hash = value?.trim() || ''
  }

  if (!dataId || !xRequestId || !ts || !hash) return false
  const manifest = `id:${dataId};request-id:${xRequestId};ts:${ts};`
  return await hmacSha256Hex(manifest, secret) === hash
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const accessToken = Deno.env.get('MERCADO_PAGO_ACCESS_TOKEN')
  if (!accessToken) return jsonResponse({ error: 'missing_mercado_pago_access_token' }, 500)

  const admin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )

  let body: Record<string, unknown> = {}
  try {
    body = await req.json()
  } catch {
    body = {}
  }

  if (!(await verifyMercadoPagoSignature(req, body))) {
    return jsonResponse({ error: 'invalid_signature' }, 401)
  }

  const notification = parseNotificationUrl(req, body)
  if (!notification.id) return jsonResponse({ received: true })

  if (notification.type && notification.type !== 'payment') {
    return jsonResponse({ received: true, ignored: notification.type })
  }

  const paymentResponse = await fetch(`https://api.mercadopago.com/v1/payments/${notification.id}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const payment = await paymentResponse.json()
  if (!paymentResponse.ok) {
    console.error('mercadopago payment fetch error:', payment)
    return jsonResponse({ received: true, payment_fetch_failed: true })
  }

  const ref = parseExternalReference(payment.external_reference)
  if (!ref) return jsonResponse({ received: true, ignored: 'missing_external_reference' })

  await admin.from('premium_orders').update({
    provider_payment_id: String(payment.id),
    status: payment.status || 'unknown',
    raw: payment,
    updated_at: new Date().toISOString(),
  }).eq('id', ref.orderId)

  if (payment.status !== 'approved') {
    return jsonResponse({ received: true, status: payment.status })
  }

  const { data: order, error: orderError } = await admin
    .from('premium_orders')
    .select('id, user_id, hours, granted_at')
    .eq('id', ref.orderId)
    .maybeSingle()

  if (orderError || !order || order.granted_at) {
    return jsonResponse({ received: true, already_processed: Boolean(order?.granted_at) })
  }

  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('premium_until')
    .eq('id', order.user_id)
    .single()

  if (profileError) {
    console.error('profile fetch error:', profileError)
    return jsonResponse({ received: true, profile_fetch_failed: true })
  }

  const now = Date.now()
  const currentUntil = profile.premium_until ? new Date(profile.premium_until).getTime() : 0
  const base = Math.max(currentUntil, now)
  const premiumUntil = new Date(base + Number(order.hours || 6) * 60 * 60 * 1000).toISOString()

  const { error: updateError } = await admin
    .from('profiles')
    .update({
      premium_until: premiumUntil,
      is_premium: true,
      plan: 'premium_pass',
    })
    .eq('id', order.user_id)

  if (updateError) {
    console.error('premium update error:', updateError)
    return jsonResponse({ received: true, premium_update_failed: true })
  }

  await admin.from('premium_orders').update({
    status: 'approved',
    granted_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('id', order.id)

  return jsonResponse({ received: true, granted: true, premium_until: premiumUntil })
})
