export function getClientIp(req: Request) {
  const candidates = [
    req.headers.get('cf-connecting-ip'),
    req.headers.get('x-real-ip'),
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim(),
    req.headers.get('fly-client-ip'),
  ].filter(Boolean)

  return candidates[0] || null
}

function getHashSecret() {
  return (
    Deno.env.get('BAN_HASH_SECRET') ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    'zonechat-fallback-secret'
  )
}

async function sha256Hex(value: string) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function hashFingerprint(value: string | null) {
  if (!value) return null
  return sha256Hex(`${getHashSecret()}:${value}`)
}

