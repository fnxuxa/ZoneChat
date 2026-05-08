import { supabase } from './supabaseClient'

const PUBLIC_VAPID_KEY = import.meta.env.VITE_WEB_PUSH_PUBLIC_KEY || ''

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4 || 4)) % 4)
  const base64 = `${base64String}${padding}`.replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function serializeSubscription(subscription) {
  if (!subscription) return null
  if (typeof subscription.toJSON === 'function') return subscription.toJSON()
  return JSON.parse(JSON.stringify(subscription))
}

export function isPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'Notification' in window &&
    'serviceWorker' in navigator &&
    'PushManager' in window
  )
}

export function isPushConfigured() {
  return Boolean(PUBLIC_VAPID_KEY)
}

export async function requestPushPermission() {
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.requestPermission()
}

async function waitForServiceWorker() {
  if (!('serviceWorker' in navigator)) throw new Error('service_worker_unsupported')
  return navigator.serviceWorker.ready
}

export async function upsertPushSubscription(profile) {
  if (!profile?.id) throw new Error('missing_profile')
  if (!isPushSupported()) throw new Error('push_unsupported')
  if (!isPushConfigured()) throw new Error('push_missing_public_key')

  const permission = typeof Notification !== 'undefined' ? Notification.permission : 'default'
  if (permission !== 'granted') throw new Error(permission === 'denied' ? 'push_permission_denied' : 'push_permission_required')

  const registration = await waitForServiceWorker()
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(PUBLIC_VAPID_KEY),
    })
  }

  const payload = serializeSubscription(subscription)
  if (!payload?.endpoint) throw new Error('push_subscription_invalid')

  const { error } = await supabase.from('push_subscriptions').upsert({
    user_id: profile.id,
    endpoint: payload.endpoint,
    subscription: payload,
    user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
    is_active: true,
    last_used_at: new Date().toISOString(),
  }, {
    onConflict: 'endpoint',
  })

  if (error) throw error
  return subscription
}

export async function removePushSubscription(profile) {
  if (!profile?.id || !('serviceWorker' in navigator)) return

  const registration = await waitForServiceWorker().catch(() => null)
  const subscription = registration ? await registration.pushManager.getSubscription().catch(() => null) : null
  const endpoint = subscription?.endpoint || null

  if (endpoint) {
    await supabase.from('push_subscriptions').delete().eq('user_id', profile.id).eq('endpoint', endpoint)
  }

  if (subscription) {
    await subscription.unsubscribe().catch(() => {})
  }
}

export async function syncPushSubscription(profile, enabled) {
  if (!profile?.id || !isPushSupported()) return
  if (!enabled) {
    await removePushSubscription(profile)
    return
  }
  await upsertPushSubscription(profile)
}

export async function sendPushNotification(payload) {
  const recipientIds = Array.isArray(payload?.recipientIds)
    ? [...new Set(payload.recipientIds.filter(Boolean))]
    : []

  if (!recipientIds.length) return { data: { skipped: true }, error: null }

  return supabase.functions.invoke('send-push-notification', {
    body: {
      ...payload,
      recipientIds,
    },
  })
}
