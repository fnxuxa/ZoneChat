import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { authBanDurationFromUntil, requireStaff } from '../_shared/staff.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const staff = await requireStaff(req)
  if ('response' in staff) return staff.response
  const { admin, actorProfile } = staff

  const body = await req.json().catch(() => ({}))
  const targetUserId = String(body.targetUserId || body.userId || '').trim()
  const reason = String(body.reason || 'Violação dos Termos de Uso').trim()
  const bannedUntil = body.bannedUntil ? String(body.bannedUntil) : null

  if (!targetUserId) return jsonResponse({ error: 'missing_target_user_id' }, 400)
  if (targetUserId === actorProfile.id) return jsonResponse({ error: 'cannot_ban_self' }, 400)
  if (bannedUntil && Number.isNaN(new Date(bannedUntil).getTime())) {
    return jsonResponse({ error: 'invalid_banned_until' }, 400)
  }

  const { data: targetProfile, error: targetError } = await admin
    .from('profiles')
    .select('id, username, role, is_guest')
    .eq('id', targetUserId)
    .single()

  if (targetError || !targetProfile) return jsonResponse({ error: 'target_not_found' }, 404)
  if (targetProfile.role === 'owner' && actorProfile.role !== 'owner') {
    return jsonResponse({ error: 'only_owner_can_ban_owner' }, 403)
  }

  let lastIpHash: string | null = null
  let lastDeviceHash: string | null = null

  const { data: targetHashes } = await admin
    .from('profiles')
    .select('last_ip_hash, last_device_hash')
    .eq('id', targetUserId)
    .maybeSingle()

  lastIpHash = targetHashes?.last_ip_hash || null
  lastDeviceHash = targetHashes?.last_device_hash || null

  const now = new Date().toISOString()
  const { data: authUserResult } = await admin.auth.admin.getUserById(targetUserId)
  const authUser = authUserResult?.user
  const identities = Array.isArray(authUser?.identities) ? authUser.identities : []
  const email = authUser?.email || null
  const hasGoogle = identities.some(identity => identity.provider === 'google')

  const { error: updateError } = await admin
    .from('profiles')
    .update({
      is_banned: true,
      ban_reason: reason,
      banned_at: now,
      banned_until: bannedUntil,
      banned_by: actorProfile.id,
    })
    .eq('id', targetUserId)

  if (updateError) {
    console.error('admin ban profile update error:', updateError)
    return jsonResponse({ error: 'profile_update_failed', details: updateError.message }, 500)
  }

  await admin.from('zones').update({ is_active: false, updated_at: now }).eq('user_id', targetUserId)
  await admin.from('region_groups').update({ is_active: false, updated_at: now }).eq('creator_id', targetUserId)
  await admin.from('admin_bans').update({ is_active: false }).eq('target_user_id', targetUserId).eq('is_active', true)

  const banRows = [
    {
      target_user_id: targetUserId,
      target_kind: 'account',
      target_value: targetUserId,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    },
  ]

  if (email) {
    banRows.push({
      target_user_id: targetUserId,
      target_kind: 'email',
      target_value: String(email).toLowerCase(),
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    })
  }

  if (hasGoogle) {
    banRows.push({
      target_user_id: targetUserId,
      target_kind: 'google',
      target_value: email ? String(email).toLowerCase() : targetUserId,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    })
  }

  if (targetProfile.is_guest) {
    banRows.push({
      target_user_id: targetUserId,
      target_kind: 'guest',
      target_value: targetUserId,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    })
  }

  if (lastIpHash) {
    banRows.push({
      target_user_id: targetUserId,
      target_kind: 'ip_hash',
      target_value: lastIpHash,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    })
  }

  if (lastDeviceHash) {
    banRows.push({
      target_user_id: targetUserId,
      target_kind: 'device_hash',
      target_value: lastDeviceHash,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    })
  }

  const { error: bansError } = await admin.from('admin_bans').insert(banRows)
  if (bansError) console.error('admin_bans insert warning:', bansError)

  let authBanWarning = ''
  try {
    const { error: authBanError } = await admin.auth.admin.updateUserById(targetUserId, {
      ban_duration: authBanDurationFromUntil(bannedUntil),
    } as never)
    if (authBanError) authBanWarning = authBanError.message
  } catch (err) {
    authBanWarning = err instanceof Error ? err.message : 'auth_ban_failed'
  }

  await admin.from('admin_actions').insert({
    actor_id: actorProfile.id,
    target_user_id: targetUserId,
    action: 'ban_user',
    reason,
    metadata: {
      banned_until: bannedUntil,
      target_role: targetProfile.role,
      is_guest: Boolean(targetProfile.is_guest),
      ip_hash_present: Boolean(lastIpHash),
      device_hash_present: Boolean(lastDeviceHash),
      email_present: Boolean(email),
      google_present: hasGoogle,
      auth_ban_warning: authBanWarning || null,
    },
  })

  return jsonResponse({
    ok: true,
    targetUserId,
    bannedUntil,
    authBanWarning: authBanWarning || null,
  })
})
