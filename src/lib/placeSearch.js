const NOMINATIM_ENDPOINT = 'https://nominatim.openstreetmap.org/search'

const NOMINATIM_CACHE = new Map()
let nominatimQueue = Promise.resolve()
let nominatimLastAt = 0

export function normalizePlaceQuery(rawValue) {
  return String(rawValue || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizeSearchResults(rows, source = 'nominatim') {
  return (rows || []).map((item, index) => ({
    id: item.place_id || item.id || `${item.lat}:${item.lon || item.lng}:${index}`,
    label: item.display_name || item.label || item.name,
    name: item.name || item.label || item.display_name,
    lat: Number(item.lat),
    lng: Number(item.lon ?? item.lng),
    bounds: Array.isArray(item.boundingbox)
      ? {
          south: Number(item.boundingbox[0]),
          north: Number(item.boundingbox[1]),
          west: Number(item.boundingbox[2]),
          east: Number(item.boundingbox[3]),
        }
      : item.bounds || null,
    source,
    sourceLabel: source === 'saved' ? 'salvo' : 'api',
    raw: item,
  }))
}

export function scoreSavedPlaceMatch(place, rawQuery) {
  const query = normalizePlaceQuery(rawQuery)
  if (!query) return 0

  const normalizedName = normalizePlaceQuery(place?.normalized_name || place?.name || '')
  const normalizedLabel = normalizePlaceQuery(place?.label || '')
  const normalizedSearchText = normalizePlaceQuery(place?.search_text || '')

  if (!normalizedName && !normalizedLabel && !normalizedSearchText) return 0
  if (normalizedName === query) return 120
  if (normalizedLabel === query) return 110
  if (normalizedName.startsWith(`${query} `) || normalizedName.startsWith(`${query},`) || normalizedName.startsWith(`${query}-`)) return 96
  if (normalizedLabel.startsWith(`${query},`) || normalizedLabel.startsWith(`${query} -`) || normalizedLabel.startsWith(`${query} `)) return 92

  const queryTokens = query.split(' ').filter(Boolean)
  const nameTokens = normalizedName.split(/[\s,-]+/).filter(Boolean)
  const labelTokens = normalizedLabel.split(/[\s,-]+/).filter(Boolean)

  if (queryTokens.length && queryTokens.every((token) => nameTokens.includes(token))) return 84
  if (queryTokens.length && queryTokens.every((token) => labelTokens.includes(token))) return 72
  if (normalizedSearchText.includes(query)) return 24
  return 0
}

export function queueNominatimSearch(rawQuery) {
  const query = normalizePlaceQuery(rawQuery)
  if (!query) return Promise.resolve({ results: [], cached: false })
  if (NOMINATIM_CACHE.has(query)) {
    return Promise.resolve({ results: NOMINATIM_CACHE.get(query), cached: true })
  }

  const run = async () => {
    const waitMs = Math.max(0, 1000 - (Date.now() - nominatimLastAt))
    if (waitMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }

    const url = `${NOMINATIM_ENDPOINT}?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.7',
      },
    })

    nominatimLastAt = Date.now()

    if (!response.ok) {
      throw new Error('Busca de endereços indisponível no momento.')
    }

    const data = await response.json()
    const results = normalizeSearchResults(data, 'nominatim')
    NOMINATIM_CACHE.set(query, results)
    return { results, cached: false }
  }

  const next = nominatimQueue.then(run, run)
  nominatimQueue = next.then(() => undefined, () => undefined)
  return next
}
