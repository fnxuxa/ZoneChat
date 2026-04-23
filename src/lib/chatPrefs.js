const CHAT_PREFS_EVENT = 'zonechat-chat-prefs'

function canUseStorage() {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

function readJson(key, fallback) {
  if (!canUseStorage()) return fallback
  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key, value) {
  if (!canUseStorage()) return
  window.localStorage.setItem(key, JSON.stringify(value))
  window.dispatchEvent(new CustomEvent(CHAT_PREFS_EVENT))
}

function userKey(prefix, profileId) {
  return `zonechat:${prefix}:${profileId}`
}

export function getChatPrefsEventName() {
  return CHAT_PREFS_EVENT
}

export function getNotificationPrefs(profile) {
  if (!profile?.id) {
    return { inAppEnabled: true, browserEnabled: false, mode: 'all' }
  }

  const fallback = {
    inAppEnabled: true,
    browserEnabled: typeof Notification !== 'undefined' && Notification.permission === 'granted',
    mode: profile.gender === 'female' ? 'focused' : 'all',
  }

  const stored = readJson(userKey('notify', profile.id), fallback)
  return { ...fallback, ...stored }
}

export function saveNotificationPrefs(profileId, prefs) {
  if (!profileId) return
  writeJson(userKey('notify', profileId), prefs)
}

export function getFavoriteConversationIds(profileId) {
  return readJson(userKey('favorites', profileId), [])
}

export function isConversationFavorited(profileId, targetId) {
  return getFavoriteConversationIds(profileId).includes(targetId)
}

export function setConversationFavorited(profileId, targetId, value) {
  if (!profileId || !targetId) return
  const set = new Set(getFavoriteConversationIds(profileId))
  if (value) set.add(targetId)
  else set.delete(targetId)
  writeJson(userKey('favorites', profileId), Array.from(set))
}

export function getMutedConversationIds(profileId) {
  return readJson(userKey('muted', profileId), [])
}

export function isConversationMuted(profileId, targetId) {
  return getMutedConversationIds(profileId).includes(targetId)
}

export function setConversationMuted(profileId, targetId, value) {
  if (!profileId || !targetId) return
  const set = new Set(getMutedConversationIds(profileId))
  if (value) set.add(targetId)
  else set.delete(targetId)
  writeJson(userKey('muted', profileId), Array.from(set))
}

export function getEngagedConversationIds(profileId) {
  return readJson(userKey('engaged', profileId), [])
}

export function isConversationEngaged(profileId, targetId) {
  return getEngagedConversationIds(profileId).includes(targetId)
}

export function markConversationEngaged(profileId, targetId) {
  if (!profileId || !targetId) return
  const set = new Set(getEngagedConversationIds(profileId))
  set.add(targetId)
  writeJson(userKey('engaged', profileId), Array.from(set))
}

export function isConversationMediaRevealed(profileId, targetId) {
  const map = readJson(userKey('media-reveal', profileId), {})
  return Boolean(map[targetId])
}

export function setConversationMediaRevealed(profileId, targetId, value) {
  if (!profileId || !targetId) return
  const map = readJson(userKey('media-reveal', profileId), {})
  map[targetId] = value
  writeJson(userKey('media-reveal', profileId), map)
}
