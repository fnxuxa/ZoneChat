import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { authBanDurationFromUntil, requireStaff } from '../_shared/staff.ts'

function resolveCommunityStoragePath(imageUrl: string | null) {
  if (!imageUrl) return null
  try {
    const url = new URL(imageUrl)
    const marker = '/storage/v1/object/public/community-images/'
    const idx = url.pathname.indexOf(marker)
    if (idx === -1) return null
    return decodeURIComponent(url.pathname.slice(idx + marker.length))
  } catch {
    return null
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const staff = await requireStaff(req)
  if ('response' in staff) return staff.response
  const { admin, actorProfile } = staff

  const body = await req.json().catch(() => ({}))
  const postId = String(body.postId || '').trim()
  const action = String(body.action || '').trim()
  const reason = String(body.reason || 'Post inadequado na comunidade').trim()
  const bannedUntil = body.bannedUntil ? String(body.bannedUntil) : null

  if (!postId) return jsonResponse({ error: 'missing_post_id' }, 400)
  if (!['hide', 'restore', 'delete', 'ban_author'].includes(action)) {
    return jsonResponse({ error: 'invalid_action' }, 400)
  }

  const { data: post, error: postError } = await admin
    .from('community_posts')
    .select('id, user_id, image_url, is_visible, content, city')
    .eq('id', postId)
    .single()

  if (postError || !post) {
    console.error('admin moderate community post load error:', postError)
    return jsonResponse({ error: 'post_not_found' }, 404)
  }

  const now = new Date().toISOString()

  if (action === 'hide' || action === 'restore') {
    const isVisible = action === 'restore'
    const { error } = await admin
      .from('community_posts')
      .update({ is_visible: isVisible })
      .eq('id', postId)

    if (error) {
      console.error('admin moderate community post visibility error:', error)
      return jsonResponse({ error: 'community_post_update_failed', details: error.message }, 500)
    }

    await admin.from('admin_actions').insert({
      actor_id: actorProfile.id,
      target_user_id: post.user_id,
      action: isVisible ? 'restore_community_post' : 'hide_community_post',
      reason,
      metadata: {
        post_id: postId,
        city: post.city,
      },
    })

    return jsonResponse({ ok: true, postId, isVisible })
  }

  if (action === 'delete') {
    const storagePath = resolveCommunityStoragePath(post.image_url)
    if (storagePath) {
      const { error: storageError } = await admin.storage.from('community-images').remove([storagePath])
      if (storageError) console.error('community image delete warning:', storageError)
    }

    const { error } = await admin.from('community_posts').delete().eq('id', postId)
    if (error) {
      console.error('admin moderate community post delete error:', error)
      return jsonResponse({ error: 'community_post_delete_failed', details: error.message }, 500)
    }

    await admin.from('admin_actions').insert({
      actor_id: actorProfile.id,
      target_user_id: post.user_id,
      action: 'delete_community_post',
      reason,
      metadata: {
        post_id: postId,
        city: post.city,
        storage_path: storagePath,
      },
    })

    return jsonResponse({ ok: true, postId, deleted: true })
  }

  if (!post.user_id) return jsonResponse({ error: 'post_missing_author' }, 400)
  if (post.user_id === actorProfile.id) return jsonResponse({ error: 'cannot_ban_self' }, 400)
  if (bannedUntil && Number.isNaN(new Date(bannedUntil).getTime())) {
    return jsonResponse({ error: 'invalid_banned_until' }, 400)
  }

  const { data: targetProfile, error: targetError } = await admin
    .from('profiles')
    .select('id, username, role, is_guest')
    .eq('id', post.user_id)
    .single()

  if (targetError || !targetProfile) return jsonResponse({ error: 'target_not_found' }, 404)
  if (targetProfile.role === 'owner' && actorProfile.role !== 'owner') {
    return jsonResponse({ error: 'only_owner_can_ban_owner' }, 403)
  }

  const { data: authUserResult } = await admin.auth.admin.getUserById(post.user_id)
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
    .eq('id', post.user_id)

  if (updateError) {
    console.error('admin moderate community ban profile update error:', updateError)
    return jsonResponse({ error: 'profile_update_failed', details: updateError.message }, 500)
  }

  await admin.from('zones').update({ is_active: false, updated_at: now }).eq('user_id', post.user_id)
  await admin.from('region_groups').update({ is_active: false, updated_at: now }).eq('creator_id', post.user_id)
  await admin.from('admin_bans').update({ is_active: false }).eq('target_user_id', post.user_id).eq('is_active', true)
  await admin.from('community_posts').update({ is_visible: false }).eq('id', postId)

  const banRows = [
    {
      target_user_id: post.user_id,
      target_kind: 'account',
      target_value: post.user_id,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    },
  ]

  if (email) {
    banRows.push({
      target_user_id: post.user_id,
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
      target_user_id: post.user_id,
      target_kind: 'google',
      target_value: email ? String(email).toLowerCase() : post.user_id,
      reason,
      banned_by: actorProfile.id,
      banned_until: bannedUntil,
      is_active: true,
    })
  }

  if (targetProfile.is_guest) {
    banRows.push({
      target_user_id: post.user_id,
      target_kind: 'guest',
      target_value: post.user_id,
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
    const { error: authBanError } = await admin.auth.admin.updateUserById(post.user_id, {
      ban_duration: authBanDurationFromUntil(bannedUntil),
    } as never)
    if (authBanError) authBanWarning = authBanError.message
  } catch (err) {
    authBanWarning = err instanceof Error ? err.message : 'auth_ban_failed'
  }

  await admin.from('admin_actions').insert({
    actor_id: actorProfile.id,
    target_user_id: post.user_id,
    action: 'ban_user_from_community_post',
    reason,
    metadata: {
      post_id: postId,
      city: post.city,
      target_role: targetProfile.role,
      is_guest: Boolean(targetProfile.is_guest),
      email_present: Boolean(email),
      google_present: hasGoogle,
      auth_ban_warning: authBanWarning || null,
    },
  })

  return jsonResponse({
    ok: true,
    postId,
    targetUserId: post.user_id,
    bannedUntil,
    authBanWarning: authBanWarning || null,
  })
})
