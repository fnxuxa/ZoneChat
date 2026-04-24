import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, jsonResponse } from '../_shared/cors.ts'

type NudityResult = Record<string, number>

function getRiskSnapshot(nudity: NudityResult) {
  const entries = Object.entries(nudity || {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => b[1] - a[1])

  const topScore = entries[0]?.[1] ?? 0
  const summary = entries.slice(0, 3)
    .map(([key, value]) => `${key.replaceAll('_', ' ')} ${Math.round(value * 100)}%`)
    .join(' · ')

  return { topScore, summary: summary || 'Sem sinalização relevante' }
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

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const admin = createClient(supabaseUrl, serviceRoleKey)

  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return jsonResponse({ error: 'unauthorized' }, 401)

  const body = await req.json().catch(() => ({}))
  const photoId = String(body.photoId || '').trim()
  if (!photoId) return jsonResponse({ error: 'missing_photo_id' }, 400)

  const { data: photo, error: photoError } = await admin
    .from('profile_photos')
    .select('*')
    .eq('id', photoId)
    .single()

  if (photoError || !photo) return jsonResponse({ error: 'photo_not_found' }, 404)
  if (photo.user_id !== userData.user.id) return jsonResponse({ error: 'forbidden' }, 403)

  const sightengineUser = Deno.env.get('SIGHTENGINE_API_USER')
  const sightengineSecret = Deno.env.get('SIGHTENGINE_API_SECRET')

  if (!sightengineUser || !sightengineSecret) {
    await admin
      .from('profile_photos')
      .update({
        status: 'review',
        review_required: true,
        moderation_provider: 'sightengine',
        moderation_summary: 'Automação indisponível; revisão manual necessária',
        review_reason: 'Credenciais de moderação não configuradas',
        moderation_raw: {},
      })
      .eq('id', photoId)

    return jsonResponse({ ok: true, status: 'review', reason: 'provider_not_configured' })
  }

  const { data: signedData, error: signedError } = await admin.storage
    .from('media')
    .createSignedUrl(photo.storage_path, 3600)

  if (signedError || !signedData?.signedUrl) {
    return jsonResponse({ error: 'signed_url_failed', details: signedError?.message || 'missing_signed_url' }, 500)
  }

  const form = new URLSearchParams()
  form.set('models', 'nudity-2.1')
  form.set('api_user', sightengineUser)
  form.set('api_secret', sightengineSecret)
  form.set('url', signedData.signedUrl)

  const moderationResponse = await fetch('https://api.sightengine.com/1.0/check.json', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  })

  if (!moderationResponse.ok) {
    const text = await moderationResponse.text().catch(() => '')
    await admin
      .from('profile_photos')
      .update({
        status: 'review',
        review_required: true,
        moderation_provider: 'sightengine',
        moderation_summary: 'Falha na análise automática; revisão manual necessária',
        review_reason: `Erro do provedor: ${text || moderationResponse.status}`,
      })
      .eq('id', photoId)

    return jsonResponse({ error: 'provider_error', details: text || moderationResponse.statusText }, 502)
  }

  const moderationJson = await moderationResponse.json()
  const nudity = (moderationJson?.nudity || {}) as NudityResult
  const { topScore, summary } = getRiskSnapshot(nudity)

  let nextStatus: 'approved' | 'review' | 'rejected' = 'approved'
  let reviewRequired = false
  let reviewReason = null

  if (topScore >= 0.75) {
    nextStatus = 'rejected'
    reviewRequired = true
    reviewReason = 'Risco alto detectado automaticamente; manter na fila do staff'
  } else if (topScore >= 0.25) {
    nextStatus = 'review'
    reviewRequired = true
    reviewReason = 'Risco médio detectado automaticamente; revisão manual necessária'
  }

  const { error: updateError } = await admin
    .from('profile_photos')
    .update({
      status: nextStatus,
      review_required: reviewRequired,
      moderation_provider: 'sightengine',
      moderation_score: topScore,
      moderation_summary: summary,
      moderation_raw: moderationJson,
      review_reason: reviewReason,
    })
    .eq('id', photoId)

  if (updateError) {
    return jsonResponse({ error: 'photo_update_failed', details: updateError.message }, 500)
  }

  return jsonResponse({
    ok: true,
    status: nextStatus,
    reviewRequired,
    moderationScore: topScore,
    moderationSummary: summary,
  })
})
