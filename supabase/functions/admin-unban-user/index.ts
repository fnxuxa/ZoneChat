import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { requireStaff } from '../_shared/staff.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const staff = await requireStaff(req)
  if ('response' in staff) return staff.response
  const { admin, actorProfile } = staff

  const body = await req.json().catch(() => ({}))
  const targetUserId = String(body.targetUserId || body.userId || '').trim()
  if (!targetUserId) return jsonResponse({ error: 'missing_target_user_id' }, 400)

  const now = new Date().toISOString()
  const { error: updateError } = await admin
    .from('profiles')
    .update({
      is_banned: false,
      ban_reason: null,
      banned_until: null,
    })
    .eq('id', targetUserId)

  if (updateError) {
    console.error('admin unban profile update error:', updateError)
    return jsonResponse({ error: 'profile_update_failed', details: updateError.message }, 500)
  }

  await admin.from('admin_bans').update({ is_active: false }).eq('target_user_id', targetUserId).eq('is_active', true)

  let authUnbanWarning = ''
  try {
    const { error: authUnbanError } = await admin.auth.admin.updateUserById(targetUserId, {
      ban_duration: 'none',
    } as never)
    if (authUnbanError) authUnbanWarning = authUnbanError.message
  } catch (err) {
    authUnbanWarning = err instanceof Error ? err.message : 'auth_unban_failed'
  }

  await admin.from('admin_actions').insert({
    actor_id: actorProfile.id,
    target_user_id: targetUserId,
    action: 'unban_user',
    metadata: {
      unbanned_at: now,
      auth_unban_warning: authUnbanWarning || null,
    },
  })

  return jsonResponse({
    ok: true,
    targetUserId,
    authUnbanWarning: authUnbanWarning || null,
  })
})
