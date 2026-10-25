// src/components/MapSlotPhotoLayer.jsx
//
// Renderiza as fotos de map_slot_photos aprovadas e ainda válidas como
// ImageOverlay do Leaflet, com blend mode (pra não cobrir as ruas) e fade
// calculado a partir de premium_until_snapshot (ver photoLifeFraction em
// src/lib/geo.js). Fica dentro do <MapContainer> em MapPage.jsx, junto de
// HeatmapLayer/MyZoneLayer.
//
// Reivindicar um slot é feito pelo ClaimMapSlotPhotoModal.jsx — esse
// componente aqui só lê e desenha, não escreve nada.

import { useEffect, useMemo, useRef, useState } from 'react'
import { ImageOverlay, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { supabase } from '../lib/supabaseClient'
import { photoLifeFraction } from '../lib/geo'
import { startVisiblePolling } from '../lib/polling'

const REFRESH_MS = 180000

// Abaixo desse zoom, a foto vira só uma bolinha marcando "tem foto aqui" —
// mostrar o ImageOverlay real de longe é inútil, o raio geográfico dela vira
// um pontinho invisível perto da escala de país/estado. Ajuste esse número
// testando: 11 ~ zoom de bairro/cidade no Leaflet.
const ZOOM_THRESHOLD = 11
const THUMB_SIZE_PX = 26

// Converte metro -> graus aproximado pra montar o bounds do ImageOverlay.
// Não precisa de precisão de survey, é só o quadrado onde a imagem desenha.
function metersToLatLngBounds(lat, lng, radiusM) {
  const latDelta = radiusM / 111320
  const lngDelta = radiusM / (111320 * Math.cos((lat * Math.PI) / 180) || 1)
  return [
    [lat - latDelta, lng - lngDelta],
    [lat + latDelta, lng + lngDelta],
  ]
}

async function getSignedUrl(storagePath) {
  if (!storagePath) return null
  const { data, error } = await supabase.storage.from('media').createSignedUrl(storagePath, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

function BoundsWatcher({ onChange, onZoomChange }) {
  const map = useMap()

  useMapEvents({
    moveend: () => onChange(map.getBounds()),
    zoomend: () => {
      onChange(map.getBounds())
      onZoomChange(map.getZoom())
    },
  })

  useEffect(() => {
    onChange(map.getBounds())
    onZoomChange(map.getZoom())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return null
}

// Ícone de miniatura pra zoom afastado — tamanho fixo em pixels, não muda com
// zoom nem com o raio real da foto (senão ela some do mesmo jeito de longe).
function makeThumbIcon(url, opacity) {
  return L.divIcon({
    className: 'zone-slot-photo-thumb-wrap',
    html: `<div class="zone-slot-photo-thumb" style="background-image:url('${url}');opacity:${opacity}"></div>`,
    iconSize: [THUMB_SIZE_PX, THUMB_SIZE_PX],
    iconAnchor: [THUMB_SIZE_PX / 2, THUMB_SIZE_PX / 2],
  })
}

export default function MapSlotPhotoLayer() {
  const map = useMap()
  const [viewBounds, setViewBounds] = useState(null)
  const [zoom, setZoom] = useState(() => map.getZoom())
  const [photos, setPhotos] = useState([])
  const cacheRef = useRef({}) // storage_path -> signed url, evita re-assinar toda hora
  // Paths que já falharam ao assinar (arquivo não existe mais no Storage,
  // mas a linha ainda tá no banco). Sem isso, um path quebrado gera um POST
  // /storage/v1/object/sign com 400 a cada REFRESH_MS pra sempre.
  const failedRef = useRef(new Set())

  useEffect(() => {
    if (!viewBounds) return undefined
    let cancelled = false

    async function load() {
      try {
        const nowIso = new Date().toISOString()
        const { data, error } = await supabase
          .from('map_slot_photos')
          .select('id, user_id, storage_path, lat, lng, radius_m, claimed_at, premium_until_snapshot')
          .eq('status', 'approved')
          .gt('premium_until_snapshot', nowIso)
          .gte('lat', viewBounds.getSouth())
          .lte('lat', viewBounds.getNorth())
          .gte('lng', viewBounds.getWest())
          .lte('lng', viewBounds.getEast())
          .limit(200)
        if (error) throw error
        if (cancelled) return

        const resolved = await Promise.all((data || []).map(async (photo) => {
          if (failedRef.current.has(photo.storage_path)) {
            return { ...photo, signed_url: null }
          }
          if (!cacheRef.current[photo.storage_path]) {
            const url = await getSignedUrl(photo.storage_path)
            if (url) {
              cacheRef.current[photo.storage_path] = url
            } else {
              failedRef.current.add(photo.storage_path)
            }
          }
          return { ...photo, signed_url: cacheRef.current[photo.storage_path] || null }
        }))

        if (!cancelled) setPhotos(resolved.filter((photo) => photo.signed_url))
      } catch (err) {
        console.error('MapSlotPhotoLayer load:', err)
      }
    }

    load()
    const stopPolling = startVisiblePolling(load, REFRESH_MS)
    return () => {
      cancelled = true
      stopPolling()
    }
  }, [viewBounds])

  // react-leaflet passa isso pro construtor do L.ImageOverlay, não é DOM real —
  // então filter/saturação não dá pra ir por "style" (não é uma opção do Leaflet).
  // Resolvido com classes CSS discretas por faixa de vida — ver index.css.
  function lifeBucketClass(life) {
    if (life > 0.66) return 'zone-slot-photo--fresh'
    if (life > 0.33) return 'zone-slot-photo--fading'
    return 'zone-slot-photo--faint'
  }

  const overlays = useMemo(() => photos.map((photo) => {
    const life = photoLifeFraction(photo.claimed_at, photo.premium_until_snapshot)
    if (life <= 0) return null
    return {
      id: photo.id,
      lat: photo.lat,
      lng: photo.lng,
      bounds: metersToLatLngBounds(photo.lat, photo.lng, photo.radius_m),
      url: photo.signed_url,
      // opacidade some de forma mais perceptível que a saturação, pra dar
      // aviso visual claro de "acabando" sem a foto sumir de repente
      opacity: 0.18 + life * 0.42,
      className: `zone-slot-photo-overlay ${lifeBucketClass(life)}`,
    }
  }).filter(Boolean), [photos])

  const showRealOverlay = zoom >= ZOOM_THRESHOLD

  return (
    <>
      <BoundsWatcher onChange={setViewBounds} onZoomChange={setZoom} />
      {showRealOverlay
        ? overlays.map((item) => (
          <ImageOverlay
            key={item.id}
            url={item.url}
            bounds={item.bounds}
            opacity={item.opacity}
            className={item.className}
            zIndex={410}
          />
        ))
        : overlays.map((item) => (
          <Marker
            key={item.id}
            position={[item.lat, item.lng]}
            icon={makeThumbIcon(item.url, item.opacity)}
            interactive={false}
          />
        ))}
    </>
  )
}
