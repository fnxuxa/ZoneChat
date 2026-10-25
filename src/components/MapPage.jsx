import { useState, useEffect, useRef, useMemo } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MapContainer, TileLayer, useMapEvents, Rectangle, Circle, useMap, ImageOverlay } from 'react-leaflet'
import { X, Info, Move, Crosshair, Users, Crown, AlertTriangle, Bell, BellRing, ImagePlus, CalendarClock, Star } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { normalizePlaceQuery, normalizeSearchResults, queueNominatimSearch, scoreSavedPlaceMatch } from '../lib/placeSearch'
import { toast } from 'sonner'
import 'leaflet/dist/leaflet.css'
import PremiumPassModal from './PremiumPassModal.jsx'
import AnnouncementTicker from './AnnouncementTicker.jsx'
import PollWidget from './PollWidget.jsx'
import MapSlotPhotoLayer from './MapSlotPhotoLayer.jsx'
import ClaimMapSlotPhotoModal from './ClaimMapSlotPhotoModal.jsx'
import MapEventsLayer from './MapEventsLayer.jsx'
import { startVisiblePolling } from '../lib/polling'
import CreateMapEventModal from './CreateMapEventModal.jsx'
import EditMapEventModal from './EditMapEventModal.jsx'
import SponsoredEventModal from './SponsoredEventModal.jsx'


const OVERLAP_THRESHOLD = 0.25
const INITIAL_MAP_CENTER = [15, 0]
const INITIAL_MAP_ZOOM = 3
const WORLD_BOUNDS = [[-85.05112878, -180], [85.05112878, 180]]
const HEATMAP_CELL_DEG = 18
const HEATMAP_REFRESH_MS = 5 * 60 * 1000
// Vira true se o RPC get_heatmap_cells nao existir no banco (usa a query antiga).
let heatmapRpcMissing = false
const MIN_ZONE_KM2 = 2
const FREE_MAX_ZONE_KM2 = 650000
const PREMIUM_MAX_ZONE_KM2 = 2500000
const FREE_ZONE_HOURS = 4
const PREMIUM_ZONE_HOURS = 24
const FREE_ZONE_CHANGES_START = 2
const NO_MATCH_BONUS_AFTER_MIN = 15
const MIN_GROUP_KM2 = 5
const FREE_MAX_GROUP_KM2 = 250000
const PREMIUM_MAX_GROUP_KM2 = 1000000
const FREE_GROUP_HOURS = 48
const PREMIUM_GROUP_HOURS = 168
const FREE_ACTIVE_GROUP_LIMIT = 1
const PREMIUM_ACTIVE_GROUP_LIMIT = 5
const ADMIN_MAX_GROUP_KM2 = 20000000
const ADMIN_ACTIVE_GROUP_LIMIT = 50
const AREA_ALERT_POLL_MS = 120000
const AREA_TUTORIAL_KEY = 'zonechat-map-tutorial-v2'
const AREA_ALERT_KEY_PREFIX = 'zonechat-area-alert'
const ZONE_MODES = {
  normal: { id: 'normal', label: 'Conversa', color: '#00d4aa', fill: 'rgba(0,212,170,0.08)' },
  adult: { id: 'adult', label: '+18', color: '#ff4d5e', fill: 'rgba(255,77,94,0.12)' },
}
const GROUP_TOPICS = [
  { id: 'geral', label: 'Geral' },
  { id: 'eventos', label: 'Eventos' },
  { id: 'amizade', label: 'Amizade' },
  { id: 'ajuda', label: 'Ajuda' },
  { id: 'compra_venda', label: 'Compra/venda' },
  { id: 'adulto', label: '+18' },
]

function hasPremium(profile) {
  return Boolean(
    profile?.is_premium ||
    profile?.plan === 'premium' ||
    profile?.plan === 'premium_pass' ||
    profile?.subscription_tier === 'premium' ||
    (profile?.premium_until && new Date(profile.premium_until).getTime() > Date.now())
  )
}

function hasAdminGroupBypass(profile) {
  return profile?.role === 'admin' || profile?.role === 'owner'
}

function sortNearbyPeopleList(list) {
  return [...list].sort((a, b) => {
    const aPremium = hasPremium(a)
    const bPremium = hasPremium(b)
    if (aPremium !== bPremium) return aPremium ? -1 : 1
    return (b.overlap || 0) - (a.overlap || 0)
  })
}

function isCooldownActive(profile, scopes = []) {
  if (!profile?.cooldown_until) return false
  if (new Date(profile.cooldown_until).getTime() <= Date.now()) return false
  return !profile.cooldown_scope || scopes.includes(profile.cooldown_scope) || profile.cooldown_scope === 'all'
}

function hoursFromNow(hours) {
  return new Date(Date.now() + hours * 60 * 60 * 1000).toISOString()
}

function getRemainingMs(expiresAt) {
  if (!expiresAt) return 0
  return Math.max(0, new Date(expiresAt).getTime() - Date.now())
}

