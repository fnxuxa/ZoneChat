import { corsHeaders, jsonResponse } from '../_shared/cors.ts'
import { requireStaff } from '../_shared/staff.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return jsonResponse({ error: 'method_not_allowed' }, 405)

  const staff = await requireStaff(req)
  if ('response' in staff) return staff.response
  const { admin } = staff

  const { data: posts, error: postsError } = await admin
    .from('community_posts')
    .select('id, user_id, content, city, likes, created_at, image_url, is_visible')
    .order('created_at', { ascending: false })
    .limit(50)

  if (postsError) {
    console.error('admin list community posts load error:', postsError)
    return jsonResponse({ error: 'community_posts_load_failed', details: postsError.message }, 500)
  }

  const postIds = (posts || []).map((post) => post.id)
  let countsByPostId: Record<string, number> = {}

  if (postIds.length) {
    const { data: reports, error: reportsError } = await admin
      .from('community_reports')
      .select('post_id')
      .in('post_id', postIds)

    if (reportsError) {
      console.error('admin list community posts reports error:', reportsError)
      return jsonResponse({ error: 'community_reports_load_failed', details: reportsError.message }, 500)
    }

    countsByPostId = (reports || []).reduce((acc, item) => {
      const key = String(item.post_id || '')
      if (!key) return acc
      acc[key] = (acc[key] || 0) + 1
      return acc
    }, {} as Record<string, number>)
  }

  return jsonResponse({
    ok: true,
    posts: (posts || []).map((post) => ({
      ...post,
      report_count: countsByPostId[post.id] || 0,
    })),
  })
})
