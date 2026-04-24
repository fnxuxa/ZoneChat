export type AuthUser = {
  id: string
  email?: string | null
}

export async function getUserFromAuthApi(
  supabaseUrl: string,
  anonKey: string,
  authHeader: string,
): Promise<{ user: AuthUser | null; error: string | null }> {
  if (!authHeader) return { user: null, error: 'missing_authorization_header' }

  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: anonKey,
        Authorization: authHeader,
      },
    })

    if (!response.ok) {
      const payload = await response.text().catch(() => '')
      return {
        user: null,
        error: payload || `auth_api_error_${response.status}`,
      }
    }

    const user = await response.json()
    if (!user?.id) return { user: null, error: 'missing_user_id' }
    return { user, error: null }
  } catch (err) {
    return {
      user: null,
      error: err instanceof Error ? err.message : 'auth_api_request_failed',
    }
  }
}
