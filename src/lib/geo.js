// src/lib/geo.js
//
// Helpers de geo compartilhados. As funções de bounds (calcAreaKm2, getScale,
// calcOverlap, WORLD_BOUNDS) ainda vivem duplicadas em MapPage.jsx/PeoplePage.jsx —
// mover pra cá é o refactor pendente do AGENTS.md, não fizemos aqui pra não misturar
// com a feature nova. As funções abaixo (raio/distância) são novas, usadas por
// map slot photos.

const EARTH_RADIUS_M = 6371000

function toRad(deg) {
  return (deg * Math.PI) / 180
}

// Distância em metros entre dois pontos lat/lng (Haversine).
export function distanceMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return EARTH_RADIUS_M * c
}

// Tamanho grosseiro da célula de índice, em graus. Não é a unidade de exclusão
// (isso é o raio real via distanceMeters) — é só pra não varrer a tabela inteira
// a cada tentativa de reivindicar um ponto. ~0.05 grau ~ 5.5km no equador,
// suficiente pra cobrir o maior raio permitido (ver MAP_SLOT_RADIUS_OPTIONS_M).
const INDEX_CELL_DEG = 0.05

export function indexCellKey(lat, lng) {
  const cellLat = Math.floor(lat / INDEX_CELL_DEG)
  const cellLng = Math.floor(lng / INDEX_CELL_DEG)
  return `${cellLat}:${cellLng}`
}

// Retorna as 9 chaves de célula (a própria + vizinhas) pra buscar candidatos
// a colisão sem perder foto que caia bem na borda da célula do ponto novo.
export function neighboringCellKeys(lat, lng) {
  const baseLat = Math.floor(lat / INDEX_CELL_DEG)
  const baseLng = Math.floor(lng / INDEX_CELL_DEG)
  const keys = []
  for (let dLat = -1; dLat <= 1; dLat += 1) {
    for (let dLng = -1; dLng <= 1; dLng += 1) {
      keys.push(`${baseLat + dLat}:${baseLng + dLng}`)
    }
  }
  return keys
}

// Raios permitidos por plano, em metros. Ajuste esses números com o time de
// produto — são só um ponto de partida coerente com o preço do passe padrão.
export const MAP_SLOT_RADIUS_OPTIONS_M = [
  { value: 500, label: 'Pequena (500m)', minPlan: 'premium' },
  { value: 1500, label: 'Média (1.5km)', minPlan: 'premium' },
  { value: 3000, label: 'Grande (3km)', minPlan: 'premium_plus' },
]

// Margem mínima entre bordas de duas fotos ativas, mesmo quando os raios
// escolhidos technically não se tocam — evita fotos "coladas" na prática.
const MIN_GAP_M = 150

// Verifica se um novo ponto (lat, lng, raio) colide com alguma foto ativa já
// existente. `activePhotos` deve ser o resultado de buscar as fotos das
// células vizinhas (ver neighboringCellKeys) com status 'approved' e
// premium_until_snapshot ainda válido — filtrar isso é responsabilidade de
// quem chama, essa função só faz a checagem geométrica.
export function findCollidingSlot(lat, lng, radiusM, activePhotos) {
  return (activePhotos || []).find((photo) => {
    const dist = distanceMeters(lat, lng, photo.lat, photo.lng)
    return dist < radiusM + photo.radius_m + MIN_GAP_M
  }) || null
}

// Fração de "vida" restante da foto, de 1 (recém aplicada) a 0 (deveria ter
// sumido). Usado pra opacidade/saturação no ImageOverlay — ver MapPage.jsx.
export function photoLifeFraction(claimedAtIso, premiumUntilIso) {
  const claimedAt = new Date(claimedAtIso).getTime()
  const premiumUntil = new Date(premiumUntilIso).getTime()
  const now = Date.now()
  if (!Number.isFinite(claimedAt) || !Number.isFinite(premiumUntil)) return 0
  if (now >= premiumUntil) return 0
  const total = premiumUntil - claimedAt
  if (total <= 0) return 0
  return Math.max(0, Math.min(1, (premiumUntil - now) / total))
}
