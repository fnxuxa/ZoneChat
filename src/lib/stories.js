import { supabase } from './supabaseClient'

const SYSTEM_MESSAGE_TYPES = new Set(['system', 'adult_request', 'adult_response'])

function normalizeAvatarStoragePath(value) {
  if (!value) return null
  if (value.startsWith('avatars/')) return value
  const storageMarker = '/storage/v1/object/'
  const storageIndex = value.indexOf(storageMarker)
  if (storageIndex >= 0) {
    const rest = value.slice(storageIndex + storageMarker.length)
    const mediaMarker = '/media/'
    const mediaIndex = rest.indexOf(mediaMarker)
    if (mediaIndex >= 0) return rest.slice(mediaIndex + mediaMarker.length) || null
  }
  return value
}

export async function getSignedStoryUrl(storagePath, ttl = 3600) {
  if (!storagePath) return null
  const { data, error } = await supabase.storage.from('media').createSignedUrl(storagePath, ttl)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

export async function resolveAvatarUrl(value) {
  if (!value) return null
  const normalized = normalizeAvatarStoragePath(value)
  if (!normalized?.startsWith('avatars/')) return normalized
  return getSignedStoryUrl(normalized)
}

function groupAudienceRows(rows, profileMap) {
  return rows.map((row) => ({
    ...row,
    profile: profileMap[row.viewer_id] || null,
  }))
}

async function enrichProfiles(profileRows) {
  const resolvedProfiles = await Promise.all((profileRows || []).map(async (item) => ({
    ...item,
    avatar_signed_url: await resolveAvatarUrl(item.avatar_url),
  })))
  return Object.fromEntries(resolvedProfiles.map((item) => [item.id, item]))
}

export async function loadVisibleStoriesForOwners(viewerId, ownerIds) {
  const uniqueOwnerIds = [...new Set((ownerIds || []).filter(Boolean).filter((id) => id !== viewerId))]
  if (!viewerId || uniqueOwnerIds.length === 0) return {}

  const [blockedByMeResult, blockedMeResult, hiddenResult] = await Promise.all([
    supabase.from('blocks').select('blocked_id').eq('blocker_id', viewerId).in('blocked_id', uniqueOwnerIds),
    supabase.from('blocks').select('blocker_id').eq('blocked_id', viewerId).in('blocker_id', uniqueOwnerIds),
    supabase.from('story_hides').select('owner_id').eq('viewer_id', viewerId).in('owner_id', uniqueOwnerIds),
  ])

  const blockedIds = new Set([
    ...((blockedByMeResult.data || []).map((row) => row.blocked_id)),
    ...((blockedMeResult.data || []).map((row) => row.blocker_id)),
    ...((hiddenResult.data || []).map((row) => row.owner_id)),
  ])

  const filteredOwnerIds = uniqueOwnerIds.filter((id) => !blockedIds.has(id))
  if (filteredOwnerIds.length === 0) return {}

  const { data: conversations, error: convError } = await supabase
    .from('conversations')
    .select('id, user_a, user_b')
    .or(`and(user_a.eq.${viewerId},user_b.in.(${filteredOwnerIds.join(',')})),and(user_b.eq.${viewerId},user_a.in.(${filteredOwnerIds.join(',')}))`)

  if (convError || !(conversations || []).length) return {}

  const conversationIds = conversations.map((item) => item.id)
  const { data: messages } = await supabase
    .from('messages')
    .select('conversation_id, sender_id, type')
    .in('conversation_id', conversationIds)

  const sendersByConversation = {}
  ;(messages || []).forEach((msg) => {
    if (SYSTEM_MESSAGE_TYPES.has(msg.type)) return
    if (!sendersByConversation[msg.conversation_id]) sendersByConversation[msg.conversation_id] = new Set()
    sendersByConversation[msg.conversation_id].add(msg.sender_id)
  })

  const eligibleOwnerIds = conversations
    .map((conv) => {
      const otherId = conv.user_a === viewerId ? conv.user_b : conv.user_a
      const senders = sendersByConversation[conv.id]
      if (!senders?.has(viewerId) || !senders?.has(otherId)) return null
      return otherId
    })
    .filter(Boolean)

  if (!eligibleOwnerIds.length) return {}

  const nowIso = new Date().toISOString()
  const [storiesResult, profilesResult] = await Promise.all([
    supabase
      .from('stories')
      .select('id, user_id, caption, media_path, adult_blur, created_at, expires_at, is_visible')
      .eq('is_visible', true)
      .gt('expires_at', nowIso)
      .in('user_id', eligibleOwnerIds)
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('id, username, avatar_color, avatar_url')
      .in('id', eligibleOwnerIds),
  ])

  if (storiesResult.error || !(storiesResult.data || []).length) return {}

  const storyIds = (storiesResult.data || []).map((story) => story.id)
  const { data: viewsData } = await supabase
    .from('story_views')
    .select('story_id, liked, viewed_at')
    .eq('viewer_id', viewerId)
    .in('story_id', storyIds)

  const viewMap = Object.fromEntries((viewsData || []).map((row) => [row.story_id, row]))
  const profileMap = await enrichProfiles(profilesResult.data || [])
  const grouped = {}

  for (const story of storiesResult.data || []) {
    const signedUrl = await getSignedStoryUrl(story.media_path)
    if (!signedUrl) continue
    const viewRow = viewMap[story.id]
    const item = {
      ...story,
      signed_url: signedUrl,
      profile: profileMap[story.user_id] || null,
      has_viewed: Boolean(viewRow),
      liked: Boolean(viewRow?.liked),
      viewed_at: viewRow?.viewed_at || null,
    }
    if (!grouped[story.user_id]) {
      grouped[story.user_id] = {
        owner_id: story.user_id,
        profile: profileMap[story.user_id] || null,
        has_unseen: false,
        items: [],
      }
    }
    grouped[story.user_id].items.push(item)
    if (!item.has_viewed) grouped[story.user_id].has_unseen = true
  }

  Object.values(grouped).forEach((group) => {
    group.items.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
  })

  return grouped
}

export async function markStoryViewed(storyId, viewerId) {
  if (!storyId || !viewerId) return
  await supabase.from('story_views').upsert({
    story_id: storyId,
    viewer_id: viewerId,
    viewed_at: new Date().toISOString(),
  }, { onConflict: 'story_id,viewer_id' })
}

export async function toggleStoryLike(storyId, viewerId, currentlyLiked = false) {
  if (!storyId || !viewerId) return currentlyLiked
  const { error } = await supabase.from('story_views').upsert({
    story_id: storyId,
    viewer_id: viewerId,
    viewed_at: new Date().toISOString(),
    liked: !currentlyLiked,
  }, { onConflict: 'story_id,viewer_id' })
  if (error) throw error
  return !currentlyLiked
}

export async function hideStoryOwner(viewerId, ownerId) {
  if (!viewerId || !ownerId) return
  const { error } = await supabase.from('story_hides').upsert({
    viewer_id: viewerId,
    owner_id: ownerId,
  }, { onConflict: 'viewer_id,owner_id' })
  if (error) throw error
}

export async function loadOwnActiveStories(ownerId) {
  if (!ownerId) return { owner_id: ownerId, items: [], profile: null, has_unseen: false }
  const nowIso = new Date().toISOString()
  const [{ data: stories, error }, { data: profileRows }] = await Promise.all([
    supabase
      .from('stories')
      .select('id, user_id, caption, media_path, adult_blur, created_at, expires_at, is_visible')
      .eq('user_id', ownerId)
      .eq('is_visible', true)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: true }),
    supabase
      .from('profiles')
      .select('id, username, avatar_color, avatar_url')
      .eq('id', ownerId)
      .limit(1),
  ])

  if (error || !(stories || []).length) {
    const profileMap = await enrichProfiles(profileRows || [])
    return {
      owner_id: ownerId,
      profile: profileMap[ownerId] || null,
      has_unseen: false,
      items: [],
    }
  }

  const profileMap = await enrichProfiles(profileRows || [])
  const items = await Promise.all((stories || []).map(async (story) => ({
    ...story,
    signed_url: await getSignedStoryUrl(story.media_path),
    profile: profileMap[ownerId] || null,
    has_viewed: false,
    liked: false,
    viewed_at: null,
  })))

  return {
    owner_id: ownerId,
    profile: profileMap[ownerId] || null,
    has_unseen: false,
    items: items.filter((item) => item.signed_url),
  }
}