function formatRemaining(ms) {
  if (ms <= 0) return 'expirando'
  const totalSeconds = Math.ceil(ms / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  return `${minutes}m ${String(seconds).padStart(2, '0')}s`
}

function getZoneStartedAt(zoneRecord) {
  if (zoneRecord?.locked_at) return zoneRecord.locked_at
  if (zoneRecord?.updated_at) return zoneRecord.updated_at
  if (zoneRecord?.created_at) return zoneRecord.created_at
  return new Date().toISOString()
}

function isActiveRecord(record) {
  return record?.is_active !== false && (!record.expires_at || new Date(record.expires_at).getTime() > Date.now())
}

function getTodayStartIso() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

function getAlertStorageKey(profileId) {
  return `${AREA_ALERT_KEY_PREFIX}:${profileId || 'guest'}`
}

function getBoundsSignature(bounds, mode) {
  if (!bounds) return ''
  return JSON.stringify({
    mode: mode || 'normal',
    north: Number(bounds.north).toFixed(4),
    south: Number(bounds.south).toFixed(4),
    east: Number(bounds.east).toFixed(4),
    west: Number(bounds.west).toFixed(4),
  })
}

function readAreaAlert(profileId) {
  try {
    const raw = localStorage.getItem(getAlertStorageKey(profileId))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function writeAreaAlert(profileId, payload) {
  try {
    localStorage.setItem(getAlertStorageKey(profileId), JSON.stringify(payload))
  } catch {
    // noop
  }
}

function readTutorialDone() {
  try {
    return localStorage.getItem(AREA_TUTORIAL_KEY) === 'done'
  } catch {
    return false
  }
}

function writeTutorialDone() {
  try {
    localStorage.setItem(AREA_TUTORIAL_KEY, 'done')
  } catch {
    // noop
  }
}

function formatKm2(km2) {
  return km2 >= 1000 ? `${Math.round(km2 / 1000)} mil km²` : `${Math.round(km2)} km²`
}

function AdultZoneConfirmToast({ onConfirm, onCancel }) {
  return (
    <motion.div
      initial={{ opacity: 0, x: '-50%', y: -18, scale: 0.98 }}
      animate={{ opacity: 1, x: '-50%', y: 0, scale: 1 }}
      exit={{ opacity: 0, x: '-50%', y: -14, scale: 0.98 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
      style={{
        position: 'absolute',
        top: 112,
        left: '50%',
        zIndex: 2200,
        width: 'calc(100% - 32px)',
        maxWidth: 430,
        pointerEvents: 'auto',
      }}
    >
      <div
        style={{
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 18,
          background: 'rgba(8,8,13,0.88)',
          border: '1px solid rgba(255,255,255,0.08)',
          boxShadow: '0 24px 80px rgba(0,0,0,0.58), 0 0 0 1px rgba(255,77,94,0.08)',
          backdropFilter: 'blur(18px)',
        }}
      >
        <div style={{ height: 4, background: 'linear-gradient(90deg, #ff4d5e, #ff7a85)' }} />
        <div style={{ padding: '16px 16px 14px' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 12,
                display: 'grid',
                placeItems: 'center',
                flexShrink: 0,
                color: '#ff9aa4',
                background: 'rgba(255,77,94,0.13)',
                border: '1px solid rgba(255,77,94,0.26)',
              }}
            >
              <AlertTriangle size={17} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p style={{ margin: 0, fontFamily: 'DM Sans, sans-serif', fontSize: 13, fontWeight: 700, color: '#f4f4fb' }}>
                Confirmar área +18?
              </p>
              <p style={{ margin: '5px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 12, lineHeight: 1.45, color: '#b8b8cc' }}>
                A área +18 só encontra pessoas que também escolheram +18. Usar áreas normais para conversa +18 pode gerar cooldown ou banimento.
              </p>
            </div>
            <button
              onClick={onCancel}
              aria-label="Fechar aviso"
              style={{ border: 0, background: 'transparent', color: '#7a7a9a', padding: 2, cursor: 'pointer', display: 'flex' }}
            >
              <X size={16} />
            </button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 14 }}>
            <button
              onClick={onCancel}
              style={{
                height: 42,
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.03)',
                color: '#b8b8cc',
                fontFamily: 'DM Sans, sans-serif',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Cancelar
            </button>
            <button
              onClick={onConfirm}
              style={{
                height: 42,
                borderRadius: 12,
                border: '1px solid rgba(255,77,94,0.4)',
                background: 'linear-gradient(135deg, #ff4d5e, #e43e50)',
                color: '#fff',
                fontFamily: 'DM Sans, sans-serif',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 12px 28px rgba(255,77,94,0.22)',
              }}
            >
              Confirmar +18
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

function formatElapsed(ms) {
  const totalMin = Math.floor(ms / 60000)
  if (totalMin < 1) return 'agora'
  if (totalMin < 60) return `${totalMin}min`
  const h = Math.floor(totalMin / 60)
  const remMin = totalMin % 60
  return `${h}h${remMin ? ` ${remMin}min` : ''}`
}

// Mostra há quanto tempo a última pessoa entrou no app (via presence realtime,
// global). Atualiza sozinho a cada 1 min pra manter o "há Xmin/Xh" certo, e
// sempre que alguém novo entra, o badge "reaparece" (troca a key = replay da
// animação de entrada) e volta a mostrar "agora".
function LastJoinBadge({ presenceMap, compact, myId }) {
  const [, tick] = useState(0)

  const lastJoinAt = useMemo(() => {
    const times = Object.entries(presenceMap || {})
      .filter(([userId]) => userId !== myId)
      .map(([, entry]) => entry?.online_at)
      .filter(Boolean)
    if (!times.length) return null
    return times.reduce((latest, current) => (new Date(current) > new Date(latest) ? current : latest))
  }, [presenceMap, myId])

  useEffect(() => {
    const interval = setInterval(() => tick((n) => n + 1), 60 * 1000)
    return () => clearInterval(interval)
  }, [])

  if (!lastJoinAt) return null

  const elapsedMs = Math.max(0, Date.now() - new Date(lastJoinAt).getTime())
  const justJoined = elapsedMs < 60000
  const label = justJoined ? 'alguém entrou agora' : `última entrada há ${formatElapsed(elapsedMs)}`

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={lastJoinAt}
        initial={{ opacity: 0, x: '-50%', y: -10 }}
        animate={{ opacity: 1, x: '-50%', y: 0 }}
        exit={{ opacity: 0, x: '-50%', y: -10 }}
        transition={{ duration: 0.25 }}
        style={{
          position: 'absolute',
          top: compact ? 96 : 108,
          left: '50%',
          zIndex: 960,
          pointerEvents: 'none',
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          background: 'rgba(10,10,15,0.9)',
          border: `1px solid ${justJoined ? 'rgba(0,212,170,0.4)' : 'rgba(255,255,255,0.1)'}`,
          borderRadius: 999,
          padding: '6px 12px',
          boxShadow: '0 10px 26px rgba(0,0,0,0.32)',
          whiteSpace: 'nowrap',
        }}
      >
        <div
          style={{
            width: 6,
            height: 6,
            borderRadius: '50%',
            background: '#00d4aa',
            animation: `online-pulse ${justJoined ? 1 : 2.5}s ease-in-out infinite`,
          }}
        />
        <span style={{ fontSize: 11, fontFamily: 'DM Mono, monospace', color: '#d7d7e7', fontWeight: 600 }}>
          {label}
        </span>
      </motion.div>
    </AnimatePresence>
  )
}

function DiscordExitModal({ onClose, onJoinDiscord }) {
  const DISCORD_URL = 'https://discord.gg/RzjSqSqjxJ'
  const msg = 'Ninguém online aqui agora — mas nosso servidor do Discord tem gente toda hora.'

  function handleJoin() {
    window.open(DISCORD_URL, '_blank', 'noopener,noreferrer')
    onClose()
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9000,
        background: 'rgba(5,5,10,0.82)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        backdropFilter: 'blur(6px)',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose() }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        style={{
          background: 'rgba(14,14,22,0.98)',
          border: '1px solid rgba(255,255,255,0.08)',
          borderRadius: 22,
          width: '100%',
          maxWidth: 360,
          overflow: 'hidden',
          boxShadow: '0 32px 80px rgba(0,0,0,0.7)',
        }}
      >
        {/* top accent */}
        <div style={{ height: 3, background: 'linear-gradient(90deg, #5865F2, #7289DA, #00d4aa)' }} />

        <div style={{ padding: '20px 20px 22px' }}>
          {/* header */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {/* Discord logo SVG */}
              <div style={{
                width: 38, height: 38, borderRadius: 12,
                background: 'rgba(88,101,242,0.18)',
                border: '1px solid rgba(88,101,242,0.35)',
                display: 'grid', placeItems: 'center', flexShrink: 0,
              }}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.03.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 13.995 13.995 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" fill="#5865F2"/>
                </svg>
              </div>
              <div>
                <p style={{ margin: 0, fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 15, color: '#f4f4fb' }}>
                  Servidor do ZoneChat
                </p>
                <p style={{ margin: '1px 0 0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', color: '#7a7a9a' }}>
                  discord.gg/RzjSqSqjxJ
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#7a7a9a', padding: 2, display: 'flex' }}
            >
              <X size={16} />
            </button>
          </div>

          {/* message bubble */}
          <div style={{
            background: 'rgba(88,101,242,0.08)',
            border: '1px solid rgba(88,101,242,0.2)',
            borderRadius: 14,
            padding: '12px 14px',
            marginBottom: 16,
          }}>
            <p style={{
              margin: 0,
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 13,
              lineHeight: 1.55,
              color: '#d4d4f0',
            }}>
              {msg}
            </p>
          </div>

          {/* stats row */}
          <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
            {[
              { label: 'Comunidade', value: 'crescendo' },
              { label: 'Gratuito', value: '100%' },
            ].map(({ label, value }) => (
              <div key={label} style={{
                flex: 1,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(255,255,255,0.07)',
                borderRadius: 12,
                padding: '9px 10px',
                textAlign: 'center',
              }}>
                <p style={{ margin: 0, fontFamily: 'DM Mono, monospace', fontSize: 13, fontWeight: 700, color: '#e8e8f0' }}>{value}</p>
                <p style={{ margin: '2px 0 0', fontFamily: 'DM Sans, sans-serif', fontSize: 10, color: '#7a7a9a' }}>{label}</p>
              </div>
            ))}
          </div>

          {/* actions */}
          <button
            onClick={handleJoin}
            style={{
              width: '100%',
              height: 46,
              borderRadius: 14,
              border: '1px solid rgba(88,101,242,0.5)',
              background: 'linear-gradient(135deg, #5865F2, #4752C4)',
              color: '#fff',
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 14,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              boxShadow: '0 12px 32px rgba(88,101,242,0.3)',
              marginBottom: 10,
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none"><path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.03.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 13.995 13.995 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" fill="white"/></svg>
            Entrar no servidor
          </button>

          <button
            onClick={onClose}
            style={{
              width: '100%',
              height: 38,
              borderRadius: 12,
              border: '1px solid rgba(255,255,255,0.07)',
              background: 'transparent',
              color: '#7a7a9a',
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Voltar ao mapa
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

function calcAreaKm2(bounds) {
  const latDiff = bounds.north - bounds.south
  const lngDiff = bounds.east - bounds.west
  const centerLat = (bounds.north + bounds.south) / 2
  return latDiff * 111 * lngDiff * 111 * Math.cos((centerLat * Math.PI) / 180)
}

function getScale(bounds) {
  const km2 = calcAreaKm2(bounds)
  if (km2 < 50)       return { label: 'Bairro',     color: '#00d4aa', km2 }
  if (km2 < 1000)     return { label: 'Cidade',     color: '#6c63ff', km2 }
  if (km2 < 50000)    return { label: 'Estado',     color: '#ffa94d', km2 }
  if (km2 < 1000000)  return { label: 'País',       color: '#ff6b6b', km2 }
  if (km2 < 10000000) return { label: 'Continente', color: '#f06595', km2 }
  return                     { label: 'Mundo',      color: '#888780', km2 }
}

function calcOverlap(myB, oB) {
  const latN = Math.min(myB.north, oB.north), latS = Math.max(myB.south, oB.south)
  const lngE = Math.min(myB.east, oB.east),   lngW = Math.max(myB.west, oB.west)
  if (latN <= latS || lngE <= lngW) return 0
  const inter = (latN - latS) * (lngE - lngW)
  const myArea = (myB.north - myB.south) * (myB.east - myB.west)
  const otherArea = (oB.north - oB.south) * (oB.east - oB.west)
  const myCoverage = myArea > 0 ? inter / myArea : 0
  const otherCoverage = otherArea > 0 ? inter / otherArea : 0
  return Math.max(myCoverage, otherCoverage)
}

function validateBoundsSize(bounds, type, profile) {
  const km2 = calcAreaKm2(bounds)
  const premium = hasPremium(profile)
  const adminBypass = hasAdminGroupBypass(profile)
  const min = type === 'group' ? MIN_GROUP_KM2 : MIN_ZONE_KM2
  const max = type === 'group'
    ? (adminBypass ? ADMIN_MAX_GROUP_KM2 : (premium ? PREMIUM_MAX_GROUP_KM2 : FREE_MAX_GROUP_KM2))
    : (premium ? PREMIUM_MAX_ZONE_KM2 : FREE_MAX_ZONE_KM2)

  if (km2 < min) {
    return {
      ok: false,
      message: `Área muito pequena. Selecione pelo menos ${formatKm2(min)}.`,
    }
  }

  if (km2 > max) {
    return {
      ok: false,
      message: `Área muito grande (${formatKm2(km2)}). Limite ${premium ? 'premium' : 'grátis'}: ${formatKm2(max)}.`,
    }
  }

  return { ok: true, km2 }
}

// Força Leaflet a recalcular tamanho após montar
function MapFit() {
  const map = useMap()
  useEffect(() => {
    const fit = () => {
      map.invalidateSize()
      // Ajusta zoom para cobrir toda a largura da tela
      map.fitBounds(WORLD_BOUNDS, { padding: [0, 0], animate: false })
      map.panInsideBounds(WORLD_BOUNDS, { animate: false })
    }
    const t1 = setTimeout(fit, 50)
    const t2 = setTimeout(fit, 300)
    window.addEventListener('resize', fit)
    return () => { clearTimeout(t1); clearTimeout(t2); window.removeEventListener('resize', fit) }
  }, [map])
  return null
}

function MapSearchFocus({ target }) {
  const map = useMap()

  useEffect(() => {
    if (!target) return
    if (target.bounds) {
      map.flyToBounds(
        [
          [target.bounds.south, target.bounds.west],
          [target.bounds.north, target.bounds.east],
        ],
        { padding: [36, 36], animate: true }
      )
      return
    }
    if (Number.isFinite(target.lat) && Number.isFinite(target.lng)) {
      map.flyTo([target.lat, target.lng], 14, { animate: true })
    }
  }, [map, target])

  return null
}

function SelectionLayer({ active, onSelectionDone, color = '#6c63ff' }) {
  const map = useMap()
  const startRef = useRef(null)
  const isDraggingRef = useRef(false)
  const [start, setStart] = useState(null)
  const [current, setCurrent] = useState(null)

  function clientToLatLng(clientX, clientY) {
    const rect = map.getContainer().getBoundingClientRect()
    return map.containerPointToLatLng([clientX - rect.left, clientY - rect.top])
  }

  function finish(s, end) {
    const latDiff = Math.abs(s.lat - end.lat)
    const lngDiff = Math.abs(s.lng - end.lng)
    if (latDiff > 0.005 && lngDiff > 0.005) {
      onSelectionDone({
        north: Math.max(s.lat, end.lat),
        south: Math.min(s.lat, end.lat),
        east: Math.max(s.lng, end.lng),
        west: Math.min(s.lng, end.lng),
      })
    } else {
      toast.info('Arraste mais para criar uma área maior')
    }
    startRef.current = null
    isDraggingRef.current = false
    setStart(null)
    setCurrent(null)
  }

  // Reset when deactivated
  useEffect(() => {
    if (!active) {
      startRef.current = null
      isDraggingRef.current = false
      setStart(null)
      setCurrent(null)
    }
  }, [active])

  // ── Overlay touch handlers (attached directly to DOM, bypass Leaflet) ──
  useEffect(() => {
    if (!active) return
    const container = map.getContainer()

    function onTouchStart(e) {
      if (e.touches.length !== 1) return
      e.preventDefault()
      e.stopPropagation()
      const t = e.touches[0]
      const pt = clientToLatLng(t.clientX, t.clientY)
      startRef.current = pt
      isDraggingRef.current = false
      setStart(pt)
      setCurrent(pt)
    }

    function onTouchMove(e) {
      if (!startRef.current || e.touches.length !== 1) return
      e.preventDefault()
      e.stopPropagation()
      const t = e.touches[0]
      const pt = clientToLatLng(t.clientX, t.clientY)
      isDraggingRef.current = true
      setCurrent(pt)
    }

    function onTouchEnd(e) {
      if (!startRef.current) return
      e.preventDefault()
      e.stopPropagation()
      if (!isDraggingRef.current) {
        // Tap without drag — cancel silently (user just tapped)
        startRef.current = null
        isDraggingRef.current = false
        setStart(null)
        setCurrent(null)
        return
      }
      const t = e.changedTouches[0]
      finish(startRef.current, clientToLatLng(t.clientX, t.clientY))
    }

    // { capture: true } ensures we get events before Leaflet does
    container.addEventListener('touchstart', onTouchStart, { passive: false, capture: true })
    container.addEventListener('touchmove',  onTouchMove,  { passive: false, capture: true })
    container.addEventListener('touchend',   onTouchEnd,   { passive: false, capture: true })

    return () => {
      container.removeEventListener('touchstart', onTouchStart, { capture: true })
      container.removeEventListener('touchmove',  onTouchMove,  { capture: true })
      container.removeEventListener('touchend',   onTouchEnd,   { capture: true })
    }
  }, [active, map])

  // ── Desktop mouse handlers via Leaflet events ──
  useMapEvents({
    mousedown(e) {
      if (!active || e.originalEvent.button !== 0) return
      map.dragging.disable()
      startRef.current = e.latlng
      setStart(e.latlng)
      setCurrent(e.latlng)
    },
    mousemove(e) {
      if (!active || !startRef.current) return
      setCurrent(e.latlng)
    },
    mouseup(e) {
      if (!active || !startRef.current) return
      map.dragging.enable()
      finish(startRef.current, e.latlng)
    },
  })

  if (!start || !current) return null
  return (
    <Rectangle
      bounds={[
        [Math.min(start.lat, current.lat), Math.min(start.lng, current.lng)],
        [Math.max(start.lat, current.lat), Math.max(start.lng, current.lng)],
      ]}
      pathOptions={{ color, weight: 2, fillColor: color, fillOpacity: 0.15 }}
    />
  )
}

// Escuta clique no mapa só quando o usuário está no modo de colocar foto —
// independente do state de mapMode (select/group/navigate), pra não mexer
// no fluxo de desenhar zona/grupo que já existe.
function ClaimSlotClickCatcher({ active, onPick }) {
  useMapEvents({
    click(e) {
      if (!active) return
      onPick({ lat: e.latlng.lat, lng: e.latlng.lng })
    },
  })
  return null
}

function NavGuard({ active }) {
  const map = useMap()
  useEffect(() => {
    const container = map.getContainer()
    // Also find the pane that leaflet uses for touch handling
    const panes = container.querySelectorAll('.leaflet-map-pane, .leaflet-tile-pane')
    if (active) {
      map.dragging.enable()
      map.touchZoom.enable()
      map.doubleClickZoom.enable()
      map.scrollWheelZoom.enable()
      container.style.touchAction = 'auto'
      panes.forEach(p => { p.style.touchAction = 'auto' })
    } else {
      map.dragging.disable()
      map.touchZoom.disable()
      map.doubleClickZoom.disable()
      map.scrollWheelZoom.disable()
      // 'none' blocks native pan/pinch so our touch handlers work cleanly
      container.style.touchAction = 'none'
      panes.forEach(p => { p.style.touchAction = 'none' })
    }
    return () => {
      map.dragging.enable()
      map.touchZoom.enable()
      map.doubleClickZoom.enable()
      map.scrollWheelZoom.enable()
      container.style.touchAction = 'auto'
      panes.forEach(p => { p.style.touchAction = 'auto' })
    }
  }, [active, map])
  return null
}

function MyZoneLayer({ zone, mode = 'normal' }) {
  if (!zone) return null
  const meta = ZONE_MODES[mode] || ZONE_MODES.normal
  return <Rectangle bounds={[[zone.south, zone.west], [zone.north, zone.east]]} pathOptions={{ color: meta.color, weight: 2, dashArray: '6 3', fillColor: meta.color, fillOpacity: mode === 'adult' ? 0.12 : 0.08 }} />
}

// Agrega zonas em celulas da grade grossa (usado so no fallback sem RPC).
function zonesToHeatmapCells(zones) {
  return Object.values(zones.reduce((acc, zone) => {
    const bounds = zone.bounds
    if (!bounds) return acc
    const lat = (bounds.north + bounds.south) / 2
    const lng = (bounds.east + bounds.west) / 2
    const cellLat = Math.floor(lat / HEATMAP_CELL_DEG) * HEATMAP_CELL_DEG + HEATMAP_CELL_DEG / 2
    const cellLng = Math.floor(lng / HEATMAP_CELL_DEG) * HEATMAP_CELL_DEG + HEATMAP_CELL_DEG / 2
    const key = `${cellLat}:${cellLng}`
    acc[key] = acc[key] || { lat: cellLat, lng: cellLng, count: 0 }
    acc[key].count += 1
    return acc
  }, {}))
}

function HeatmapLayer({ cells: cellList }) {
  if (!cellList.length) return null

  const cells = cellList

  const maxCount = Math.max(...Object.values(cells).map(cell => cell.count))

  return (
    <>
      {Object.values(cells).map(cell => {
        const intensity = cell.count / maxCount
        return (
          <Circle
            key={`${cell.lat}-${cell.lng}`}
            center={[cell.lat, cell.lng]}
            radius={220000 + intensity * 620000}
            interactive={false}
            pathOptions={{
              stroke: false,
              fillColor: intensity > 0.66 ? '#6c63ff' : intensity > 0.33 ? '#00d4aa' : '#74c0fc',
              fillOpacity: 0.04 + intensity * 0.12,
            }}
          />
        )
      })}
    </>
  )
}

function ModeControls({ mode, onChange }) {
  const btn = (id, Icon, activeColor, activeBorder, title) => (
    <motion.button
      whileTap={{ scale: 0.9 }}
      onClick={() => onChange(id)}
      title={title}
      style={{
        width: 46, height: 46, borderRadius: 14, border: '1px solid',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: mode === id ? activeColor : '#1a1a26',
        borderColor: mode === id ? activeBorder : '#2a2a3d',
        color: mode === id ? '#fff' : '#7a7a9a',
        boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
        cursor: 'pointer',
      }}
    >
      <Icon size={19} />
    </motion.button>
  )

  return (
    <div style={{ position: 'absolute', bottom: 20, right: 16, zIndex: 1000, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
      {btn('navigate', Move,      '#00d4aa', '#006655', 'Navegar')}
      {btn('select',   Crosshair, '#6c63ff', '#3d3880', 'Minha área')}
      {btn('group',    Users,     '#378ADD', '#185FA5', 'Criar grupo')}
      <span style={{ fontSize: 9, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: mode === 'select' ? '#6c63ff' : mode === 'group' ? '#378ADD' : '#00d4aa' }}>
        {mode === 'select' ? 'Área' : mode === 'group' ? 'Grupo' : 'Navegar'}
      </span>
    </div>
  )
}

function CreateGroupModal({ bounds, onConfirm, onCancel }) {
  const [name, setName] = useState('')
  const [maxMembers, setMaxMembers] = useState(50)
  const [topic, setTopic] = useState('geral')
  const [requiresApproval, setRequiresApproval] = useState(false)
  const scale = getScale(bounds)

  return (
    <div style={{ position: 'absolute', inset: 0, zIndex: 2000, background: 'rgba(10,10,15,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <motion.div initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        style={{ background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 20, padding: 24, width: '100%', maxWidth: 340 }}>
        <h2 style={{ fontFamily: 'Syne, sans-serif', fontWeight: 700, fontSize: 17, color: '#e8e8f0', marginBottom: 4 }}>Criar grupo</h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 18 }}>
          <div style={{ background: scale.color + '20', border: `1px solid ${scale.color}50`, borderRadius: 99, padding: '3px 10px', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: scale.color }}>
            {scale.label}
          </div>
          <span style={{ fontSize: 11, color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif' }}>
            ~{scale.km2 < 1000 ? Math.round(scale.km2) + ' km²' : Math.round(scale.km2 / 1000) + 'k km²'}
          </span>
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={{ fontSize: 12, color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', display: 'block', marginBottom: 6 }}>Nome do grupo</label>
          <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={`Grupo de ${scale.label}`} maxLength={40} autoFocus className="input-field" />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={{ fontSize: 12, color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', display: 'block', marginBottom: 8 }}>Tag</label>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {GROUP_TOPICS.map(t => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTopic(t.id)}
                style={{
                  border: `1px solid ${topic === t.id ? '#378ADD' : '#2a2a3d'}`,
                  background: topic === t.id ? 'rgba(55,138,221,0.18)' : 'rgba(255,255,255,0.03)',
                  color: topic === t.id ? '#74c0fc' : '#9a9ab0',
                  borderRadius: 999,
                  padding: '5px 9px',
                  fontSize: 11,
                  fontFamily: 'DM Sans, sans-serif',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div style={{ marginBottom: 20 }}>
          <label style={{ fontSize: 12, color: '#7a7a9a', fontFamily: 'DM Sans, sans-serif', display: 'block', marginBottom: 6 }}>
            Limite: <strong style={{ color: '#e8e8f0' }}>{maxMembers}</strong> membros
          </label>
          <input type="range" min={10} max={100} step={10} value={maxMembers} onChange={e => setMaxMembers(Number(e.target.value))} style={{ width: '100%' }} />
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 20, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={requiresApproval}
            onChange={(e) => setRequiresApproval(e.target.checked)}
            style={{ width: 16, height: 16, accentColor: '#6c63ff' }}
          />
          <span style={{ fontSize: 12, color: '#d8d8e4', fontFamily: 'DM Sans, sans-serif' }}>
            Aprovar manualmente quem entra
          </span>
        </label>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onCancel} className="btn-ghost flex-1">Cancelar</button>
          <button onClick={() => onConfirm({ name: name.trim() || `Grupo de ${scale.label}`, maxMembers, scale: scale.label.toLowerCase(), topic, requiresApproval })} className="btn-primary flex-1">Criar</button>
        </div>
      </motion.div>
    </div>
  )
}

function ZoneResultCard({ result, alertEnabled, onToggleAlert, onClose, onOpenPeople, onOpenGroups, onCreateGroup }) {
  if (!result) return null
  return (
    <motion.div
      initial={{ opacity: 0, x: '-50%', y: 16 }}
      animate={{ opacity: 1, x: '-50%', y: 0 }}
      exit={{ opacity: 0, x: '-50%', y: 16 }}
      style={{ position: 'absolute', left: '50%', bottom: 86, zIndex: 1100, width: 'calc(100% - 32px)', maxWidth: 380 }}
    >
      <div style={{ background: 'rgba(26,26,38,0.98)', border: '1px solid #2a2a3d', borderRadius: 18, padding: 14, boxShadow: '0 16px 50px rgba(0,0,0,0.45)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
          <div>
            <p style={{ margin: 0, color: '#e8e8f0', fontSize: 14, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>Zona pronta</p>
            <p style={{ margin: '3px 0 0', color: '#7a7a9a', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
              {result.scaleLabel} · {result.expiresLabel}
            </p>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 0, color: '#7a7a9a', cursor: 'pointer', padding: 2 }}>
            <X size={15} />
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 12 }}>
          <div style={{ background: 'rgba(0,212,170,0.08)', border: '1px solid rgba(0,212,170,0.18)', borderRadius: 12, padding: 10 }}>
            <p style={{ margin: 0, color: '#00d4aa', fontSize: 18, fontFamily: 'DM Mono, monospace', fontWeight: 700 }}>{result.peopleCount}</p>
            <p style={{ margin: 0, color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>pessoas na área</p>
          </div>
          <div style={{ background: 'rgba(55,138,221,0.08)', border: '1px solid rgba(55,138,221,0.18)', borderRadius: 12, padding: 10 }}>
            <p style={{ margin: 0, color: '#74c0fc', fontSize: 18, fontFamily: 'DM Mono, monospace', fontWeight: 700 }}>{result.groupCount}</p>
            <p style={{ margin: 0, color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>grupos cruzando</p>
          </div>
        </div>
        {result.todayCount > 0 && (
          <div style={{ marginTop: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: 12, padding: '10px 11px' }}>
            <p style={{ margin: 0, color: '#e8e8f0', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>
              {result.todayCount} pessoa{result.todayCount !== 1 ? 's' : ''} passou{result.todayCount !== 1 ? 'ram' : ''} por essa área hoje
            </p>
            <p style={{ margin: '2px 0 0', color: '#9a9ab0', fontSize: 11, fontFamily: 'DM Sans, sans-serif' }}>
              Se estiver vazio agora, vale voltar nessa mesma área mais tarde.
            </p>
          </div>
        )}
        <button
          onClick={onToggleAlert}
          type="button"
          style={{
            marginTop: 10,
            width: '100%',
            height: 40,
            borderRadius: 12,
            border: `1px solid ${alertEnabled ? 'rgba(0,212,170,0.35)' : 'rgba(255,255,255,0.08)'}`,
            background: alertEnabled ? 'rgba(0,212,170,0.08)' : 'rgba(255,255,255,0.03)',
            color: alertEnabled ? '#00d4aa' : '#d7d7e7',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontFamily: 'DM Sans, sans-serif',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {alertEnabled ? <BellRing size={15} /> : <Bell size={15} />}
          {alertEnabled ? 'Avisando quando alguém entrar nessa área' : 'Avisar quando alguém entrar nessa área'}
        </button>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button onClick={onOpenPeople} className="btn-primary flex-1">Ver pessoas</button>
          <button onClick={result.groupCount > 0 ? onOpenGroups : onCreateGroup} className="btn-ghost flex-1">
            {result.groupCount > 0 ? 'Ver grupos' : 'Criar grupo'}
          </button>
        </div>
      </div>
    </motion.div>
  )
}

function FirstZoneTutorial({ zoneMode, compact, onStartSelect, onClose, onJoinActive }) {
  const [activeZone, setActiveZone] = useState(null)
  const [loadingActive, setLoadingActive] = useState(true)

  useEffect(() => {
    async function fetchActive() {
      try {
        const { data } = await supabase
          .from('zones')
          .select('user_id, bounds, zone_mode, profiles(username)')
          .eq('is_active', true)
          .eq('zone_mode', 'normal')
          .limit(10)
        if (data?.length) {
          const random = data[Math.floor(Math.random() * data.length)]
          setActiveZone(random)
        }
      } catch { /* silently ignore */ }
      finally { setLoadingActive(false) }
    }
    fetchActive()
  }, [])

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      style={{ position: 'absolute', bottom: compact ? 112 : 84, left: 0, right: 0, marginLeft: 'auto', marginRight: 'auto', zIndex: 1200, width: compact ? 'calc(100% - 32px)' : 'calc(100% - 24px)', maxWidth: compact ? 340 : 390 }}
    >
      <div style={{ background: 'rgba(12,12,18,0.98)', border: '1px solid rgba(108,99,255,0.25)', borderRadius: 20, boxShadow: '0 20px 60px rgba(0,0,0,0.48)', overflow: 'hidden' }}>
        <div style={{ height: 4, background: 'linear-gradient(90deg, #6c63ff, #00d4aa)' }} />
        <div style={{ padding: 16 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
            <div>
              <p style={{ margin: 0, color: '#00d4aa', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 800 }}>PRIMEIRO USO</p>
              <h3 style={{ margin: '4px 0 0', color: '#f4f4fb', fontSize: 17, lineHeight: 1.15, fontFamily: 'Syne, sans-serif', fontWeight: 700 }}>
                Como selecionar sua área
              </h3>
            </div>
            <button onClick={onClose} style={{ background: 'transparent', border: 0, color: '#7a7a9a', cursor: 'pointer', padding: 2, display: 'flex' }}>
              <X size={16} />
            </button>
          </div>

          <div style={{ display: 'grid', gap: 10, marginTop: 14 }}>
            {[
              { n: '1', title: 'Toque em Área', body: 'Use o botão com mira roxa no canto inferior direito para entrar no modo de seleção.' },
              { n: '2', title: 'Arraste no mapa', body: `Desenhe um retângulo onde você quer encontrar gente em ${zoneMode === 'adult' ? 'modo +18' : 'modo conversa'}.` },
              { n: '3', title: 'Acompanhe o movimento', body: 'Depois de salvar, você verá pessoas, grupos e quantas pessoas passaram por essa área hoje.' },
            ].map(step => (
              <div key={step.n} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: 14, padding: 10 }}>
                <div style={{ width: 24, height: 24, borderRadius: 999, background: 'rgba(108,99,255,0.18)', color: '#9f99ff', display: 'grid', placeItems: 'center', fontSize: 11, fontFamily: 'DM Mono, monospace', fontWeight: 700, flexShrink: 0 }}>
                  {step.n}
                </div>
                <div>
                  <p style={{ margin: 0, color: '#f4f4fb', fontSize: 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 700 }}>{step.title}</p>
                  <p style={{ margin: '2px 0 0', color: '#a7a7bc', fontSize: 11, lineHeight: 1.45, fontFamily: 'DM Sans, sans-serif' }}>{step.body}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Zona ativa para entrar direto */}
          {!loadingActive && activeZone && onJoinActive && (
            <div style={{ marginTop: 12, background: 'rgba(0,212,170,0.07)', border: '1px solid rgba(0,212,170,0.2)', borderRadius: 14, padding: '10px 12px' }}>
              <p style={{ margin: '0 0 2px', fontSize: 11, fontFamily: 'DM Sans, sans-serif', fontWeight: 700, color: '#00d4aa' }}>
                🟢 Área com gente agora
              </p>
              <p style={{ margin: '0 0 10px', fontSize: 11, fontFamily: 'DM Sans, sans-serif', color: '#a7a7bc', lineHeight: 1.4 }}>
                Tem uma zona ativa com pessoas. Quer entrar direto nessa região?
              </p>
              <button
                onClick={() => onJoinActive(activeZone.bounds)}
                style={{
                  width: '100%', height: 36, borderRadius: 10,
                  border: '1px solid rgba(0,212,170,0.35)',
                  background: 'rgba(0,212,170,0.12)',
                  color: '#00d4aa',
                  fontFamily: 'DM Sans, sans-serif', fontSize: 12, fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Entrar nessa área
              </button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, marginTop: 12, flexDirection: compact ? 'column' : 'row' }}>
            <button onClick={onStartSelect} className="btn-primary flex-1">Selecionar minha área</button>
            <button onClick={onClose} className="btn-ghost" style={{ width: compact ? '100%' : undefined }}>Entendi</button>
          </div>
        </div>
      </div>
    </motion.div>
  )
}

export default function MapPage({ profile, myZone, setMyZone, setMyZoneMode, setNearbyPeople, onAreaQueueCountChange, onOpenPeople, onOpenGroup, presenceMap }) {
  const [mapMode, setMapMode] = useState('navigate')
  const [zoneMode, setZoneMode] = useState('normal')
  const [showTip, setShowTip] = useState(() => !readTutorialDone())
  const [loadingZone, setLoadingZone] = useState(false)
  const [pendingGroupBounds, setPendingGroupBounds] = useState(null)
  const [pendingAdultBounds, setPendingAdultBounds] = useState(null)
  const [zoneResult, setZoneResult] = useState(null)
  const [showPremiumModal, setShowPremiumModal] = useState(false)
  const [pickingSlotPoint, setPickingSlotPoint] = useState(false) // modo "toque no mapa pra colocar foto"
  const [claimingSlotAt, setClaimingSlotAt] = useState(null) // { lat, lng } | null — ponto escolhido, abre o modal
  const [pickingEventPoint, setPickingEventPoint] = useState(false) // modo "toque no mapa pra marcar evento"
  const [creatingEventAt, setCreatingEventAt] = useState(null) // { lat, lng } | null — ponto escolhido, abre o modal
  const [pickingSponsorPoint, setPickingSponsorPoint] = useState(false) // modo "toque no mapa pra anunciar"
  const [sponsoringAt, setSponsoringAt] = useState(null) // { lat, lng } | null — ponto escolhido, abre o checkout
  const [editingEvent, setEditingEvent] = useState(null) // evento sendo editado pelo dono | null
  const [heatmapCells, setHeatmapCells] = useState([])
  const [myZoneExpiresAt, setMyZoneExpiresAt] = useState(null)
  const [myZoneStartedAt, setMyZoneStartedAt] = useState(null)
  const [freeChangesLeft, setFreeChangesLeft] = useState(FREE_ZONE_CHANGES_START)
  const [anyActiveZoneExists, setAnyActiveZoneExists] = useState(false)
  const [hasZoneMatches, setHasZoneMatches] = useState(false)
  const [todayAreaCount, setTodayAreaCount] = useState(0)
  const [areaAlertEnabled, setAreaAlertEnabled] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchError, setSearchError] = useState('')
  const [searchTarget, setSearchTarget] = useState(null)
  const [searchHint, setSearchHint] = useState('')
  const [showDiscordModal, setShowDiscordModal] = useState(false)
  const discordShownRef = useRef(false)
  const lastZoneWasEmptyRef = useRef(false)  // true quando zona foi salva com 0 pessoas
  const noMatchBonusGrantedRef = useRef(false)

  // Discord modal
  const DISCORD_SHOWN_KEY = 'zonechat-discord-exit-shown'
  const idleTimerRef = useRef(null)

  function triggerDiscordModal() {
    if (discordShownRef.current) return
    if (sessionStorage.getItem(DISCORD_SHOWN_KEY)) return
    discordShownRef.current = true
    sessionStorage.setItem(DISCORD_SHOWN_KEY, '1')
    setShowDiscordModal(true)
  }

  // Desktop: exit intent via mouse saindo pelo topo
  useEffect(() => {
    if (sessionStorage.getItem(DISCORD_SHOWN_KEY)) return
    const isMobile = window.matchMedia('(pointer: coarse)').matches
    if (isMobile) return
    function handleMouseLeave(e) {
      if (e.clientY <= 8) triggerDiscordModal()
    }
    document.addEventListener('mouseleave', handleMouseLeave)
    return () => document.removeEventListener('mouseleave', handleMouseLeave)
  }, [])

  // Mobile: chama esta função logo após salvar zona com 0 pessoas
  function startDiscordIdleTimer() {
    if (sessionStorage.getItem(DISCORD_SHOWN_KEY)) return
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current)

    let timerId = null

    function arm() {
      if (timerId) clearTimeout(timerId)
      timerId = setTimeout(() => {
        triggerDiscordModal()
        cleanup()
      }, 5000)
      idleTimerRef.current = timerId
    }

    function onTouch() { arm() }

    function cleanup() {
      if (timerId) clearTimeout(timerId)
      window.removeEventListener('touchstart', onTouch)
      window.removeEventListener('touchmove', onTouch)
    }

    arm() // começa o contador imediatamente
    window.addEventListener('touchstart', onTouch, { passive: true })
    window.addEventListener('touchmove', onTouch, { passive: true })
  }
  const isCompactMapUi = typeof window !== 'undefined' && window.innerWidth <= 560
  const isSelecting = !pendingAdultBounds && (mapMode === 'select' || mapMode === 'group')
  const zoneMeta = ZONE_MODES[zoneMode] || ZONE_MODES.normal
  const zoneRemainingMs = myZoneExpiresAt ? Math.max(0, new Date(myZoneExpiresAt).getTime() - now) : 0
  const zoneAgeMs = myZoneStartedAt ? Math.max(0, now - new Date(myZoneStartedAt).getTime()) : 0
  const canEarnNoMatchChange = Boolean(myZone && !hasZoneMatches && zoneAgeMs >= NO_MATCH_BONUS_AFTER_MIN * 60 * 1000)
  const availableFreeChanges = hasPremium(profile) ? Infinity : freeChangesLeft + (canEarnNoMatchChange && freeChangesLeft === 0 ? 1 : 0)
  // Travado apenas se sem trocas E ainda existe zona com tempo restante no banco (qualquer modo)
  // Se todas as zonas expiraram, libera normalmente
  const zoneLocked = Boolean(
    !hasPremium(profile) && availableFreeChanges <= 0 && anyActiveZoneExists
  )

  useEffect(() => {
    loadMyZone()
  }, [zoneMode])

  // Lê ?z=north,south,east,west da URL e seta a zona automaticamente (convite de zona)
  const zoneParamHandled = useRef(false)
  useEffect(() => {
    if (zoneParamHandled.current) return
    const params = new URLSearchParams(window.location.search)
    const z = params.get('z')
    if (!z) return
    const parts = z.split(',').map(Number)
    if (parts.length !== 4 || parts.some(isNaN)) return
    const [north, south, east, west] = parts
    if (north <= south || east <= west) return
    zoneParamHandled.current = true
    params.delete('z')
    const next = `${window.location.pathname}${params.toString() ? `?${params}` : ''}`
    window.history.replaceState({}, '', next)
    setTimeout(() => handleSelectionDone({ north, south, east, west }), 600)
  }, [profile?.id])

  useEffect(() => {
    const storedAlert = readAreaAlert(profile?.id)
    if (!storedAlert?.enabled || storedAlert?.zoneMode !== zoneMode || !myZone) {
      setAreaAlertEnabled(false)
      return
    }
    setAreaAlertEnabled(getBoundsSignature(storedAlert.bounds, storedAlert.zoneMode) === getBoundsSignature(myZone, zoneMode))
  }, [profile?.id, myZone, zoneMode])

  useEffect(() => {
    // Sem realtime em `zones`: cada mudanca de zona de qualquer usuario fazia todos os
    // clientes baixarem o heatmap de novo. Polling lento + pausa com a aba oculta basta.
    loadHeatmapZones()
    return startVisiblePolling(loadHeatmapZones, HEATMAP_REFRESH_MS)
  }, [])

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(interval)
  }, [])

 useEffect(() => {
  if (!canEarnNoMatchChange || freeChangesLeft > 0 || hasZoneMatches || !myZone) {
    noMatchBonusGrantedRef.current = false
    return
  }
  if (noMatchBonusGrantedRef.current) return
  noMatchBonusGrantedRef.current = true

  let cancelled = false

  async function grantBonus() {
    const latestMatches = await fetchNearby(myZone)
    if (cancelled) return
    if ((latestMatches?.length || 0) > 0) {
      setHasZoneMatches(true)
      return
    }
    setFreeChangesLeft(1)
    await supabase.from('zones').update({ free_changes_left: 1 }).eq('user_id', profile.id).eq('zone_mode', zoneMode)
    toast.info('Nenhuma pessoa encontrada nessa zona. Liberamos mais 1 troca grátis.', { duration: 3000 })
  }

  grantBonus()
  return () => { cancelled = true }
}, [myZone, hasZoneMatches, freeChangesLeft, canEarnNoMatchChange, profile.id, zoneMode])

  useEffect(() => {
    if (!myZone) {
      setTodayAreaCount(0)
      return
    }
    fetchTodayAreaCount(myZone)
  }, [myZone, zoneMode])

  useEffect(() => {
    if (!myZone || !areaAlertEnabled) return
    return startVisiblePolling(() => {
      checkAreaAlert(myZone)
    }, AREA_ALERT_POLL_MS)
  }, [myZone, areaAlertEnabled, zoneMode, profile?.id])

  async function loadMyZone() {
    // Busca TODAS as zonas do usuário (ambos os modos) pra calcular limites globais
    let { data: allZones, error: allError } = await supabase
      .from('zones')
      .select('*')
      .eq('user_id', profile.id)
    if (allError && String(allError.message || '').includes('zone_mode')) {
      ;({ data: allZones } = await supabase.from('zones').select('*').eq('user_id', profile.id))
    }

    // Limpa zonas expiradas do banco e remove duplicatas (mesmo user_id+zone_mode),
    // mantendo apenas a mais recente de cada modo — isso evita o erro "multiple rows returned"
    const now = Date.now()
    const expiredIds = (allZones || [])
      .filter(z => z.expires_at && new Date(z.expires_at).getTime() < now)
      .map(z => z.id)
    if (expiredIds.length > 0) {
      await supabase.from('zones').delete().in('id', expiredIds)
      allZones = (allZones || []).filter(z => !expiredIds.includes(z.id))
    }
    // Dedup: por user_id+zone_mode, guarda só o mais recente
    const byMode = {}
    for (const z of (allZones || [])) {
      const mode = z.zone_mode || 'normal'
      if (!byMode[mode] || new Date(z.created_at) > new Date(byMode[mode].created_at)) {
        byMode[mode] = z
      }
    }
    const keepIds = Object.values(byMode).map(z => z.id)
    const dupIds = (allZones || []).map(z => z.id).filter(id => !keepIds.includes(id))
    if (dupIds.length > 0) {
      await supabase.from('zones').delete().in('id', dupIds)
      allZones = (allZones || []).filter(z => !dupIds.includes(z.id))
    }

    const allActive = (allZones || []).filter(isActiveRecord)
    const data = allActive.find(z => (z.zone_mode || 'normal') === zoneMode) || null
    const zonesWithTimeLeft = allActive.filter(z => getRemainingMs(z.expires_at) > 0)
    setAnyActiveZoneExists(zonesWithTimeLeft.length > 0)

    // Trocas globais: usa o menor free_changes_left entre todas as zonas ativas
    // Isso impede que alternar entre modos resete o contador
    const globalFreeChanges = allActive.length > 0
      ? Math.min(...allActive.map(z => Number.isFinite(z.free_changes_left) ? z.free_changes_left : FREE_ZONE_CHANGES_START))
      : FREE_ZONE_CHANGES_START

    // Se qualquer zona ainda está dentro do período de lock (4h), considera travado
    const anyLocked = allActive.some(z => {
      if (hasPremium(profile)) return false
      const remaining = getRemainingMs(z.expires_at)
      return remaining > 0 && (z.free_changes_left === 0 || z.has_matches)
    })

    if (data) {
      setMyZone(data.bounds)
      setMyZoneMode?.(data.zone_mode || zoneMode)
      setMyZoneExpiresAt(data.expires_at || null)
      setMyZoneStartedAt(getZoneStartedAt(data))
      setFreeChangesLeft(anyLocked ? 0 : globalFreeChanges)
      setHasZoneMatches(Boolean(data.has_matches))
      fetchNearby(data.bounds)
      fetchTodayAreaCount(data.bounds)
    } else if ((allZones || []).find(z => (z.zone_mode || 'normal') === zoneMode)) {
      // Zona expirada nesse modo
      await supabase.from('zones').update({ is_active: false }).eq('user_id', profile.id).eq('zone_mode', zoneMode)
      setMyZone(null)
      setMyZoneExpiresAt(null)
      setMyZoneStartedAt(null)
      setFreeChangesLeft(anyLocked ? 0 : globalFreeChanges)
      setHasZoneMatches(false)
    } else {
      setMyZone(null)
      setMyZoneExpiresAt(null)
      setMyZoneStartedAt(null)
      setFreeChangesLeft(anyLocked ? 0 : globalFreeChanges)
      setHasZoneMatches(false)
      setNearbyPeople([])
    }
  }

  async function loadHeatmapZones() {
    // Agregacao no servidor: devolve so as celulas (poucos KB). Fallback abaixo se o RPC nao existir.
    if (!heatmapRpcMissing) {
      const { data: cells, error: rpcError } = await supabase.rpc('get_heatmap_cells', { cell_deg: HEATMAP_CELL_DEG })
      if (!rpcError && Array.isArray(cells)) {
        setHeatmapCells(cells)
        return
      }
      heatmapRpcMissing = true
    }
    let { data, error } = await supabase
      .from('zones')
      .select('user_id, bounds, expires_at, is_active, zone_mode')
      .eq('is_active', true)
    if (error && String(error.message || '').includes('expires_at')) {
      ;({ data } = await supabase
        .from('zones')
        .select('user_id, bounds, is_active')
        .eq('is_active', true))
    }
    if (data) setHeatmapCells(zonesToHeatmapCells(data.filter(isActiveRecord)))
  }

  async function handleSelectionDone(bounds, options = {}) {
    setShowTip(false)
    writeTutorialDone()
    if (isCooldownActive(profile, ['zone_create', 'adult']) && (zoneMode === 'adult' || profile.cooldown_scope !== 'adult')) {
      toast.error(`Você está em cooldown: ${profile.cooldown_reason || 'ação temporariamente bloqueada'}`)
      setMapMode('navigate')
      return
    }
    // Checa trava ANTES de mostrar confirmação +18 — vale pra ambos os modos
    if (zoneLocked) {
      toast.info(`Limite de trocas atingido — libera em ${formatRemaining(zoneRemainingMs)}`)
      setShowPremiumModal(true)
      setMapMode('navigate')
      return
    }
    if (zoneMode === 'adult' && !options.skipAdultConfirm) {
      setPendingAdultBounds(bounds)
      return
    }
    const validation = validateBoundsSize(bounds, mapMode === 'group' ? 'group' : 'zone', profile)
    if (!validation.ok) {
      toast.error(validation.message)
      return
    }
    if (mapMode === 'group') { setPendingGroupBounds(bounds); return }
    setMapMode('navigate')
    setLoadingZone(true)
    const scale = getScale(bounds)
    // Considera "troca ativa" se há zona no modo atual ainda válida OU se freeChangesLeft
    // já foi reduzido antes (significa que houve troca em outro modo). Isso impede que
    // alternar normal↔+18 reponha o contador, pois myZone fica null ao mudar de modo.
    // Desconta troca se ainda há zona ativa com tempo restante em qualquer modo
    const usingFreeChange = anyActiveZoneExists && !hasPremium(profile)
    const nextFreeChangesLeft = usingFreeChange
      ? Math.max(0, availableFreeChanges - 1)
      : Math.min(freeChangesLeft, FREE_ZONE_CHANGES_START)
    const startedAt = new Date().toISOString()
    const zonePayload = {
      user_id: profile.id,
      zone_mode: zoneMode,
      bounds,
      center_lat: (bounds.north + bounds.south) / 2,
      center_lng: (bounds.east + bounds.west) / 2,
      is_active: true,
      updated_at: new Date().toISOString(),
      expires_at: hoursFromNow(hasPremium(profile) ? PREMIUM_ZONE_HOURS : FREE_ZONE_HOURS),
      locked_at: startedAt,
      free_changes_left: nextFreeChangesLeft,
      has_matches: false,
    }
    if (!hasPremium(profile)) {
      // Desativa apenas zonas de OUTROS modos — nunca a do modo atual,
      // senão o select logo abaixo nunca acha o registro existente e cria
      // uma nova zona com free_changes_left resetado para 2.
      await supabase
        .from('zones')
        .update({ is_active: false })
        .eq('user_id', profile.id)
        .neq('zone_mode', zoneMode)
    }
    let { data: existing, error: existingError } = await supabase
      .from('zones')
      .select('id, created_at')
      .eq('user_id', profile.id)
      .eq('zone_mode', zoneMode)
      .order('created_at', { ascending: false })
    // Se tiver duplicatas, apaga as mais antigas e fica só com a mais recente
    if (existing && existing.length > 1) {
      const toDelete = existing.slice(1).map(z => z.id)
      await supabase.from('zones').delete().in('id', toDelete)
      existing = [existing[0]]
    }
    const existingOne = existing?.[0] || null
    let error = existingError
    if (!error && existingOne?.id) {
      ;({ error } = await supabase.from('zones').update(zonePayload).eq('id', existingOne.id))
    } else if (!error) {
      ;({ error } = await supabase.from('zones').insert(zonePayload))
    }
    if (error && String(error.message || '').includes('zone_mode')) {
      const { zone_mode, ...fallbackPayload } = zonePayload
      ;({ error } = await supabase.from('zones').upsert(fallbackPayload, { onConflict: 'user_id' }))
    }
    if (error && ['expires_at', 'locked_at', 'free_changes_left', 'has_matches'].some(col => String(error.message || '').includes(col))) {
      const { expires_at, locked_at, free_changes_left, has_matches, zone_mode, ...fallbackPayload } = zonePayload
      ;({ error } = await supabase.from('zones').upsert(fallbackPayload, { onConflict: 'user_id' }))
    }
    setLoadingZone(false)
    if (error) { toast.error('Erro: ' + error.message); return }
    // Sincroniza free_changes_left em TODAS as zonas ativas do usuário sempre que salva.
    // Impede que alternar entre normal↔+18 resete o contador.
    await supabase
      .from('zones')
      .update({ free_changes_left: nextFreeChangesLeft })
      .eq('user_id', profile.id)
      .eq('is_active', true)
    setMyZone(bounds)
    setMyZoneMode?.(zoneMode)
    setMyZoneExpiresAt(zonePayload.expires_at)
    setMyZoneStartedAt(startedAt)
    setFreeChangesLeft(nextFreeChangesLeft)
    setHasZoneMatches(false)
    toast.success(`Zona ${zoneMeta.label} selecionada — ${scale.label} · expira em ${hasPremium(profile) ? PREMIUM_ZONE_HOURS : FREE_ZONE_HOURS}h`)
    const matched = await fetchNearby(bounds)
    const groupCount = await fetchGroupCount(bounds)
    const todayCount = await fetchTodayAreaCount(bounds)
    const peopleCount = matched?.length || 0
    setZoneResult({
      peopleCount,
      groupCount,
      todayCount,
      scaleLabel: scale.label,
      zoneMode,
      expiresLabel: hasPremium(profile) ? '24h ativa' : '4h ativa',
    })
    // Mobile: se não achou ninguém, inicia timer de 5s de inatividade → modal Discord
    if (peopleCount === 0 && window.matchMedia('(pointer: coarse)').matches) {
      startDiscordIdleTimer()
    }
    loadHeatmapZones()
  }

  function cancelAdultSelection() {
    setPendingAdultBounds(null)
    setMapMode('navigate')
  }

  async function confirmAdultSelection() {
    const bounds = pendingAdultBounds
    setPendingAdultBounds(null)
    if (!bounds) return
    await handleSelectionDone(bounds, { skipAdultConfirm: true })
  }

  async function fetchNearby(myBounds) {
    try {
      let { data: zones, error } = await supabase.from('zones').select('user_id, bounds, expires_at, is_active, zone_mode, profiles(id, username, avatar_color, avatar_url, gender, premium_until, is_premium, plan)').eq('is_active', true).eq('zone_mode', zoneMode).neq('user_id', profile.id)
      if (error && String(error.message || '').includes('expires_at')) {
        ;({ data: zones } = await supabase.from('zones').select('user_id, bounds, is_active, profiles(id, username, avatar_color, avatar_url, gender, premium_until, is_premium, plan)').eq('is_active', true).neq('user_id', profile.id))
      } else if (error && String(error.message || '').includes('zone_mode')) {
        ;({ data: zones } = await supabase.from('zones').select('user_id, bounds, expires_at, is_active, profiles(id, username, avatar_color, avatar_url, gender, premium_until, is_premium, plan)').eq('is_active', true).neq('user_id', profile.id))
      }
      if (!zones) return []
      const matched = zones.filter(z => isActiveRecord(z) && z.profiles && z.bounds).map(z => {
        const overlap = calcOverlap(myBounds, z.bounds)
        const scale = getScale(z.bounds)
        return { ...z.profiles, overlap, zone_mode: z.zone_mode || zoneMode, intent: z.zone_mode || zoneMode, scaleLabel: scale.label, scaleColor: scale.color, isPremiumHighlight: hasPremium(z.profiles) }
      }).filter(p => p.overlap >= OVERLAP_THRESHOLD)
      const sortedMatched = sortNearbyPeopleList(matched)
      setNearbyPeople(sortedMatched)
      const matchedAnyone = sortedMatched.length > 0
      setHasZoneMatches(matchedAnyone)
      if (matchedAnyone) {
        setFreeChangesLeft(0)
        supabase.from('zones').update({ has_matches: true, free_changes_left: 0 }).eq('user_id', profile.id).eq('zone_mode', zoneMode)
      }
      return sortedMatched
    } catch (err) {
      console.error('fetchNearby:', err)
      return []
    }
  }

  async function fetchGroupCount(bounds) {
    try {
      const { data } = await supabase
        .from('region_groups')
        .select('id, bounds, expires_at, is_active')
        .eq('is_active', true)
      if (!data) return 0
      return data.filter(g => {
        if (!isActiveRecord(g) || !g.bounds) return false
        const latN = Math.min(bounds.north, g.bounds.north)
        const latS = Math.max(bounds.south, g.bounds.south)
        const lngE = Math.min(bounds.east, g.bounds.east)
        const lngW = Math.max(bounds.west, g.bounds.west)
        return latN > latS && lngE > lngW
      }).length
    } catch (err) {
      console.error('fetchGroupCount:', err)
      return 0
    }
  }

  async function fetchTodayAreaCount(bounds) {
    try {
      let { data, error } = await supabase
        .from('zones')
        .select('user_id, bounds, updated_at, expires_at, is_active, zone_mode')
        .eq('is_active', true)
        .eq('zone_mode', zoneMode)
        .gte('updated_at', getTodayStartIso())
        .neq('user_id', profile.id)

      if (error && String(error.message || '').includes('zone_mode')) {
        ;({ data } = await supabase
          .from('zones')
          .select('user_id, bounds, updated_at, expires_at, is_active')
          .eq('is_active', true)
          .gte('updated_at', getTodayStartIso())
          .neq('user_id', profile.id))
      }

      const uniqueUsers = new Set(
        (data || [])
          .filter(zone => isActiveRecord(zone) && zone.bounds && calcOverlap(bounds, zone.bounds) > 0)
          .map(zone => zone.user_id)
      )
      const count = uniqueUsers.size
      setTodayAreaCount(count)
      onAreaQueueCountChange?.(count)
      return count
    } catch (err) {
      console.error('fetchTodayAreaCount:', err)
      onAreaQueueCountChange?.(0)
      return 0
    }
  }

  async function checkAreaAlert(bounds) {
    const storedAlert = readAreaAlert(profile.id)
    if (!storedAlert?.enabled || getBoundsSignature(storedAlert.bounds, storedAlert.zoneMode) !== getBoundsSignature(bounds, zoneMode)) return
    try {
      let { data, error } = await supabase
        .from('zones')
        .select('user_id, bounds, updated_at, expires_at, is_active, zone_mode, profiles(username)')
        .eq('is_active', true)
        .eq('zone_mode', zoneMode)
        .neq('user_id', profile.id)
        .gt('updated_at', storedAlert.lastCheckedAt || storedAlert.createdAt || new Date().toISOString())

      if (error && String(error.message || '').includes('zone_mode')) {
        ;({ data } = await supabase
          .from('zones')
          .select('user_id, bounds, updated_at, expires_at, is_active, profiles(username)')
          .eq('is_active', true)
          .neq('user_id', profile.id)
          .gt('updated_at', storedAlert.lastCheckedAt || storedAlert.createdAt || new Date().toISOString()))
      }

      const entered = (data || []).filter(zone => isActiveRecord(zone) && zone.bounds && calcOverlap(bounds, zone.bounds) > 0)
      writeAreaAlert(profile.id, { ...storedAlert, lastCheckedAt: new Date().toISOString() })
      if (!entered.length) return

      const names = entered.slice(0, 2).map(item => item.profiles?.username).filter(Boolean)
      const lead = names.length ? names.join(', ') : `${entered.length} pessoa${entered.length !== 1 ? 's' : ''}`
      toast.success(`${lead} entrou nessa área agora`, {
        description: 'Abra Pessoas ou Mensagens enquanto a zona ainda está ativa.',
        duration: 5000,
      })
      fetchTodayAreaCount(bounds)
    } catch (err) {
      console.error('checkAreaAlert:', err)
    }
  }

  function handleStartTutorialSelect() {
    writeTutorialDone()
    setShowTip(false)
    setMapMode('select')
    const suffix = myZone && !hasPremium(profile) ? ` · ${availableFreeChanges} troca${availableFreeChanges !== 1 ? 's' : ''} grátis` : ''
    toast.info(`Agora arraste no mapa para definir sua área${suffix}`, { duration: 2800 })
  }

  function closeTutorial() {
    writeTutorialDone()
    setShowTip(false)
  }

  function handleJoinActive(bounds) {
    writeTutorialDone()
    setShowTip(false)
    handleSelectionDone(bounds)
  }

  function toggleAreaAlert() {
    if (!myZone) {
      toast.info('Selecione sua área primeiro.')
      return
    }

    if (areaAlertEnabled) {
      writeAreaAlert(profile.id, {
        enabled: false,
        zoneMode,
        bounds: myZone,
        createdAt: new Date().toISOString(),
        lastCheckedAt: new Date().toISOString(),
      })
      setAreaAlertEnabled(false)
      toast.info('Aviso dessa área desligado.')
      return
    }

    writeAreaAlert(profile.id, {
      enabled: true,
      zoneMode,
      bounds: myZone,
      createdAt: new Date().toISOString(),
      lastCheckedAt: new Date().toISOString(),
    })
    setAreaAlertEnabled(true)
    toast.success('Vamos avisar aqui no app quando alguém entrar nessa área.')
  }

  async function createGroup({ name, maxMembers, scale, topic, requiresApproval }) {
    try {
      const bounds = pendingGroupBounds
      const validation = validateBoundsSize(bounds, 'group', profile)
      if (!validation.ok) {
        toast.error(validation.message)
        return
      }

      const premium = hasPremium(profile)
      let { data: myGroups, error: groupCountError } = await supabase
        .from('region_groups')
        .select('id, expires_at, is_active')
        .eq('creator_id', profile.id)
        .eq('is_active', true)
      if (groupCountError && String(groupCountError.message || '').includes('expires_at')) {
        ;({ data: myGroups } = await supabase
          .from('region_groups')
          .select('id, is_active')
          .eq('creator_id', profile.id)
          .eq('is_active', true))
      }
      const activeGroupCount = (myGroups || []).filter(isActiveRecord).length
      const groupLimit = hasAdminGroupBypass(profile)
        ? ADMIN_ACTIVE_GROUP_LIMIT
        : (premium ? PREMIUM_ACTIVE_GROUP_LIMIT : FREE_ACTIVE_GROUP_LIMIT)
      if (activeGroupCount >= groupLimit) {
        toast.error(`Limite de grupos ativos atingido (${groupLimit}).`)
        return
      }

      const groupPayload = {
        name,
        creator_id: profile.id,
        bounds,
        scale,
        topic,
        max_members: maxMembers,
        member_count: 1,
        is_active: true,
        expires_at: hoursFromNow(premium ? PREMIUM_GROUP_HOURS : FREE_GROUP_HOURS),
        last_activity_at: new Date().toISOString(),
        requires_approval: Boolean(requiresApproval),
      }
      let { data: group, error } = await supabase.from('region_groups')
        .insert(groupPayload)
        .select('id').single()
      if (error && (String(error.message || '').includes('expires_at') || String(error.message || '').includes('last_activity_at') || String(error.message || '').includes('topic'))) {
        const { expires_at, last_activity_at, topic: _topic, ...fallbackPayload } = groupPayload
        ;({ data: group, error } = await supabase.from('region_groups')
          .insert(fallbackPayload)
          .select('id').single())
      }
      if (error && String(error.message || '').includes('requires_approval')) {
        const { requires_approval, ...withoutApproval } = groupPayload
        ;({ data: group, error } = await supabase.from('region_groups')
          .insert(withoutApproval)
          .select('id').single())
      }
      if (error) throw error
      await supabase.from('region_group_members').insert({ group_id: group.id, user_id: profile.id })
      setPendingGroupBounds(null); setMapMode('navigate')
      toast.success(`Grupo "${name}" criado por ${premium ? PREMIUM_GROUP_HOURS : FREE_GROUP_HOURS}h!`)
    } catch (err) { toast.error('Erro ao criar grupo') }
  }

  async function clearZone() {
    if (zoneLocked) {
      toast.info(`Limite de trocas atingido — libera em ${formatRemaining(zoneRemainingMs)}`)
      setShowPremiumModal(true)
      return
    }
    await supabase.from('zones').update({ is_active: false }).eq('user_id', profile.id).eq('zone_mode', zoneMode)
    setMyZone(null); setMyZoneExpiresAt(null); setMyZoneStartedAt(null); setFreeChangesLeft(FREE_ZONE_CHANGES_START); setHasZoneMatches(false); setNearbyPeople([]); setTodayAreaCount(0); setAreaAlertEnabled(false)
    onAreaQueueCountChange?.(0)
    setZoneResult(null)
    toast.success('Zona removida')
  }

  function handleModeChange(newMode) {
    if (newMode === 'select' && zoneLocked) {
      toast.info(`Limite de trocas atingido — libera em ${formatRemaining(zoneRemainingMs)}`)
      setShowPremiumModal(true)
      return
    }
    setMapMode(newMode)
    if (newMode === 'select') {
      const suffix = myZone && !hasPremium(profile) ? ` · ${availableFreeChanges} troca${availableFreeChanges !== 1 ? 's' : ''} grátis` : ''
      toast.info(`${isCompactMapUi ? 'Toque em dois pontos para definir sua área' : 'Arraste para definir sua Área'}${suffix}`, { duration: 2500 })
    }
    if (newMode === 'group') toast.info(isCompactMapUi ? 'Toque em dois pontos para definir a área do grupo' : 'Arraste para definir a área do grupo', { duration: 2000 })
  }

  async function handleAddressSearch() {
    const query = searchQuery.trim()
    if (!query) {
      setSearchResults([])
      setSearchError('')
      return
    }

    setSearchLoading(true)
    setSearchError('')
    setSearchHint('Buscando local salvo...')

    try {
      const normalizedQuery = normalizePlaceQuery(query)
      const { data: savedRows, error: savedError } = await supabase
        .from('saved_places')
        .select('id, name, label, normalized_name, search_text, lat, lng, bounds')
        .eq('is_active', true)
        .or(`normalized_name.ilike.%${normalizedQuery}%,search_text.ilike.%${normalizedQuery}%`)
        .limit(20)

      if (savedError && !String(savedError.message || '').includes('saved_places')) {
        throw savedError
      }

      const rankedSavedRows = (savedRows || [])
        .map((row) => ({ ...row, matchScore: scoreSavedPlaceMatch(row, normalizedQuery) }))
        .filter((row) => row.matchScore >= 70)
        .sort((a, b) => b.matchScore - a.matchScore || (a.label || '').length - (b.label || '').length)
        .slice(0, 6)

      const savedResults = normalizeSearchResults(
        rankedSavedRows.map((row) => ({
          id: row.id,
          label: row.label || row.name,
          lat: row.lat,
          lng: row.lng,
          bounds: row.bounds || null,
        })),
        'saved',
      )

      if (savedResults.length > 0) {
        setSearchResults(savedResults)
        setSearchHint('Resultados salvos no app')
        return
      }

      setSearchHint('Buscando no OpenStreetMap...')
      const { results, cached } = await queueNominatimSearch(query)
      setSearchResults(results)
      setSearchHint(cached ? 'Resultado em cache' : results.length ? 'Selecione um lugar abaixo' : '')
      if (!results.length) {
        setSearchError('Nenhum endereço encontrado. Tente bairro, cidade ou avenida.')
      }
    } catch (err) {
      console.error('handleAddressSearch:', err)
      setSearchError(err?.message || 'Não foi possível buscar esse endereço.')
      setSearchHint('')
    } finally {
      setSearchLoading(false)
    }
  }

  async function logPlaceSelection(query, result) {
    if (!profile?.id || !query || !result) return
    try {
      const payload = {
        user_id: profile.id,
        query,
        normalized_query: normalizePlaceQuery(query),
        selected_label: result.label,
        selected_lat: Number(result.lat),
        selected_lng: Number(result.lng),
        selected_bounds: result.bounds || null,
        source: result.source || 'api',
      }
      const { error } = await supabase.from('place_search_logs').insert(payload)
      if (error && !String(error.message || '').includes('place_search_logs')) throw error
    } catch (err) {
      console.error('logPlaceSelection:', err)
    }
  }

  function handlePickSearchResult(result) {
    logPlaceSelection(searchQuery.trim(), result)
    setSearchTarget({ ...result, at: Date.now() })
    setSearchResults([])
    setSearchError('')
    setSearchHint(result.label)
  }

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: '#0d0d14' }}>
      <AnnouncementTicker compact={isCompactMapUi} />
      <PollWidget profile={profile} supabase={supabase} />
      <LastJoinBadge presenceMap={presenceMap} compact={isCompactMapUi} myId={profile?.id} />
      <MapContainer
        center={INITIAL_MAP_CENTER} zoom={INITIAL_MAP_ZOOM} minZoom={INITIAL_MAP_ZOOM} maxZoom={18}
        style={{ width: '100%', height: '100%' }}
        zoomControl={false}
        worldCopyJump={false}
        maxBounds={WORLD_BOUNDS}
        maxBoundsViscosity={1}
      >
        <TileLayer
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
          attribution='Tiles &copy; Esri'
          bounds={WORLD_BOUNDS}
          noWrap={true}
          className="zonechat-map-tiles"
        />
        <TileLayer
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
          bounds={WORLD_BOUNDS}
          noWrap={true}
          className="zonechat-map-labels"
          zIndex={2}
        />
        <MapFit />
        <MapSearchFocus target={searchTarget} />
        <NavGuard active={mapMode === 'navigate' && !pickingSlotPoint && !pickingEventPoint && !pickingSponsorPoint} />
        <HeatmapLayer cells={heatmapCells} />
        <MapSlotPhotoLayer />
        <MapEventsLayer profile={profile} onOpenGroup={onOpenGroup} onEditEvent={setEditingEvent} />
        <ClaimSlotClickCatcher
          active={pickingSlotPoint}
          onPick={(point) => { setClaimingSlotAt(point); setPickingSlotPoint(false) }}
        />
        <ClaimSlotClickCatcher
          active={pickingEventPoint}
          onPick={(point) => { setCreatingEventAt(point); setPickingEventPoint(false) }}
        />
        <ClaimSlotClickCatcher
          active={pickingSponsorPoint}
          onPick={(point) => { setSponsoringAt(point); setPickingSponsorPoint(false) }}
        />
        <SelectionLayer active={isSelecting} onSelectionDone={handleSelectionDone} color={mapMode === 'select' ? zoneMeta.color : '#378ADD'} />
        <MyZoneLayer zone={myZone} mode={zoneMode} />
      </MapContainer>

        <div
          style={{
            position: 'absolute',
            top: isCompactMapUi ? 'auto' : 12,
            bottom: isCompactMapUi ? 18 : 'auto',
            left: isCompactMapUi ? 12 : 'auto',
            right: isCompactMapUi ? 'auto' : 14,
            zIndex: 1000,
            width: isCompactMapUi ? 'calc(100% - 108px)' : 360,
            maxWidth: isCompactMapUi ? 248 : 'calc(100% - 28px)',
          }}
        >
        <div style={{ background: 'rgba(10,10,15,0.92)', border: '1px solid #2a2a3d', borderRadius: 18, padding: isCompactMapUi ? 8 : 10, boxShadow: '0 10px 30px rgba(0,0,0,0.35)' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleAddressSearch()
                }
              }}
              placeholder="Buscar bairro, cidade ou lugar"
              className="input-field"
              style={{ flex: 1, minWidth: 0, height: isCompactMapUi ? 38 : 40, margin: 0, fontSize: isCompactMapUi ? 12 : 14 }}
            />
            <button
              type="button"
              onClick={handleAddressSearch}
              disabled={searchLoading}
              className="btn-ghost"
              style={{ height: isCompactMapUi ? 38 : 40, padding: isCompactMapUi ? '0 12px' : '0 14px', flexShrink: 0, opacity: searchLoading ? 0.7 : 1, fontSize: isCompactMapUi ? 12 : 13 }}
            >
              {searchLoading ? 'Buscando...' : 'Buscar'}
            </button>
          </div>
          {(searchHint || searchError) && (
            <p style={{ margin: '8px 2px 0', color: searchError ? '#ff6b6b' : '#7a7a9a', fontSize: isCompactMapUi ? 10 : 11, fontFamily: 'DM Sans, sans-serif', lineHeight: 1.35 }}>
              {searchError || searchHint}
            </p>
          )}
          {searchResults.length > 0 && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10, maxHeight: isCompactMapUi ? 210 : 260, overflowY: 'auto', paddingRight: 2 }}>
              {searchResults.map((result) => (
                <button
                  key={result.id}
                  type="button"
                  onClick={() => handlePickSearchResult(result)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    border: '1px solid rgba(255,255,255,0.08)',
                    background: 'linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.025))',
                    color: '#e8e8f0',
                    borderRadius: 14,
                    padding: isCompactMapUi ? '11px 12px' : '13px 14px',
                    cursor: 'pointer',
                    fontFamily: 'DM Sans, sans-serif',
                    fontSize: isCompactMapUi ? 12 : 13,
                    lineHeight: 1.45,
                    boxShadow: '0 6px 18px rgba(0,0,0,0.18)',
                  }}
                >
                  {result.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div style={{ position: 'absolute', top: 12, left: 14, zIndex: 1000, display: 'flex', gap: 8, maxWidth: isCompactMapUi ? 'calc(100% - 28px)' : undefined }}>
        {Object.values(ZONE_MODES).map(mode => (
          <button
            key={mode.id}
            onClick={() => { setZoneMode(mode.id); setMapMode('navigate') }}
            style={{
              border: `1px solid ${zoneMode === mode.id ? mode.color : '#2a2a3d'}`,
              background: zoneMode === mode.id ? `${mode.color}22` : 'rgba(26,26,38,0.88)',
              color: zoneMode === mode.id ? mode.color : '#9a9ab0',
              borderRadius: 999,
              padding: '7px 11px',
              fontFamily: 'DM Sans, sans-serif',
              fontSize: 12,
              fontWeight: 800,
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
            }}
          >
            {mode.label}
          </button>
        ))}
      </div>

      <div style={{ position: 'absolute', top: isCompactMapUi ? 12 : 78, right: 14, zIndex: 1000, display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}>
        {hasPremium(profile) && (
          <>
            <button
              onClick={() => {
                setPickingSlotPoint(true)
                toast.info('Toque num ponto do mapa pra colocar sua foto', { duration: 2500 })
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                border: `1px solid ${pickingSlotPoint ? '#9f99ff' : '#2a2a3d'}`,
                background: pickingSlotPoint ? 'rgba(108,99,255,0.18)' : 'rgba(26,26,38,0.88)',
                color: pickingSlotPoint ? '#9f99ff' : '#9a9ab0',
                borderRadius: 999,
                padding: '7px 11px',
                fontFamily: 'DM Sans, sans-serif',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
              }}
            >
              <ImagePlus size={13} />
              {pickingSlotPoint ? 'Toque no mapa...' : 'Colocar foto'}
            </button>
            <button
              onClick={() => {
                setPickingEventPoint(true)
                toast.info('Toque num ponto do mapa pra marcar o evento', { duration: 2500 })
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                border: `1px solid ${pickingEventPoint ? '#00d4aa' : '#2a2a3d'}`,
                background: pickingEventPoint ? 'rgba(0,212,170,0.18)' : 'rgba(26,26,38,0.88)',
                color: pickingEventPoint ? '#00d4aa' : '#9a9ab0',
                borderRadius: 999,
                padding: '7px 11px',
                fontFamily: 'DM Sans, sans-serif',
                fontSize: 12,
                fontWeight: 800,
                cursor: 'pointer',
                boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
              }}
            >
              <CalendarClock size={13} />
              {pickingEventPoint ? 'Toque no mapa...' : 'Marcar evento'}
            </button>
          </>
        )}
        <button
          onClick={() => {
            setPickingSponsorPoint(true)
            toast.info('Toque num ponto do mapa pra anunciar ali', { duration: 2500 })
          }}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            border: `1px solid ${pickingSponsorPoint ? '#ffd166' : 'rgba(255,209,102,0.35)'}`,
            background: pickingSponsorPoint ? 'rgba(255,209,102,0.2)' : 'rgba(26,26,38,0.88)',
            color: '#ffd166',
            borderRadius: 999,
            padding: '7px 11px',
            fontFamily: 'DM Sans, sans-serif',
            fontSize: 12,
            fontWeight: 800,
            cursor: 'pointer',
            boxShadow: '0 8px 24px rgba(0,0,0,0.35)',
          }}
        >
          <Star size={13} />
          {pickingSponsorPoint ? 'Toque no mapa...' : 'Anunciar no mapa'}
        </button>
      </div>

      {/* Zona ativa */}
      <AnimatePresence>
        {myZone && (
              <motion.div initial={{ opacity: 0, x: '-50%', y: -8 }} animate={{ opacity: 1, x: '-50%', y: 0 }} exit={{ opacity: 0, x: '-50%', y: -8 }}
                style={{
                  position: 'absolute',
                top: isCompactMapUi ? 18 : 12,
                  left: isCompactMapUi ? 'auto' : '50%',
                  right: isCompactMapUi ? -16 : 'auto',
                  zIndex: 1000,
                  pointerEvents: 'none',
                  width: isCompactMapUi ? 'auto' : undefined,
                  maxWidth: isCompactMapUi ? 164 : undefined,
            }}>
            <div style={{ background: `${zoneMeta.color}1f`, border: `1px solid ${zoneMeta.color}59`, borderRadius: 999, padding: isCompactMapUi ? '4px 8px' : '6px 14px', display: 'flex', alignItems: 'center', gap: isCompactMapUi ? 5 : 8, flexWrap: isCompactMapUi ? 'nowrap' : 'nowrap', justifyContent: 'flex-start', pointerEvents: 'auto' }}>
              <div style={{ width: 7, height: 7, borderRadius: '50%', background: zoneMeta.color }} className="online-dot" />
              <span style={{ fontSize: isCompactMapUi ? 10 : 12, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: zoneMeta.color, whiteSpace: 'nowrap' }}>{zoneMeta.label} ativa</span>
              {!isCompactMapUi && (() => { const s = getScale(myZone); return <span style={{ fontSize: isCompactMapUi ? 9 : 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, background: s.color + '25', color: s.color, borderRadius: 99, padding: isCompactMapUi ? '1px 6px' : '1px 8px' }}>{s.label}</span> })()}
              {myZoneExpiresAt && (
                <span style={{ fontSize: isCompactMapUi ? 8 : 10, fontFamily: 'DM Mono, monospace', fontWeight: 500, color: zoneRemainingMs > 0 ? '#e8e8f0' : '#ffa94d', background: 'rgba(232,232,240,0.08)', borderRadius: 99, padding: isCompactMapUi ? '1px 4px' : '1px 7px', whiteSpace: 'nowrap' }}>
                  {zoneRemainingMs > 0 ? formatRemaining(zoneRemainingMs) : 'liberada'}
                </span>
              )}
              {!isCompactMapUi && !hasPremium(profile) && zoneRemainingMs > 0 && (
                <span style={{ fontSize: isCompactMapUi ? 9 : 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: availableFreeChanges > 0 ? '#74c0fc' : '#7a7a9a', background: 'rgba(116,192,252,0.12)', borderRadius: 99, padding: isCompactMapUi ? '1px 5px' : '1px 7px' }}>
                  {availableFreeChanges > 0 ? `${availableFreeChanges} troca${availableFreeChanges !== 1 ? 's' : ''}` : 'travada'}
                </span>
              )}
              {!isCompactMapUi && todayAreaCount > 0 && (
                <span style={{ fontSize: isCompactMapUi ? 9 : 10, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: '#e8e8f0', background: 'rgba(255,255,255,0.08)', borderRadius: 99, padding: isCompactMapUi ? '1px 5px' : '1px 7px' }}>
                  {todayAreaCount} hoje
                </span>
              )}
              <button
                onClick={toggleAreaAlert}
                title={areaAlertEnabled ? 'Desligar aviso da área' : 'Avisar quando alguém entrar nessa área'}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: areaAlertEnabled ? zoneMeta.color : 'rgba(232,232,240,0.72)', padding: isCompactMapUi ? '6px' : '2px', display: 'flex', minWidth: isCompactMapUi ? 32 : undefined, minHeight: isCompactMapUi ? 32 : undefined, alignItems: 'center', justifyContent: 'center' }}
              >
                {areaAlertEnabled ? <BellRing size={isCompactMapUi ? 16 : 12} /> : <Bell size={isCompactMapUi ? 16 : 12} />}
              </button>
              <button onClick={clearZone} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(0,212,170,0.6)', padding: isCompactMapUi ? '6px' : '0', display: 'flex', minWidth: isCompactMapUi ? 32 : undefined, minHeight: isCompactMapUi ? 32 : undefined, alignItems: 'center', justifyContent: 'center' }}><X size={isCompactMapUi ? 16 : 11} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dica inicial */}
      <AnimatePresence>
        {showTip && !myZone && (
          <FirstZoneTutorial
            zoneMode={zoneMode}
            compact={isCompactMapUi}
            onStartSelect={handleStartTutorialSelect}
            onClose={closeTutorial}
            onJoinActive={handleJoinActive}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showTip && !myZone && false && (
          <motion.div initial={{ opacity: 0, x: '-50%', y: 8 }} animate={{ opacity: 1, x: '-50%', y: 0 }} exit={{ opacity: 0, x: '-50%', y: 8 }}
            style={{ position: 'absolute', bottom: 80, left: '50%', zIndex: 1000, width: 'calc(100% - 32px)', maxWidth: 340, pointerEvents: 'none' }}>
            <div style={{ width: '100%', maxWidth: 340, background: 'rgba(26,26,38,0.97)', border: '1px solid #2a2a3d', borderRadius: 16, padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12, boxShadow: '0 8px 32px rgba(0,0,0,0.5)', pointerEvents: 'auto' }}>
              <Info size={17} color="#6c63ff" style={{ flexShrink: 0 }} />
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontSize: 13, fontFamily: 'DM Sans, sans-serif', fontWeight: 500, color: '#e8e8f0' }}>Selecione sua área</p>
                <p style={{ margin: '2px 0 0', fontSize: 11, fontFamily: 'DM Sans, sans-serif', color: '#7a7a9a' }}>
                  Mira <span style={{ color: '#6c63ff' }}>roxa</span> = zona pessoal · Mira <span style={{ color: '#378ADD' }}>azul</span> = criar grupo
                </p>
              </div>
              <button onClick={() => setShowTip(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#7a7a9a', padding: 0, display: 'flex' }}><X size={15} /></button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showTip && !myZone && false && (
          <motion.div
            initial={{ opacity: 0, x: '-50%', y: 8 }}
            animate={{ opacity: 1, x: '-50%', y: 0 }}
            exit={{ opacity: 0, x: '-50%', y: 8 }}
            style={{ position: 'absolute', bottom: 150, left: '50%', zIndex: 1000, width: 'calc(100% - 32px)', maxWidth: 340, pointerEvents: 'none' }}
          >
            <div style={{ background: 'rgba(10,10,15,0.86)', border: '1px solid rgba(108,99,255,0.25)', borderRadius: 14, padding: '9px 12px', pointerEvents: 'auto' }}>
              <p style={{ margin: 0, fontSize: 11, lineHeight: 1.35, fontFamily: 'DM Sans, sans-serif', color: '#b8b8cc' }}>
                Grátis: a zona fica por 4h. Você tem 2 trocas antes de encontrar alguém; se não achar ninguém em 15min, ganha mais 1.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingAdultBounds && (
          <AdultZoneConfirmToast
            onConfirm={confirmAdultSelection}
            onCancel={cancelAdultSelection}
          />
        )}
      </AnimatePresence>

      {/* Loading */}
      {loadingZone && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(10,10,15,0.5)' }}>
          <div style={{ background: '#1a1a26', border: '1px solid #2a2a3d', borderRadius: 14, padding: '12px 22px', display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="w-5 h-5 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            <span style={{ fontSize: 13, fontFamily: 'DM Sans, sans-serif', color: '#e8e8f0' }}>Salvando...</span>
          </div>
        </div>
      )}

      <ModeControls mode={mapMode} onChange={handleModeChange} />

      <AnimatePresence>
        {zoneResult && (
          <ZoneResultCard
            result={zoneResult}
            alertEnabled={areaAlertEnabled}
            onToggleAlert={toggleAreaAlert}
            onClose={() => setZoneResult(null)}
            onOpenPeople={() => { setZoneResult(null); onOpenPeople?.('people') }}
            onOpenGroups={() => { setZoneResult(null); onOpenPeople?.('groups') }}
            onCreateGroup={() => { setZoneResult(null); setMapMode('group'); toast.info('Arraste para definir a área do grupo', { duration: 2000 }) }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showPremiumModal && <PremiumPassModal profile={profile} onClose={() => setShowPremiumModal(false)} />}
        {claimingSlotAt && (
          <ClaimMapSlotPhotoModal
            profile={profile}
            lat={claimingSlotAt.lat}
            lng={claimingSlotAt.lng}
            onClose={() => setClaimingSlotAt(null)}
            onClaimed={() => setClaimingSlotAt(null)}
          />
        )}
        {creatingEventAt && (
          <CreateMapEventModal
            profile={profile}
            lat={creatingEventAt.lat}
            lng={creatingEventAt.lng}
            onClose={() => setCreatingEventAt(null)}
            onCreated={() => setCreatingEventAt(null)}
          />
        )}
        {editingEvent && (
          <EditMapEventModal
            event={editingEvent}
            onClose={() => setEditingEvent(null)}
            onUpdated={() => setEditingEvent(null)}
          />
        )}
        {sponsoringAt && (
          <SponsoredEventModal
            profile={profile}
            lat={sponsoringAt.lat}
            lng={sponsoringAt.lng}
            onClose={() => setSponsoringAt(null)}
            onCreated={() => setSponsoringAt(null)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pendingGroupBounds && (
          <CreateGroupModal
            bounds={pendingGroupBounds}
            onConfirm={createGroup}
            onCancel={() => { setPendingGroupBounds(null); setMapMode('navigate') }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showDiscordModal && (
          <DiscordExitModal
            onClose={() => setShowDiscordModal(false)}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
