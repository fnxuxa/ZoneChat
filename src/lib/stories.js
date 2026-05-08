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

  const newestByOwner = new Map()
  ;(storiesResult.data || []).forEach((story) => {
    if (!newestByOwner.has(story.user_id)) newestByOwner.set(story.user_id, story)
  })

  const storyIds = [...newestByOwner.values()].map((story) => story.id)
  const { data: viewsData } = await supabase
    .from('story_views')
    .select('story_id, liked, viewed_at')
    .eq('viewer_id', viewerId)
    .in('story_id', storyIds)

  const viewMap = Object.fromEntries((viewsData || []).map((row) => [row.story_id, row]))
  const resolvedProfiles = await Promise.all((profilesResult.data || []).map(async (item) => ({
    ...item,
    avatar_signed_url: await resolveAvatarUrl(item.avatar_url),
  })))
  const profileMap = Object.fromEntries(resolvedProfiles.map((item) => [item.id, item]))

  const entries = await Promise.all([...newestByOwner.entries()].map(async ([ownerId, story]) => [
    ownerId,
    {
      ...story,
      signed_url: await getSignedStoryUrl(story.media_path),
      profile: profileMap[ownerId] || null,
      has_viewed: Boolean(viewMap[story.id]),
      liked: Boolean(viewMap[story.id]?.liked),
      viewed_at: viewMap[story.id]?.viewed_at || null,
    },
  ]))

  return Object.fromEntries(entries.filter(([, story]) => story.signed_url))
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

export async function loadOwnActiveStory(ownerId) {
  if (!ownerId) return null
  const nowIso = new Date().toISOString()
  const { data, error } = await supabase
    .from('stories')
    .select('id, user_id, caption, media_path, adult_blur, created_at, expires_at, is_visible')
    .eq('user_id', ownerId)
    .eq('is_visible', true)
    .gt('expires_at', nowIso)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error || !data) return null
  return {
    ...data,
    signed_url: await getSignedStoryUrl(data.media_path),
  }
}

export async function loadStoryAudience(storyId) {
  if (!storyId) return []
  const { data, error } = await supabase
    .from('story_views')
    .select('viewer_id, liked, viewed_at')
    .eq('story_id', storyId)
    .order('liked', { ascending: false })
    .order('viewed_at', { ascending: false })

  if (error || !(data || []).length) return []

  const viewerIds = [...new Set(data.map((row) => row.viewer_id).filter(Boolean))]
  const { data: profileRows } = await supabase
    .from('profiles')
    .select('id, username, avatar_color, avatar_url')
    .in('id', viewerIds)

  const resolvedProfiles = await Promise.all((profileRows || []).map(async (item) => ({
    ...item,
    avatar_signed_url: await resolveAvatarUrl(item.avatar_url),
  })))
  const profileMap = Object.fromEntries(resolvedProfiles.map((item) => [item.id, item]))

  return data.map((row) => ({
    ...row,
    profile: profileMap[row.viewer_id] || null,
  }))
}