export async function loadStoryAudienceMap(storyIds) {
  const ids = [...new Set((storyIds || []).filter(Boolean))]
  if (!ids.length) return {}

  const { data, error } = await supabase
    .from('story_views')
    .select('story_id, viewer_id, liked, viewed_at')
    .in('story_id', ids)
    .order('liked', { ascending: false })
    .order('viewed_at', { ascending: false })

  if (error || !(data || []).length) return {}

  const viewerIds = [...new Set(data.map((row) => row.viewer_id).filter(Boolean))]
  const { data: profileRows } = await supabase
    .from('profiles')
    .select('id, username, avatar_color, avatar_url')
    .in('id', viewerIds)

  const profileMap = await enrichProfiles(profileRows || [])
  const grouped = {}

  for (const row of data) {
    if (!grouped[row.story_id]) grouped[row.story_id] = []
    grouped[row.story_id].push({
      ...row,
      profile: profileMap[row.viewer_id] || null,
    })
  }

  return grouped
}

export async function loadStoryAudience(storyId) {
  const map = await loadStoryAudienceMap([storyId])
  return map[storyId] || []
}

export function getFirstUnseenStoryIndex(storyGroup) {
  if (!storyGroup?.items?.length) return 0
  const unseenIndex = storyGroup.items.findIndex((item) => !item.has_viewed)
  return unseenIndex >= 0 ? unseenIndex : 0
}

export function applyViewedToStoryGroup(storyGroup, storyId, patch = {}) {
  if (!storyGroup?.items?.length) return storyGroup
  return {
    ...storyGroup,
    has_unseen: storyGroup.items.some((item) => item.id !== storyId && !item.has_viewed),
    items: storyGroup.items.map((item) => (
      item.id === storyId
        ? { ...item, has_viewed: true, viewed_at: new Date().toISOString(), ...patch }
        : item
    )),
  }
}

export function applyLikeToStoryGroup(storyGroup, storyId, liked) {
  if (!storyGroup?.items?.length) return storyGroup
  return {
    ...storyGroup,
    items: storyGroup.items.map((item) => (
      item.id === storyId
        ? { ...item, liked, has_viewed: true, viewed_at: new Date().toISOString() }
        : item
    )),
  }
}

export function groupAudienceRowsForStory(rows) {
  return rows.map((row) => ({
    ...row,
    profile: row.profile || null,
  }))
}
