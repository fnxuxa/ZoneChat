// src/lib/giftsCatalog.js
//
// Espelha as tabelas gifts_catalog / coin_products do banco (ver
// monetizacao-schema.sql). Mantido como constante no client só pra render
// instantâneo sem round-trip — a verdade sobre saldo/preço sempre vem do
// banco via RPC send_gift(), então não dá pra "hackear" o preço no client.

export const GIFTS_CATALOG = [
  { id: 'rose', name: 'Rosa', emoji: '🌹', priceCoins: 10 },
  { id: 'heart', name: 'Coração', emoji: '❤️', priceCoins: 20 },
  { id: 'kiss', name: 'Beijo', emoji: '😘', priceCoins: 30 },
  { id: 'coffee', name: 'Cafezinho', emoji: '☕', priceCoins: 40 },
  { id: 'beer', name: 'Cerveja', emoji: '🍺', priceCoins: 60 },
  { id: 'fire', name: 'Fogo', emoji: '🔥', priceCoins: 80 },
  { id: 'champagne', name: 'Champanhe', emoji: '🍾', priceCoins: 150 },
  { id: 'crown', name: 'Coroa', emoji: '👑', priceCoins: 250 },
  { id: 'diamond', name: 'Diamante', emoji: '💎', priceCoins: 500 },
  { id: 'rocket', name: 'Foguete', emoji: '🚀', priceCoins: 1000 },
]

export const COIN_PRODUCTS = [
  { id: 'coins_100', coins: 100, priceBRL: 4.9, label: '100 moedas' },
  { id: 'coins_260', coins: 260, priceBRL: 9.9, label: '260 moedas', badge: '+8% bônus' },
  { id: 'coins_550', coins: 550, priceBRL: 19.9, label: '550 moedas', badge: '+15% bônus' },
  { id: 'coins_1200', coins: 1200, priceBRL: 39.9, label: '1200 moedas', badge: '+25% bônus' },
]

export function getGiftById(id) {
  return GIFTS_CATALOG.find((gift) => gift.id === id) || null
}
