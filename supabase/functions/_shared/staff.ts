import { createClient } from 'npm:@supabase/supabase-js@2'
import { jsonResponse } from './cors.ts'

const STAFF_ROLES = ['staff', 'admin', 'owner']

export async function requireStaff(req: Request) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const authHeader = req.headers.get('Authorization') || ''

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return { response: jsonResponse({ error: 'missing_supabase_env' }, 500) }
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })
  const admin = createClient(supabaseUrl, serviceRoleKey)

  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) {
    return { response: jsonResponse({ error: 'unauthorized' }, 401) }
  }

  const { data: actorProfile, error: profileError } = await admin
    .from('profiles')
    .select('id, username, role, is_banned')
    .eq('id', userData.user.id)
    .single()

  if (profileError || !actorProfile || actorProfile.is_banned || !STAFF_ROLES.includes(actorProfile.role)) {
    return { response: jsonResponse({ error: 'forbidden' }, 403) }
  }

  return { admin, actor: userData.user, actorProfile }
}

export function permanentAuthBanDuration() {
  return '876000h'
}

export function authBanDurationFromUntil(bannedUntil: string | null) {
  if (!bannedUntil) return permanentAuthBanDuration()
  const untilMs = new Date(bannedUntil).getTime()
  if (!Number.isFinite(untilMs)) return permanentAuthBanDuration()
  const seconds = Math.max(60, Math.ceil((untilMs - Date.now()) / 1000))
  return `${seconds}s`
}
