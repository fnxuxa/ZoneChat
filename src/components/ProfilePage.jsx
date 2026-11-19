import { useEffect, useMemo, useRef, useState } from 'react'
import { compressImageFile, AVATAR_COMPRESS } from '../lib/imageCompress'
import { motion } from 'framer-motion'
import {
  Camera,
  Check,
  Bell,
  BellOff,
  Shield,
  Crown,
  Eye,
  MessageCircle,
  Sparkles,
  ImagePlus,
  Trash2,
  Clock3,
  Plus,
  Heart,
  BadgeCheck,
  Rocket,
} from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { getCachedSignedUrl } from '../lib/polling'
import PremiumPassModal from './PremiumPassModal.jsx'
import ProfileBoostModal from './ProfileBoostModal.jsx'
import ShareZoneButton from './ShareZoneButton.jsx'
import CityPrivacyCard from './CityPrivacyCard.jsx'
import StoryViewer from './StoryViewer.jsx'
import { isPushSupported } from '../lib/pushNotifications'
import {
  loadOwnActiveStories,
  loadStoryAudienceMap,
  resolveAvatarUrl as resolveStoryAvatarUrl,
} from '../lib/stories'

const AVATAR_COLORS = [
  '#6c63ff', '#00d4aa', '#ff6b6b', '#ffa94d',
  '#74c0fc', '#f06595', '#a9e34b', '#da77f2',
]

const MAX_PROFILE_PHOTOS = 4
const ACCEPTED_PROFILE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const STORY_ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

function hasPremiumProfile(record) {
  return Boolean(
    record?.is_premium ||
    record?.plan === 'premium' ||
    record?.plan === 'premium_pass' ||
    record?.subscription_tier === 'premium' ||
    (record?.premium_until && new Date(record.premium_until).getTime() > Date.now())
  )
}

function formatVisitorTime(iso) {
  if (!iso) return 'agora'
  const delta = Date.now() - new Date(iso).getTime()
  const minutes = Math.max(1, Math.round(delta / 60000))
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  return `${days}d`
}

function photoStatusMeta(status) {
  switch (status) {
    case 'approved':
      return { label: 'aprovada', tone: '#00d4aa', bg: 'rgba(0,212,170,0.12)' }
    case 'review':
      return { label: 'em análise profunda', tone: '#ffd166', bg: 'rgba(255,209,102,0.12)' }
    case 'rejected':
      return { label: 'rejeitada', tone: '#ff6b6b', bg: 'rgba(255,107,107,0.12)' }
    default:
      return { label: 'pendente', tone: '#74c0fc', bg: 'rgba(116,192,252,0.12)' }
  }
}

function getSignedProfilePhotoUrl(storagePath) {
  return getCachedSignedUrl(supabase, 'media', storagePath)
}

function normalizeAvatarStoragePath(value) {
  if (!value) return null
  if (value.startsWith('avatars/')) return value
  const storageMarker = '/storage/v1/object/'
  const storageIndex = value.indexOf(storageMarker)
  if (storageIndex >= 0) {
    const rest = value.slice(storageIndex + storageMarker.length)
    const mediaMarker = '/media/'
    const mediaIndex = rest.indexOf(mediaMarker)
    if (mediaIndex >= 0) {
      const path = rest.slice(mediaIndex + mediaMarker.length)
      return path || null
    }
  }
  return value
}

function sanitizeStoryFileName(name) {
  const safe = String(name || 'story')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return safe || 'story'
}

async function resolveAvatarUrl(value) {
  if (!value) return null
  const normalized = normalizeAvatarStoragePath(value)
  if (!normalized?.startsWith('avatars/')) return normalized
  return getSignedProfilePhotoUrl(normalized)
}

