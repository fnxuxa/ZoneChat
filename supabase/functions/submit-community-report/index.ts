import { createClient } from 'npm:@supabase/supabase-js@2'
import { getUserFromAuthApi } from '../_shared/auth.ts'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'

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

  const { user, error: authError } = await getUserFromAuthApi(supabaseUrl, anonKey, authHeader)
  if (authError || !user) {
    console.error('submit community report auth error:', authError)
    return jsonResponse({ error: 'unauthorized' }, 401)
  }

  const admin = createClient(supabaseUrl, serviceRoleKey)
  const body = await req.json().catch(() => ({}))
  const postId = String(body.postId || '').trim()

  if (!postId) return jsonResponse({ error: 'missing_post_id' }, 400)

  const { data: post, error: postError } = await admin
    .from('community_posts')
    .select('id, user_id, is_visible')
    .eq('id', postId)
    .single()

  if (postError || !post) {
    console.error('submit community report load post error:', postError)
    return jsonResponse({ error: 'post_not_found' }, 404)
  }

  if (post.user_id && post.user_id === user.id) {
    return jsonResponse({ error: 'cannot_report_own_post' }, 400)
  }

  const { error: insertError } = await admin
    .from('community_reports')
    .insert({
      post_id: postId,
      user_id: user.id,
    })

  if (insertError) {
    if (insertError.code === '23505') {
      return jsonResponse({ ok: true, alreadyReported: true, postId })
    }
    console.error('submit community report insert error:', insertError)
    return jsonResponse({ error: 'community_report_insert_failed', details: insertError.message }, 500)
  }

  return jsonResponse({ ok: true, alreadyReported: false, postId })
})
