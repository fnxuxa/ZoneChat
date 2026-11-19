import { supabase } from './supabaseClient'

export const ADULT_INTENT_KEY = 'zonechat_intent'

export const GENDER_OPTIONS = [
  { value: 'female', label: 'Mulher' },
  { value: 'male', label: 'Homem' },
  { value: 'other', label: 'Outro' },
]

export const SEEKING_OPTIONS = [
  { value: 'female', label: 'Mulheres' },
  { value: 'male', label: 'Homens' },
  { value: 'all', label: 'Todos' },
]

const AVATAR_COLORS = ['#6c63ff', '#00d4aa', '#ff6b6b', '#ffa94d', '#74c0fc', '#f06595', '#a9e34b', '#da77f2']

export function ageFromBirthdate(value) {
  if (!value) return null
  const birth = new Date(`${value}T12:00:00`)
  if (Number.isNaN(birth.getTime())) return null
  const now = new Date()
  let age = now.getFullYear() - birth.getFullYear()
  const m = now.getMonth() - birth.getMonth()
  if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) age -= 1
  return age
}

// Aceita "dd/mm/aaaa" (digitado no celular) e devolve "aaaa-mm-dd".
export function parseBirthdateInput(raw) {
  const digits = String(raw || '').replace(/\D/g, '')
  if (digits.length !== 8) return null
  const day = Number(digits.slice(0, 2))
  const month = Number(digits.slice(2, 4))
  const year = Number(digits.slice(4, 8))
  if (!day || !month || month > 12 || day > 31 || year < 1920) return null
  const date = new Date(year, month - 1, day)
  if (date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function maskBirthdateInput(raw) {
  const d = String(raw || '').replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

function randomUsername(gender) {
  const base = gender === 'female' ? 'gata' : gender === 'male' ? 'anon' : 'zona'
  return `${base}_${Math.floor(1000 + Math.random() * 9000)}`
}

export function rememberAdultIntent() {
  try { window.localStorage.setItem(ADULT_INTENT_KEY, 'adult') } catch { /* ignore */ }
}

export function consumeAdultIntent() {
  try {
    const value = window.localStorage.getItem(ADULT_INTENT_KEY)
    window.localStorage.removeItem(ADULT_INTENT_KEY)
    return value === 'adult'
  } catch {
    return false
  }
}

// Liga o +18 para um perfil que ja existe.
export async function enableAdultForProfile(profileId, { birthdate, gender, seeking }) {
  const patch = { birthdate, seeking, adult_enabled: true, age_confirmed: true, last_active_at: new Date().toISOString() }
  if (gender) patch.gender = gender
  const { data, error } = await supabase.from('profiles').update(patch).eq('id', profileId).select('*').single()
  if (error) throw error
  return data
}

// Entrada em 1 toque: login anonimo + perfil completo + +18 ligado.
export async function quickAdultSignup({ birthdate, gender, seeking }) {
  let { data: sessionData } = await supabase.auth.getSession()
  if (!sessionData?.session) {
    const { error } = await supabase.auth.signInAnonymously()
    if (error) throw error
    ;({ data: sessionData } = await supabase.auth.getSession())
  }
  const user = sessionData?.session?.user
  if (!user) throw new Error('Não foi possível entrar agora')

  const { data: existing } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle()
  if (existing) return enableAdultForProfile(user.id, { birthdate, gender, seeking })

  let lastError = null
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { error } = await supabase.from('profiles').insert({
      id: user.id,
      username: randomUsername(gender),
      gender,
      birthdate,
      seeking,
      adult_enabled: true,
      age_confirmed: true,
      is_guest: user.is_anonymous ?? true,
      avatar_color: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
      last_active_at: new Date().toISOString(),
    })
    if (!error) {
      const { data } = await supabase.from('profiles').select('*').eq('id', user.id).single()
      return data
    }
    lastError = error
    if (error.code !== '23505') break
  }
  throw lastError || new Error('Não foi possível criar o perfil')
}

export function adultErrorMessage(err) {
  const message = String(err?.message || '')
  if (message.includes('underage')) return 'O ZoneChat é só para maiores de 18 anos.'
  if (message.includes('invalid_birthdate')) return 'Data de nascimento inválida.'
  if (message.includes('adult_requires_birthdate')) return 'Informe sua data de nascimento.'
  return message || 'Não foi possível entrar agora.'
}