export default function ProfilePage({
  profile,
  setProfile,
  notificationPrefs,
  onUpdateNotificationPrefs,
  onLogout,
  onOpenChat,
  myZone,
  tutorialHighlightIdentity = false,
  tutorialHighlightPhotos = false,
}) {
  const [username, setUsername] = useState(profile.username || '')
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color || '#6c63ff')
  const [isEditingProfile, setIsEditingProfile] = useState(false)
  const [avatarStoragePath, setAvatarStoragePath] = useState(normalizeAvatarStoragePath(profile.avatar_url || null))
  const [avatarUrl, setAvatarUrl] = useState(null)
  const [bio, setBio] = useState(profile.bio || '')
  const [age, setAge] = useState(profile.age ? String(profile.age) : '')
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [uploadingSlot, setUploadingSlot] = useState(null)
  const [saving, setSaving] = useState(false)
  const [savingProfileIdentity, setSavingProfileIdentity] = useState(false)
  const [askingPermission, setAskingPermission] = useState(false)
  const [profileVisitors, setProfileVisitors] = useState([])
  const [loadingVisitors, setLoadingVisitors] = useState(false)
  const [profilePhotos, setProfilePhotos] = useState([])
  const [loadingPhotos, setLoadingPhotos] = useState(false)
  const [verificationRequest, setVerificationRequest] = useState(null)
  const [loadingVerification, setLoadingVerification] = useState(false)
  const [uploadingVerification, setUploadingVerification] = useState(false)
  const [showPremiumModal, setShowPremiumModal] = useState(false)
  const [showBoostModal, setShowBoostModal] = useState(false)
  const [activeStoryGroup, setActiveStoryGroup] = useState(null)
  const [storyAudienceById, setStoryAudienceById] = useState({})
  const [loadingStory, setLoadingStory] = useState(false)
  const [storyComposerOpen, setStoryComposerOpen] = useState(false)
  const [storyCaption, setStoryCaption] = useState('')
  const [storyAdultBlur, setStoryAdultBlur] = useState(false)
  const [storyFile, setStoryFile] = useState(null)
  const [storyPreview, setStoryPreview] = useState('')
  const [submittingStory, setSubmittingStory] = useState(false)
  const [showStoryViewer, setShowStoryViewer] = useState(false)
  const [storyViewerIndex, setStoryViewerIndex] = useState(0)
  const avatarInputRef = useRef(null)
  const galleryInputRefs = useRef({})
  const storyInputRef = useRef(null)

  const initials = username?.slice(0, 2).toUpperCase() || '??'
  const genderLabel = profile.gender === 'male' ? 'Homem' : profile.gender === 'female' ? 'Mulher' : 'Não informado'
  const browserPermission = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  const premiumProfile = hasPremiumProfile(profile)
  const premiumUntilLabel = profile?.premium_until
    ? new Date(profile.premium_until).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : null
  const boostActive = Boolean(profile?.boost_until && new Date(profile.boost_until).getTime() > Date.now())
  const [boostStats, setBoostStats] = useState(null)

  // Resultado do boost: visitas vindas da faixa "Em destaque" nas ultimas 24h.
  useEffect(() => {
    if (!profile?.id) return undefined
    let cancelled = false
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
    const countBy = (source) => supabase
      .from('profile_visits')
      .select('id', { count: 'exact', head: true })
      .eq('viewed_id', profile.id)
      .eq('source', source)
      .gt('created_at', since)
    Promise.all([countBy('boost_strip'), countBy('boost_chat')])
      .then(([views, chats]) => {
        if (!cancelled) setBoostStats({ views: views.count || 0, chats: chats.count || 0 })
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [profile?.id])
  const boostUntilLabel = boostActive
    ? new Date(profile.boost_until).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    : null
  const activeStoryCount = activeStoryGroup?.items?.length || 0

  const photoSlots = useMemo(() => {
    const byPosition = new Map(profilePhotos.map((photo) => [photo.position, photo]))
    return Array.from({ length: MAX_PROFILE_PHOTOS }, (_, index) => byPosition.get(index + 1) || null)
  }, [profilePhotos])

  useEffect(() => {
    setUsername(profile.username || '')
    setAvatarColor(profile.avatar_color || '#6c63ff')
    setIsEditingProfile(false)
    setAvatarStoragePath(normalizeAvatarStoragePath(profile.avatar_url || null))
    setBio(profile.bio || '')
    setAge(profile.age ? String(profile.age) : '')
  }, [profile])

  useEffect(() => {
    let cancelled = false

    async function loadAvatar() {
      const nextAvatarUrl = await resolveAvatarUrl(avatarStoragePath)
      if (!cancelled) setAvatarUrl(nextAvatarUrl)
    }

    loadAvatar()
    return () => { cancelled = true }
  }, [avatarStoragePath])

  useEffect(() => {
    let cancelled = false

    async function loadVisitors() {
      if (!premiumProfile) {
        setProfileVisitors([])
        return
      }

      setLoadingVisitors(true)
      try {
        const { data, error } = await supabase
          .from('profile_visits')
          .select('viewer_id, source, created_at')
          .eq('viewed_id', profile.id)
          .gte('created_at', new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString())
          .order('created_at', { ascending: false })
          .limit(50)

        if (error) throw error

        const latestByViewer = new Map()
        for (const visit of data || []) {
          if (!latestByViewer.has(visit.viewer_id)) latestByViewer.set(visit.viewer_id, visit)
        }

        const ids = Array.from(latestByViewer.keys())
        if (!ids.length) {
          if (!cancelled) setProfileVisitors([])
          return
        }

        const { data: visitors, error: visitorsError } = await supabase
          .from('profiles')
          .select('id, username, avatar_color, avatar_url, gender, premium_until, is_premium, plan')
          .in('id', ids)

        if (visitorsError) throw visitorsError

        const resolvedVisitors = await Promise.all((visitors || []).map(async (item) => ({
          ...item,
          avatar_signed_url: await resolveAvatarUrl(item.avatar_url),
        })))

        const visitorMap = Object.fromEntries(resolvedVisitors.map((item) => [item.id, item]))
        const rows = ids
          .map((id) => {
            const visitor = visitorMap[id]
            if (!visitor) return null
            return { ...visitor, ...latestByViewer.get(id) }
          })
          .filter(Boolean)

        if (!cancelled) setProfileVisitors(rows)
      } catch (err) {
        if (!String(err?.message || '').includes('profile_visits')) {
          console.error('loadVisitors:', err)
        }
        if (!cancelled) setProfileVisitors([])
      } finally {
        if (!cancelled) setLoadingVisitors(false)
      }
    }

    loadVisitors()
    return () => { cancelled = true }
  }, [premiumProfile, profile.id])

  useEffect(() => {
    let cancelled = false

    async function loadProfilePhotos() {
      setLoadingPhotos(true)
      try {
        const { data, error } = await supabase
          .from('profile_photos')
          .select('*')
          .eq('user_id', profile.id)
          .order('position', { ascending: true })

        if (error) throw error

        const rows = await Promise.all((data || []).map(async (photo) => ({
          ...photo,
          signed_url: await getSignedProfilePhotoUrl(photo.storage_path),
        })))

        if (!cancelled) setProfilePhotos(rows)
      } catch (err) {
        if (!String(err?.message || '').includes('profile_photos')) {
          console.error('loadProfilePhotos:', err)
        }
        if (!cancelled) setProfilePhotos([])
      } finally {
        if (!cancelled) setLoadingPhotos(false)
      }
    }

    loadProfilePhotos()
    return () => { cancelled = true }
  }, [profile.id])

  useEffect(() => {
    let cancelled = false

    async function loadVerification() {
      setLoadingVerification(true)
      try {
        const { data, error } = await supabase
          .from('verification_requests')
          .select('id, status, reviewer_note, created_at')
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (error) throw error
        if (!cancelled) setVerificationRequest(data || null)
      } catch (err) {
        if (!String(err?.message || '').includes('verification_requests')) {
          console.error('loadVerification:', err)
        }
        if (!cancelled) setVerificationRequest(null)
      } finally {
        if (!cancelled) setLoadingVerification(false)
      }
    }

    loadVerification()
    return () => { cancelled = true }
  }, [profile.id])

  useEffect(() => {
    let cancelled = false

    async function loadStory() {
      setLoadingStory(true)
      try {
        const storyGroup = await loadOwnActiveStories(profile.id)
        if (!storyGroup?.items?.length) {
          if (!cancelled) {
            setActiveStoryGroup(null)
            setStoryAudienceById({})
          }
          return
        }

        const audienceById = await loadStoryAudienceMap(storyGroup.items.map((item) => item.id))
        if (!cancelled) {
          const ownerProfile = {
            id: profile.id,
            username: profile.username,
            avatar_color: profile.avatar_color,
            avatar_signed_url: await resolveStoryAvatarUrl(profile.avatar_url || avatarStoragePath),
          }
          setActiveStoryGroup({
            ...storyGroup,
            profile: ownerProfile,
            items: storyGroup.items.map((item) => ({ ...item, profile: ownerProfile })),
          })
          setStoryAudienceById(audienceById)
        }
      } catch (err) {
        console.error('loadOwnStory:', err)
        if (!cancelled) {
          setActiveStoryGroup(null)
          setStoryAudienceById({})
        }
      } finally {
        if (!cancelled) setLoadingStory(false)
      }
    }

    loadStory()
    return () => { cancelled = true }
  }, [profile.id, profile.username, profile.avatar_color, profile.avatar_url, avatarStoragePath])

  useEffect(() => {
    return () => {
      if (storyPreview) URL.revokeObjectURL(storyPreview)
    }
  }, [storyPreview])

  async function refreshProfilePhotos() {
    try {
      const { data, error } = await supabase
        .from('profile_photos')
        .select('*')
        .eq('user_id', profile.id)
        .order('position', { ascending: true })

      if (error) throw error

      const rows = await Promise.all((data || []).map(async (photo) => ({
        ...photo,
        signed_url: await getSignedProfilePhotoUrl(photo.storage_path),
      })))

      setProfilePhotos(rows)
    } catch (err) {
      console.error('refreshProfilePhotos:', err)
    }
  }

  async function handleAvatarChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!ACCEPTED_PROFILE_IMAGE_TYPES.includes(file.type)) {
      toast.error('Envie uma imagem JPG, PNG, WEBP ou GIF')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Foto máxima de avatar: 5 MB')
      return
    }

    setUploadingAvatar(true)
    try {
      const upFile = await compressImageFile(file, AVATAR_COMPRESS)
      const ext = upFile.name.split('.').pop()
      // Nome versionado: cada avatar novo tem URL nova, entao pode ter cache de 1 ano
      // no navegador (sobrescrever o mesmo arquivo obrigaria cache curto = mais egress).
      // A policy "media_avatars_insert" so olha o trecho antes do primeiro ".", que segue sendo o id.
      const path = `avatars/${profile.id}.${Date.now()}.${ext}`
      const previousAvatarPath = avatarStoragePath
      const { error: uploadError } = await supabase.storage.from('media').upload(path, upFile, {
        contentType: upFile.type,
        upsert: true,
        cacheControl: '31536000',
      })
      if (uploadError) throw uploadError
      if (previousAvatarPath?.startsWith('avatars/') && previousAvatarPath !== path) {
        supabase.storage.from('media').remove([previousAvatarPath]).catch(() => {})
      }
      const { data: updatedProfile, error: profileError } = await supabase
        .from('profiles')
        .update({ avatar_url: path })
        .eq('id', profile.id)
        .select('*')
        .single()
      if (profileError) throw profileError

      const signedUrl = await resolveAvatarUrl(path)
      setAvatarStoragePath(path)
      setAvatarUrl(signedUrl)
      setProfile(updatedProfile || { ...profile, avatar_url: path })
      toast.success('Avatar atualizado')
    } catch (err) {
      console.error('handleAvatarChange:', err)
      toast.error('Erro ao enviar avatar')
    } finally {
      setUploadingAvatar(false)
      event.target.value = ''
    }
  }

  async function handleGalleryPhotoChange(position, event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!ACCEPTED_PROFILE_IMAGE_TYPES.includes(file.type)) {
      toast.error('Envie uma imagem JPG, PNG, WEBP ou GIF')
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Cada foto do perfil pode ter até 8 MB')
      return
    }

    setUploadingSlot(position)
    try {
      const previousPhoto = profilePhotos.find((photo) => photo.position === position)
      const upFile = await compressImageFile(file)
      const ext = upFile.name.split('.').pop()
      const path = `profile_photos/${profile.id}/${position}-${Date.now()}-${crypto.randomUUID()}.${ext}`

      const { error: uploadError } = await supabase.storage.from('media').upload(path, upFile, {
        contentType: upFile.type,
        upsert: false,
        cacheControl: '31536000',
      })
      if (uploadError) throw uploadError

      const { error: photoError } = await supabase
        .from('profile_photos')
        .upsert({
          user_id: profile.id,
          position,
          storage_path: path,
          status: 'pending',
          moderation_provider: 'manual',
          moderation_summary: 'Aguardando aprovação manual no staff',
          review_required: true,
          review_reason: 'Aguardando triagem manual',
        }, { onConflict: 'user_id,position' })

      if (photoError) throw photoError

      if (previousPhoto?.storage_path) {
        await supabase.storage.from('media').remove([previousPhoto.storage_path])
      }

      await refreshProfilePhotos()
      toast.success('Foto enviada para revisão manual')
    } catch (err) {
      console.error('handleGalleryPhotoChange:', err)
      toast.error('Não foi possível enviar a foto do perfil')
    } finally {
      setUploadingSlot(null)
      event.target.value = ''
    }
  }

  async function handleVerificationSelfie(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!ACCEPTED_PROFILE_IMAGE_TYPES.includes(file.type)) {
      toast.error('Envie uma imagem JPG, PNG ou WEBP')
      event.target.value = ''
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('A selfie pode ter até 8 MB')
      event.target.value = ''
      return
    }

    setUploadingVerification(true)
    try {
      const upSelfie = await compressImageFile(file)
      const ext = upSelfie.name.split('.').pop()
      const path = `verification/${profile.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`

      const { error: uploadError } = await supabase.storage.from('media').upload(path, upSelfie, {
        contentType: upSelfie.type,
        upsert: false,
        cacheControl: '31536000',
      })
      if (uploadError) throw uploadError

      const { data, error: requestError } = await supabase
        .from('verification_requests')
        .insert({
          user_id: profile.id,
          selfie_path: path,
          status: 'pending',
        })
        .select('id, status, reviewer_note, created_at')
        .single()
      if (requestError) throw requestError

      setVerificationRequest(data)
      toast.success('Selfie enviada! Vamos revisar e liberar o selo em breve.')
    } catch (err) {
      console.error('handleVerificationSelfie:', err)
      toast.error(err?.message?.includes('verification_requests') ? 'Recurso ainda não configurado no banco' : 'Não foi possível enviar a selfie')
    } finally {
      setUploadingVerification(false)
      event.target.value = ''
    }
  }

  async function removeProfilePhoto(photo) {
    try {
      const { error } = await supabase.from('profile_photos').delete().eq('id', photo.id).eq('user_id', profile.id)
      if (error) throw error
      if (photo.storage_path) await supabase.storage.from('media').remove([photo.storage_path])
      setProfilePhotos((prev) => prev.filter((item) => item.id !== photo.id))
      toast.success('Foto removida')
    } catch (err) {
      console.error('removeProfilePhoto:', err)
      toast.error('Não foi possível remover a foto')
    }
  }

  function resetProfileIdentityDraft() {
    setUsername(profile.username || '')
    setAvatarColor(profile.avatar_color || '#6c63ff')
  }

  async function handleStoryFileChange(event) {
    const file = event.target.files?.[0]
    if (!file) return
    if (!STORY_ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error('Envie um story em JPG, PNG, WEBP ou GIF')
      event.target.value = ''
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('O story pode ter até 8 MB')
      event.target.value = ''
      return
    }
    if (storyPreview) URL.revokeObjectURL(storyPreview)
    setStoryFile(file)
    setStoryPreview(URL.createObjectURL(file))
  }

  function clearStoryDraft() {
    setStoryCaption('')
    setStoryAdultBlur(false)
    setStoryFile(null)
    if (storyPreview) URL.revokeObjectURL(storyPreview)
    setStoryPreview('')
    if (storyInputRef.current) storyInputRef.current.value = ''
  }

  async function refreshOwnStory() {
    const storyGroup = await loadOwnActiveStories(profile.id)
    if (!storyGroup?.items?.length) {
      setActiveStoryGroup(null)
      setStoryAudienceById({})
      return
    }
    const ownerProfile = {
      id: profile.id,
      username: profile.username,
      avatar_color: profile.avatar_color,
      avatar_signed_url: await resolveStoryAvatarUrl(profile.avatar_url || avatarStoragePath),
    }
    const audienceById = await loadStoryAudienceMap(storyGroup.items.map((item) => item.id))
    setActiveStoryGroup({
      ...storyGroup,
      profile: ownerProfile,
      items: storyGroup.items.map((item) => ({ ...item, profile: ownerProfile })),
    })
    setStoryAudienceById(audienceById)
  }

  async function publishStory() {
    if (!storyFile || submittingStory) return
    setSubmittingStory(true)
    try {
      const upStory = await compressImageFile(storyFile)
      const ext = upStory.name.split('.').pop() || 'jpg'
      const path = `stories/${profile.id}/${Date.now()}_${sanitizeStoryFileName(storyFile.name)}.${ext}`
      const { error: uploadError } = await supabase.storage.from('media').upload(path, upStory, {
        contentType: upStory.type,
        cacheControl: '31536000',
        upsert: false,
      })
      if (uploadError) throw uploadError

      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
      const { error } = await supabase.from('stories').insert({
        user_id: profile.id,
        caption: storyCaption.trim() || null,
        media_path: path,
        adult_blur: storyAdultBlur,
        expires_at: expiresAt,
      })
      if (error) throw error

      clearStoryDraft()
      setStoryComposerOpen(false)
      await refreshOwnStory()
      toast.success('Story publicado por 24h')
    } catch (err) {
      console.error('publishStory:', err)
      if (err?.code === '23505' || String(err?.message || '').toLowerCase().includes('duplicate key')) {
        toast.error('Seu banco ainda está com a trava antiga de 1 story por usuário. Rode de novo o SQL private-stories.sql.')
      } else {
        toast.error(err?.message || 'Não foi possível publicar o story')
      }
    } finally {
      setSubmittingStory(false)
    }
  }

  async function deleteOwnStory(storyArg = null) {
    const currentStory = storyArg || activeStoryGroup?.items?.[storyViewerIndex] || activeStoryGroup?.items?.[0] || null
    if (!currentStory) return
    try {
      const { error } = await supabase.from('stories').delete().eq('id', currentStory.id).eq('user_id', profile.id)
      if (error) throw error
      if (currentStory.media_path) await supabase.storage.from('media').remove([currentStory.media_path])
      await refreshOwnStory()
      const previousCount = activeStoryGroup?.items?.length || 0
      if (previousCount <= 1) {
        setShowStoryViewer(false)
        setStoryViewerIndex(0)
      } else {
        setStoryViewerIndex((prev) => Math.max(0, Math.min(prev, previousCount - 2)))
      }
      toast.success('Story removido')
    } catch (err) {
      console.error('deleteOwnStory:', err)
      toast.error('Não foi possível remover o story')
    }
  }

  async function handleProfileIdentitySave() {
    const normalizedUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (normalizedUsername.length < 3) {
      toast.error('Nome muito curto')
      return
    }

    setSavingProfileIdentity(true)
    try {
      const updates = {
        username: normalizedUsername,
        avatar_color: avatarColor,
      }
      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', profile.id)
      if (error) {
        if (error.code === '23505') {
          toast.error('Nome de usuário já está em uso')
          return
        }
        throw error
      }
      setProfile({ ...profile, ...updates })
      setUsername(updates.username)
      setAvatarColor(updates.avatar_color)
      setIsEditingProfile(false)
      toast.success('Perfil atualizado')
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar')
    } finally {
      setSavingProfileIdentity(false)
    }
  }

  async function handleSave() {
    if (username.trim().length < 3) {
      toast.error('Nome muito curto')
      return
    }

    const normalizedAge = age.trim() ? Number(age) : null
    if (normalizedAge !== null && (!Number.isFinite(normalizedAge) || normalizedAge < 18 || normalizedAge > 99)) {
      toast.error('Idade inválida')
      return
    }

    setSaving(true)
    try {
      const updates = {
        username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''),
        avatar_color: avatarColor,
        avatar_url: normalizeAvatarStoragePath(avatarStoragePath),
        bio: bio.trim().slice(0, 240) || null,
        age: normalizedAge,
      }
      const { error } = await supabase.from('profiles').update(updates).eq('id', profile.id)
      if (error) {
        if (error.code === '23505') throw new Error('Nome já em uso')
        throw error
      }
      setProfile({ ...profile, ...updates })
      toast.success('Perfil salvo')
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  async function enableBrowserNotifications() {
    if (!('Notification' in window)) {
      toast.error('Esse navegador não suporta notificações')
      return
    }

    setAskingPermission(true)
    try {
      const permission = await Notification.requestPermission()
      const nextPrefs = { ...notificationPrefs, browserEnabled: permission === 'granted' }
      onUpdateNotificationPrefs(nextPrefs)
      toast[permission === 'granted' ? 'success' : 'error'](
        permission === 'granted'
          ? 'Notificações do navegador ativadas'
          : 'Permissão de notificação negada'
      )
    } finally {
      setAskingPermission(false)
    }
  }

  async function togglePushNotifications() {
    if (notificationPrefs.browserEnabled) {
      onUpdateNotificationPrefs({ ...notificationPrefs, browserEnabled: false })
      toast.success('Push desativado neste aparelho')
      return
    }

    if (!isPushSupported()) {
      toast.error('Esse navegador não suporta push completo')
      return
    }

    await enableBrowserNotifications()
  }

  function setInAppEnabled(value) {
    onUpdateNotificationPrefs({ ...notificationPrefs, inAppEnabled: value })
  }

  function setNotificationMode(mode) {
    onUpdateNotificationPrefs({ ...notificationPrefs, mode })
  }

  return (
    <div className="relative h-full flex flex-col bg-zone-bg overflow-y-auto">
      <div className="p-6 space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (!activeStoryGroup?.items?.length) return
                setStoryViewerIndex(0)
                setShowStoryViewer(true)
              }}
              className="block"
              style={{
                padding: activeStoryCount ? 4 : 0,
                borderRadius: 999,
                background: activeStoryCount ? 'linear-gradient(135deg, #00b8ff, #6c63ff, #00d4aa)' : 'transparent',
                boxShadow: activeStoryCount ? '0 0 0 1px rgba(0,184,255,0.4), 0 0 22px rgba(0,184,255,0.4)' : 'none',
                cursor: activeStoryCount ? 'pointer' : 'default',
              }}
            >
              <div
                className="w-24 h-24 rounded-full flex items-center justify-center text-2xl font-display font-bold text-white overflow-hidden"
                style={{ background: avatarUrl ? '#0a0a0f' : avatarColor }}
              >
                {avatarUrl ? <img loading="lazy" decoding="async" src={avatarUrl} alt="avatar" className="w-full h-full object-cover" /> : initials}
              </div>
            </button>
            <button
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="absolute -bottom-1 -right-1 w-8 h-8 bg-zone-accent rounded-full flex items-center justify-center border-2 border-zone-bg hover:bg-zone-accent/80 transition-colors"
            >
              {uploadingAvatar
                ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <Camera className="w-3.5 h-3.5 text-white" />}
            </button>
            <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarChange} className="hidden" />
          </div>
          <div className="text-center">
            <p className="text-zone-text text-sm font-body font-medium">{profile.username}</p>
            <p className="text-zone-muted text-xs font-body">{genderLabel} · {profile.is_guest ? 'Convidado' : 'Cadastrado'}</p>
          </div>

          {/* Botão de convidar — aparece só se tiver zona ativa */}
          <div className="w-full max-w-sm rounded-2xl border border-zone-border bg-zone-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-zone-text text-sm font-body font-semibold">Perfil</p>
                <p className="text-zone-muted text-xs font-body mt-1">
                  Edite seu nome e a cor do avatar sem sair da tela.
                </p>
              </div>
              {!isEditingProfile && (
                <button onClick={() => setIsEditingProfile(true)} className="btn-ghost text-xs">
                  Editar perfil
                </button>
              )}
            </div>

            {isEditingProfile ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label className="text-zone-muted text-xs font-body block mb-2">Username</label>
                  <input
                    type="text"
                    value={username}
                    onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    maxLength={24}
                    className="input-field"
                    placeholder="seu_username"
                  />
                  <p className="text-zone-muted text-[10px] font-body mt-1">Use letras minúsculas, números e _ com no mínimo 3 caracteres.</p>
                </div>

                {!avatarUrl && (
                  <div>
                    <label className="text-zone-muted text-xs font-body block mb-2">Cor do avatar</label>
                    <div className="flex gap-2 flex-wrap">
                      {AVATAR_COLORS.map((color) => (
                        <button
                          key={color}
                          onClick={() => setAvatarColor(color)}
                          style={{ background: color }}
                          className={`w-9 h-9 rounded-full transition-all duration-150 ${
                            avatarColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-zone-card scale-110' : 'opacity-60 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={handleProfileIdentitySave}
                    disabled={savingProfileIdentity}
                    className="btn-primary flex-1 flex items-center justify-center gap-2"
                  >
                    {savingProfileIdentity
                      ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : 'Salvar'}
                  </button>
                  <button
                    onClick={() => {
                      resetProfileIdentityDraft()
                      setIsEditingProfile(false)
                    }}
                    disabled={savingProfileIdentity}
                    className="btn-ghost flex-1"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-zone-border bg-zone-card px-3 py-2">
                <div className="min-w-0">
                  <p className="text-zone-muted text-[10px] font-body">Username atual</p>
                  <p className="text-zone-text text-sm font-body font-medium truncate">{profile.username}</p>
                </div>
                {!avatarUrl && (
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-zone-muted text-[10px] font-body">Cor</span>
                    <span className="w-5 h-5 rounded-full border border-white/10" style={{ background: profile.avatar_color || avatarColor }} />
                  </div>
                )}
              </div>
            )}
          </div>

          {myZone && (
            <div style={{ display: 'flex', justifyContent: 'center', marginTop: 4 }}>
              <ShareZoneButton myZone={myZone} />
            </div>
          )}
        </div>

        <motion.div layout className="card p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Plus className="w-4 h-4 text-zone-accent" />
                Story de 24h
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Só vê seu story quem já trocou mensagem dos dois lados com você e não estiver bloqueado.
              </p>
            </div>
            {activeStoryCount ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#00b8ff]/30 bg-[#00b8ff]/10 px-2 py-1 text-[10px] font-body font-semibold text-[#74c0fc]">
                {activeStoryCount} no ar
              </span>
            ) : null}
          </div>

          {loadingStory ? (
            <div className="py-4 flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            </div>
          ) : (
            <div className="space-y-3">
              <input ref={storyInputRef} type="file" accept="image/*" hidden onChange={handleStoryFileChange} />
              <div className="flex gap-2 flex-wrap">
                <button
                  onClick={() => {
                    setStoryComposerOpen(true)
                    if (!storyFile) storyInputRef.current?.click()
                  }}
                  className="btn-ghost text-xs"
                >
                  Adicionar story
                </button>
                {storyComposerOpen && (
                  <>
                    <button onClick={() => storyInputRef.current?.click()} className="btn-ghost text-xs">
                      Escolher imagem
                    </button>
                    <button
                      onClick={() => {
                        clearStoryDraft()
                        setStoryComposerOpen(false)
                      }}
                      className="btn-ghost text-xs"
                    >
                      Cancelar
                    </button>
                  </>
                )}
                {activeStoryCount ? (
                  <button onClick={() => { setStoryViewerIndex(0); setShowStoryViewer(true) }} className="btn-ghost text-xs">
                    Ver stories
                  </button>
                ) : null}
              </div>
              <p className="text-zone-muted text-xs font-body">
                {activeStoryCount
                  ? `${activeStoryCount} story(s) ativo(s). Para apagar um, abra seus stories e use a lixeira no preview.`
                  : 'Publique um story que some em 24h. Quem curtiu aparece com coração e quem só viu aparece com olhinho.'}
              </p>
              {storyComposerOpen && (
                <div className="rounded-2xl border border-zone-border bg-zone-surface p-3 space-y-3">
                  <textarea
                    value={storyCaption}
                    onChange={(event) => setStoryCaption(event.target.value.slice(0, 180))}
                    rows={3}
                    className="input-field min-h-[96px] resize-none"
                    placeholder="Legenda opcional do story..."
                  />
                  <label className="flex items-center gap-2 text-zone-text text-xs font-body">
                    <input type="checkbox" checked={storyAdultBlur} onChange={(event) => setStoryAdultBlur(event.target.checked)} />
                    Marcar como +18 com blur
                  </label>
                  {storyPreview ? (
                    <div className="rounded-xl overflow-hidden border border-zone-border bg-zone-card">
                      <img loading="lazy" decoding="async" src={storyPreview} alt="preview story" className="w-full max-h-[320px] object-contain bg-zone-card" style={{ filter: storyAdultBlur ? 'blur(18px)' : 'none' }} />
                    </div>
                  ) : (
                    <p className="text-zone-muted text-xs font-body">Escolha uma imagem para publicar.</p>
                  )}
                  <button onClick={publishStory} disabled={!storyFile || submittingStory} className="btn-primary w-full flex items-center justify-center gap-2">
                    {submittingStory
                      ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      : 'Publicar story'}
                  </button>
                </div>
              )}
            </div>
          )}
        </motion.div>

        <div
          className="card p-4 space-y-4"
          style={tutorialHighlightIdentity ? {
            border: '1px solid rgba(108,99,255,0.55)',
            boxShadow: '0 0 0 1px rgba(108,99,255,0.18), 0 0 24px rgba(108,99,255,0.2)',
          } : undefined}
        >
          <div>
            <label className="text-zone-muted text-xs font-body block mb-2">Apelido</label>
            <input
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
              maxLength={24}
              className="input-field"
              placeholder="seu_apelido"
            />
            <p className="text-zone-muted text-[10px] font-body mt-1">Apenas letras minúsculas, números e _</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-zone-muted text-xs font-body block mb-2">Idade</label>
              <input
                type="number"
                min="18"
                max="99"
                value={age}
                onChange={(event) => setAge(event.target.value.replace(/[^0-9]/g, ''))}
                className="input-field"
                placeholder="18"
              />
            </div>
            <div className="card bg-zone-surface border-zone-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-zone-muted text-xs font-body">Gênero</span>
                <span className="text-zone-text text-xs font-body">{genderLabel}</span>
              </div>
              <div className="flex items-center justify-between mt-2">
                <span className="text-zone-muted text-xs font-body">Tipo de conta</span>
                <span className="text-zone-text text-xs font-body">{profile.is_guest ? 'Convidado' : 'Email'}</span>
              </div>
            </div>
          </div>

          <div>
            <label className="text-zone-muted text-xs font-body block mb-2">Bio curta</label>
            <textarea
              value={bio}
              onChange={(event) => setBio(event.target.value.slice(0, 240))}
              rows={4}
              className="input-field min-h-[110px] resize-none"
              placeholder="Fale um pouco sobre você, seu bairro, o evento ou o que procura no app."
            />
            <div className="flex items-center justify-between mt-1">
              <p className="text-zone-muted text-[10px] font-body">Opcional. Evite dados muito específicos.</p>
              <span className="text-zone-muted text-[10px] font-body">{bio.length}/240</span>
            </div>
          </div>

          {!avatarUrl && (
            <div>
              <label className="text-zone-muted text-xs font-body block mb-2">Cor do avatar</label>
              <div className="flex gap-2 flex-wrap">
                {AVATAR_COLORS.map((color) => (
                  <button
                    key={color}
                    onClick={() => setAvatarColor(color)}
                    style={{ background: color }}
                    className={`w-9 h-9 rounded-full transition-all duration-150 ${
                      avatarColor === color ? 'ring-2 ring-white ring-offset-2 ring-offset-zone-card scale-110' : 'opacity-60 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {avatarUrl && (
            <button
              onClick={() => {
                setAvatarUrl(null)
                setAvatarStoragePath(null)
              }}
              className="text-zone-muted text-xs font-body hover:text-zone-coral transition-colors"
            >
              Remover avatar e voltar para cor
            </button>
          )}
        </div>

        <motion.div layout className="card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-[#6c63ff]" />
                Selo de verificação
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Tire uma selfie parecida com sua foto de perfil. Depois de aprovada, seu perfil ganha um selo azul que outras pessoas veem em toda parte do app.
              </p>
            </div>
            {profile.is_verified && (
              <span className="flex-shrink-0 text-[10px] font-body font-bold text-[#6c63ff] bg-[#6c63ff]/10 border border-[#6c63ff]/25 rounded-full px-2 py-1 flex items-center gap-1">
                <BadgeCheck className="w-3 h-3" />
                verificado
              </span>
            )}
          </div>

          {profile.is_verified ? (
            <p className="text-zone-teal text-xs font-body">Sua conta já está verificada. 🎉</p>
          ) : loadingVerification ? (
            <div className="w-5 h-5 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
          ) : verificationRequest?.status === 'pending' ? (
            <div className="flex items-center gap-2 bg-zone-surface border border-zone-border rounded-xl p-3">
              <Clock3 className="w-4 h-4 text-zone-muted flex-shrink-0" />
              <p className="text-zone-muted text-xs font-body">Selfie em análise. Isso costuma ser rápido — avisamos quando aprovar.</p>
            </div>
          ) : (
            <>
              {verificationRequest?.status === 'rejected' && (
                <div className="bg-[#ff6b6b]/10 border border-[#ff6b6b]/25 rounded-xl p-3">
                  <p className="text-[#ff9b9b] text-xs font-body font-medium">Não aprovamos sua última selfie.</p>
                  {verificationRequest.reviewer_note && (
                    <p className="text-zone-muted text-[11px] font-body mt-1">{verificationRequest.reviewer_note}</p>
                  )}
                  <p className="text-zone-muted text-[11px] font-body mt-1">Pode tentar de novo com uma foto mais nítida do seu rosto.</p>
                </div>
              )}
              <label className={`btn-ghost w-full flex items-center justify-center gap-2 cursor-pointer ${uploadingVerification ? 'opacity-60 pointer-events-none' : ''}`}>
                {uploadingVerification ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Camera className="w-4 h-4" />
                )}
                {verificationRequest?.status === 'rejected' ? 'Enviar nova selfie' : 'Enviar selfie de verificação'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="user"
                  className="hidden"
                  disabled={uploadingVerification}
                  onChange={handleVerificationSelfie}
                />
              </label>
            </>
          )}
        </motion.div>

        <motion.div
          layout
          className="card p-4 space-y-4"
          style={tutorialHighlightPhotos ? {
            border: '1px solid rgba(108,99,255,0.55)',
            boxShadow: '0 0 0 1px rgba(108,99,255,0.18), 0 0 24px rgba(108,99,255,0.2)',
          } : undefined}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <ImagePlus className="w-4 h-4 text-zone-accent" />
                Fotos do perfil
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Você pode ter até 4 fotos. Todas passam por aprovação manual no staff antes de aparecer para outras pessoas.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-zone-border bg-zone-surface px-2 py-1 text-[10px] font-body font-semibold text-zone-muted">
              {profilePhotos.length}/{MAX_PROFILE_PHOTOS}
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {photoSlots.map((photo, index) => {
              const position = index + 1
              const status = photoStatusMeta(photo?.status)
              return (
                <div key={position} className="rounded-2xl border border-zone-border bg-zone-surface p-2">
                  <div className="relative aspect-[4/5] lg:aspect-[3/4] overflow-hidden rounded-xl bg-zone-card border border-zone-border">
                    {photo?.signed_url ? (
                      <img loading="lazy" decoding="async" src={photo.signed_url} alt={`foto ${position}`} className="w-full h-full object-cover" />
                    ) : (
                      <button
                        onClick={() => galleryInputRefs.current[position]?.click()}
                        className="w-full h-full flex flex-col items-center justify-center gap-2 text-zone-muted hover:text-zone-text transition-colors"
                      >
                        {uploadingSlot === position ? (
                          <div className="w-6 h-6 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <>
                            <ImagePlus className="w-5 h-5" />
                            <span className="text-[11px] font-body">Adicionar foto</span>
                          </>
                        )}
                      </button>
                    )}

                    {photo && (
                      <>
                        <div
                          className="absolute top-2 left-2 rounded-full px-2 py-1 text-[10px] font-body font-semibold"
                          style={{ color: status.tone, background: status.bg, border: `1px solid ${status.tone}30` }}
                        >
                          {status.label}
                        </div>
                        <button
                          onClick={() => removeProfilePhoto(photo)}
                          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center border border-white/10 hover:bg-black/75 transition-colors"
                          title="Remover foto"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>

                  <div className="mt-2 space-y-2">
                    <input
                      ref={(node) => { galleryInputRefs.current[position] = node }}
                      type="file"
                      accept="image/*"
                      onChange={(event) => handleGalleryPhotoChange(position, event)}
                      className="hidden"
                    />

                    <button
                      onClick={() => galleryInputRefs.current[position]?.click()}
                      className="w-full rounded-xl border border-zone-border bg-zone-card px-3 py-2 text-xs font-body text-zone-text hover:border-zone-accent/30 transition-colors"
                    >
                      {photo ? 'Trocar foto' : 'Enviar foto'}
                    </button>

                    {photo?.moderation_summary && (
                      <p className="text-zone-muted text-[10px] font-body leading-4">
                        {photo.moderation_summary}
                      </p>
                    )}

                    {photo?.status === 'review' && (
                      <div className="flex items-center gap-1.5 text-[10px] font-body text-[#ffd166]">
                        <Clock3 className="w-3.5 h-3.5" />
                        Revisão manual aguardando decisão no /staff
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </motion.div>

        <motion.div layout className="card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Bell className="w-4 h-4 text-zone-accent" />
                Notificações
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Push com vibração, alerta do sistema e som em primeiro plano quando houver mensagem nova.
              </p>
            </div>
            <button
              onClick={togglePushNotifications}
              disabled={askingPermission || browserPermission === 'denied'}
              className="btn-ghost text-xs disabled:opacity-50"
            >
              {notificationPrefs.browserEnabled ? 'Desativar' : browserPermission === 'denied' ? 'Bloqueadas' : 'Ativar'}
            </button>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-zone-border bg-zone-surface px-3 py-2">
            <div>
              <p className="text-zone-text text-xs font-body font-medium">Toasts dentro do app</p>
              <p className="text-zone-muted text-[10px] font-body mt-0.5">Aviso rápido enquanto você navega no ZoneChat.</p>
            </div>
            <button
              onClick={() => setInAppEnabled(!notificationPrefs.inAppEnabled)}
              className={`w-11 h-6 rounded-full transition-colors ${notificationPrefs.inAppEnabled ? 'bg-zone-accent' : 'bg-zone-border'}`}
            >
              <div className={`w-5 h-5 rounded-full bg-white transition-transform ${notificationPrefs.inAppEnabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>

          <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
            <p className="text-zone-text text-xs font-body font-medium flex items-center gap-2">
              <Shield className="w-4 h-4 text-zone-amber" />
              Modo de aviso
            </p>
            <div className="grid grid-cols-1 gap-2 mt-3">
              <button
                onClick={() => setNotificationMode('all')}
                className={`text-left rounded-xl border px-3 py-2 ${notificationPrefs.mode === 'all' ? 'border-zone-accent bg-zone-accent/10 text-zone-text' : 'border-zone-border text-zone-muted'}`}
              >
                <p className="text-xs font-body font-medium">Todas as conversas</p>
                <p className="text-[10px] font-body mt-1">Avisa qualquer mensagem nova.</p>
              </button>
              <button
                onClick={() => setNotificationMode('focused')}
                className={`text-left rounded-xl border px-3 py-2 ${notificationPrefs.mode === 'focused' ? 'border-zone-accent bg-zone-accent/10 text-zone-text' : 'border-zone-border text-zone-muted'}`}
              >
                <p className="text-xs font-body font-medium">Só favoritos e chats que você já respondeu</p>
                <p className="text-[10px] font-body mt-1">Reduz spam sem travar as conversas que você decidiu manter.</p>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-body text-zone-muted">
            {notificationPrefs.browserEnabled ? <Bell className="w-3.5 h-3.5 text-zone-teal" /> : <BellOff className="w-3.5 h-3.5" />}
            <span>
              Navegador: {notificationPrefs.browserEnabled ? 'habilitado' : browserPermission === 'denied' ? 'bloqueado pelo navegador' : 'desligado'}
            </span>
          </div>
        </motion.div>

        <CityPrivacyCard profile={profile} setProfile={setProfile} />

        <motion.div layout className="card p-4 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-zone-amber" />
                Planos e passes
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Postar e conversar na sua cidade é sempre grátis. Premium libera alcance.
              </p>
            </div>
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-body font-semibold ${premiumProfile ? 'border-[#ffd166]/25 bg-[#ffd166]/10 text-[#ffd166]' : 'border-zone-border bg-zone-surface text-zone-muted'}`}>
              {premiumProfile ? <Crown className="w-3 h-3" /> : null}
              {premiumProfile ? 'premium ativo' : 'gratuito'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
              <p className="text-zone-text text-xs font-body font-semibold">Plano atual</p>
              <p className="text-zone-muted text-[11px] font-body mt-1">
                {premiumProfile
                  ? `Seu passe está ativo até ${premiumUntilLabel}.`
                  : 'Você está no plano gratuito: posta e conversa na sua cidade sem pagar nada.'}
              </p>
              <div className="mt-3 space-y-2 text-[10px] font-body text-zone-muted">
                <p>• Postar no mural da sua cidade</p>
                <p>• Posts duram 24h</p>
                <p>• Troca de cidade 1x por semana</p>
              </div>
            </div>

            <div className="rounded-xl border border-zone-amber/25 bg-[#ffd166]/[0.06] p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-zone-text text-xs font-body font-semibold">Passe premium</p>
                  <p className="text-[#ffd166] text-sm font-body font-bold mt-1">a partir de R$ 4,90</p>
                </div>
                <div className="w-9 h-9 rounded-xl border border-[#ffd166]/25 bg-[#ffd166]/10 flex items-center justify-center text-[#ffd166]">
                  <Crown className="w-4 h-4" />
                </div>
              </div>
              <div className="mt-3 space-y-2 text-[10px] font-body text-zone-text">
                <p>• Poste no mural de qualquer cidade</p>
                <p>• Veja quem visitou seu perfil</p>
                <p>• Posts duram 72h + selo premium</p>
              </div>
              <button onClick={() => setShowPremiumModal(true)} className="btn-primary w-full mt-4">
                {premiumProfile ? 'Estender passe' : 'Ver planos'}
              </button>
            </div>
          </div>
        </motion.div>

        <motion.div layout className="card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Rocket className="w-4 h-4 text-[#9f99ff]" />
                Impulsionar perfil
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Seu perfil em 1º na Sala +18 e na faixa "Em destaque agora" do mural.
              </p>
            </div>
            {boostActive && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#9f99ff]/30 bg-[#9f99ff]/10 px-2 py-1 text-[10px] font-body font-semibold text-[#c4bfff]">
                <Rocket className="w-3 h-3" />
                ativo até {boostUntilLabel}
              </span>
            )}
          </div>

          <div className="rounded-xl border border-[#9f99ff]/25 bg-[#9f99ff]/[0.06] p-3 flex items-center justify-between gap-3">
            <div>
              <p className="text-zone-text text-xs font-body font-semibold">Destaque de 30 min</p>
              <p className="text-[#c4bfff] text-sm font-body font-bold mt-0.5">R$ 2,90</p>
              <p className="text-zone-muted text-[10px] font-body mt-1">Ideal pra picos de movimento (sexta à noite, fim de semana).</p>
              {boostStats && (boostStats.views > 0 || boostStats.chats > 0 || boostActive) && (
                <p className="text-[#c4bfff] text-[11px] font-body font-semibold mt-2">
                  Últimas 24h pelo destaque: {boostStats.views} {boostStats.views === 1 ? 'pessoa viu' : 'pessoas viram'} seu perfil · {boostStats.chats} {boostStats.chats === 1 ? 'conversa' : 'conversas'}
                </p>
              )}
            </div>
            <button onClick={() => setShowBoostModal(true)} className="btn-primary flex-shrink-0 px-4">
              {boostActive ? 'Renovar' : 'Impulsionar'}
            </button>
          </div>
        </motion.div>

        <motion.div layout className="card p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
                <Eye className="w-4 h-4 text-zone-accent" />
                Quem visitou seu perfil
              </p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Conta quando alguém abre seu perfil ou inicia uma conversa a partir da descoberta da zona.
              </p>
            </div>
            {premiumProfile && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#ffd166]/25 bg-[#ffd166]/10 px-2 py-1 text-[10px] font-body font-semibold text-[#ffd166]">
                <Crown className="w-3 h-3" />
                premium
              </span>
            )}
          </div>

          {!premiumProfile ? (
            <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
              <p className="text-zone-text text-xs font-body font-medium">Recurso premium</p>
              <p className="text-zone-muted text-[10px] font-body mt-1">
                Veja quem abriu seu perfil recentemente e retome conversas com mais intenção.
              </p>
            </div>
          ) : loadingVisitors ? (
            <div className="py-4 flex items-center justify-center">
              <div className="w-5 h-5 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            </div>
          ) : profileVisitors.length === 0 ? (
            <div className="rounded-xl border border-zone-border bg-zone-surface p-3">
              <p className="text-zone-text text-xs font-body font-medium">Nenhuma visita recente</p>
              <p className="text-zone-muted text-[10px] font-body mt-1">
                Assim que alguém abrir sua conversa pela lista da zona, ela aparece aqui.
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {profileVisitors.map((visitor) => (
                <div key={visitor.id} className="flex items-center gap-3 rounded-xl border border-zone-border bg-zone-surface px-3 py-2">
                  <div
                    className="w-10 h-10 rounded-full overflow-hidden flex items-center justify-center text-sm font-display font-bold text-white"
                    style={{ background: visitor.avatar_signed_url ? 'transparent' : visitor.avatar_color || '#6c63ff' }}
                  >
                    {visitor.avatar_signed_url ? <img loading="lazy" decoding="async" src={visitor.avatar_signed_url} alt={visitor.username} className="w-full h-full object-cover" /> : visitor.username?.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-zone-text text-sm font-body font-medium truncate">{visitor.username}</p>
                    <p className="text-zone-muted text-[10px] font-body">
                      {visitor.source === 'people_discovery' ? 'veio da lista da zona' : visitor.source === 'profile_view' ? 'abriu seu perfil' : 'abriu sua conversa'} · há {formatVisitorTime(visitor.created_at)}
                    </p>
                  </div>
                  <button
                    onClick={() => onOpenChat?.(visitor, 'profile_visitors')}
                    className="w-9 h-9 rounded-xl border border-zone-accent/30 bg-zone-accent/10 flex items-center justify-center text-zone-accent hover:bg-zone-accent/20 transition-colors"
                    title="Abrir chat"
                  >
                    <MessageCircle className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </motion.div>

        {profile.is_guest && (
          <div style={{
            borderRadius: 16,
            border: '1px solid rgba(108,99,255,0.35)',
            background: 'rgba(108,99,255,0.07)',
            padding: '14px 16px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#ffa94d', flexShrink: 0 }} />
              <p style={{ margin: 0, color: '#e8e8f0', fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
                Você está como convidado
              </p>
            </div>
            <p style={{ margin: '0 0 12px', color: '#9a9ab0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', lineHeight: 1.5 }}>
              Se fechar o app ou trocar de dispositivo, sua zona, histórico e perfil somem. Crie uma conta gratuita pra não perder nada.
            </p>
            <a
              href="/login?upgrade=1"
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                gap: 6, padding: '9px 16px', borderRadius: 10,
                background: 'rgba(108,99,255,0.9)', color: '#fff',
                fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 700,
                textDecoration: 'none', cursor: 'pointer',
              }}
            >
              Criar conta gratuita — salvar meu perfil
            </a>
          </div>
        )}

        <button onClick={handleSave} disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
          {saving
            ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            : <><Check className="w-4 h-4" /> Salvar alterações</>}
        </button>
      </div>

      {showPremiumModal && <PremiumPassModal profile={profile} onClose={() => setShowPremiumModal(false)} />}
      {showBoostModal && <ProfileBoostModal profile={profile} onClose={() => setShowBoostModal(false)} onBoosted={() => setShowBoostModal(false)} />}
      {showStoryViewer && activeStoryGroup?.items?.length ? (
        <StoryViewer
          stories={activeStoryGroup.items}
          initialIndex={storyViewerIndex}
          isOwner
          audienceByStoryId={storyAudienceById}
          onStoryChange={(_, index) => setStoryViewerIndex(index)}
          onDeleteStory={deleteOwnStory}
          onClose={() => setShowStoryViewer(false)}
        />
      ) : null}
    </div>
  )
}
