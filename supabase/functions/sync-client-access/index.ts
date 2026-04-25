import { createClient } from 'npm:@supabase/supabase-js@2'
import { getUserFromAuthApi } from '../_shared/auth.ts'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { getClientIp, hashFingerprint } from '../_shared/fingerprint.ts'

function isBanActive(row: { banned_until: string | null }) {
  if (!row?.banned_until) return true
  return new Date(row.banned_until).getTime() > Date.now()
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const authHeader = req.headers.get('Authorization') || ''

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return jsonResponse({ error: 'missing_supabase_env' }, 500)
  }

  const admin = createClient(supabaseUrl, serviceRoleKey)
  const { user, error: userError } = await getUserFromAuthApi(supabaseUrl, anonKey, authHeader)
  if (userError || !user?.id) return jsonResponse({ error: 'unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))
  const deviceHash = typeof body.deviceHash === 'string' && body.deviceHash.trim() ? body.deviceHash.trim() : null
  const clientIp = getClientIp(req)
  const ipHash = await hashFingerprint(clientIp)

  const { data: authUserResult, error: authUserError } = await admin.auth.admin.getUserById(user.id)
  if (authUserError || !authUserResult?.user) {
    return jsonResponse({ error: 'auth_user_not_found' }, 404)
  }

  const authUser = authUserResult.user
  const email = authUser.email ? String(authUser.email).toLowerCase() : null
  const identities = Array.isArray(authUser.identities) ? authUser.identities : []
  const hasGoogle = identities.some((identity) => identity.provider === 'google')
  const isGuest = !!authUser.is_anonymous

  const targetKinds = ['account']
  const targetValues = [user.id]

  if (email) {
    targetKinds.push('email')
    targetValues.push(email)
  }
  if (hasGoogle) {
    targetKinds.push('google')
    targetValues.push(email || user.id)
  }
  if (isGuest) {
    targetKinds.push('guest')
    targetValues.push(user.id)
  }
  if (ipHash) {
    targetKinds.push('ip_hash')
    targetValues.push(ipHash)
  }
  if (deviceHash) {
    targetKinds.push('device_hash')
    targetValues.push(deviceHash)
  }

  const { data: banRows, error: banError } = await admin
    .from('admin_bans')
    .select('target_kind, target_value, reason, banned_until, created_at')
    .eq('is_active', true)
    .in('target_kind', targetKinds)
    .in('target_value', targetValues)
    .order('created_at', { ascending: false })

  if (banError) {
    console.error('sync-client-access bans lookup error:', banError)
    return jsonResponse({ error: 'ban_lookup_failed', details: banError.message }, 500)
  }

  const activeBan = (banRows || []).find((row) => isBanActive(row))
  const now = new Date().toISOString()

  let profileTouched = false
  const { error: hashUpdateError } = await admin
    .from('profiles')
    .update({
      last_seen_at: now,
      last_ip_hash: ipHash,
      last_device_hash: deviceHash,
    })
    .eq('id', user.id)

  if (!hashUpdateError) {
    profileTouched = true
  } else if (!String(hashUpdateError.message || '').includes('last_ip_hash')) {
    console.error('sync-client-access profile hash update error:', hashUpdateError)
  }

  if (!profileTouched) {
    const { error: lastSeenError } = await admin
      .from('profiles')
      .update({ last_seen_at: now })
      .eq('id', user.id)

    if (lastSeenError) {
      console.error('sync-client-access last_seen update error:', lastSeenError)
    }
  }

  if (activeBan) {
    await admin
      .from('profiles')
      .update({
        is_banned: true,
        ban_reason: activeBan.reason,
        banned_at: now,
        banned_until: activeBan.banned_until,
      })
      .eq('id', user.id)

    return jsonResponse({
      blocked: true,
      reason: activeBan.reason,
      bannedUntil: activeBan.banned_until,
      targetKind: activeBan.target_kind,
    })
  }

  return jsonResponse({
    blocked: false,
    ipHashPresent: Boolean(ipHash),
    deviceHashPresent: Boolean(deviceHash),
  })
})
