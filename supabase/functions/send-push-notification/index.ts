import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'
import { getUserFromAuthApi } from '../_shared/auth.ts'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'

type PushPayload = {
  recipientIds?: string[]
  title?: string
  body?: string
  url?: string
  tag?: string
  kind?: string
  senderId?: string
  conversationId?: string
  groupId?: string
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const vapidPublicKey = Deno.env.get('WEB_PUSH_PUBLIC_KEY')
  const vapidPrivateKey = Deno.env.get('WEB_PUSH_PRIVATE_KEY')
  const vapidSubject = Deno.env.get('WEB_PUSH_SUBJECT') || 'mailto:zonechat.support@gmail.com'

  if (!vapidPublicKey || !vapidPrivateKey) {
    return jsonResponse({ error: 'missing_web_push_vapid_keys' }, 500)
  }

  webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

  const authHeader = req.headers.get('Authorization') || ''
  const { user, error: userError } = await getUserFromAuthApi(supabaseUrl, anonKey, authHeader)
  if (userError || !user) return jsonResponse({ error: 'unauthorized' }, 401)

  const rawBody = await req.json().catch(() => ({})) as PushPayload
  const recipientIds = [...new Set((rawBody.recipientIds || []).filter(Boolean))].slice(0, 50)
  if (!recipientIds.length) return jsonResponse({ error: 'missing_recipients' }, 400)

  const admin = createClient(supabaseUrl, serviceRoleKey)
  const { data: subscriptions, error } = await admin
    .from('push_subscriptions')
    .select('id, user_id, endpoint, subscription')
    .eq('is_active', true)
    .in('user_id', recipientIds)

  if (error) {
    console.error('push_subscriptions select error:', error)
    return jsonResponse({ error: 'subscription_lookup_failed' }, 500)
  }

  const payload = JSON.stringify({
    title: rawBody.title || 'ZoneChat',
    body: rawBody.body || 'Nova mensagem recebida',
    url: rawBody.url || '/',
    tag: rawBody.tag || `zonechat-${Date.now()}`,
    kind: rawBody.kind || 'generic',
    senderId: rawBody.senderId || null,
    conversationId: rawBody.conversationId || null,
    groupId: rawBody.groupId || null,
    vibrate: [200, 100, 220],
  })

  const staleIds: string[] = []
  let sent = 0
  let failed = 0

  for (const subscriptionRow of subscriptions || []) {
    try {
      await webpush.sendNotification(subscriptionRow.subscription, payload)
      sent += 1
      await admin
        .from('push_subscriptions')
        .update({ last_used_at: new Date().toISOString(), is_active: true })
        .eq('id', subscriptionRow.id)
    } catch (err) {
      failed += 1
      const statusCode = Number((err as { statusCode?: number })?.statusCode || 0)
      if (statusCode === 404 || statusCode === 410) staleIds.push(subscriptionRow.id)
      console.error('web push send failed:', statusCode || 'unknown', err)
    }
  }

  if (staleIds.length) {
    await admin.from('push_subscriptions').delete().in('id', staleIds)
  }

  return jsonResponse({
    ok: true,
    senderId: user.id,
    recipients: recipientIds.length,
    sent,
    failed,
    cleaned: staleIds.length,
  })
})
