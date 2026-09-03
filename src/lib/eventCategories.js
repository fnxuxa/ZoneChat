// src/lib/eventCategories.js
//
// Ícones em SVG puro (não emoji) desenhados no estilo lucide/outline pra
// bater com o resto do app. Cada categoria tem duas versões do mesmo path:
// - `jsx`: usado no picker do CreateMapEventModal (React normal)
// - `raw`: a mesma forma como string HTML, usada no L.divIcon do Leaflet
//   em MapEventsLayer (Leaflet não aceita componentes React, só HTML/SVG cru)
//
// Cor do glyph sempre branca, fundo do círculo é a cor da categoria — todas
// derivadas do roxo/accent do app (#6c63ff) com pequenas variações de tom
// pra ainda dar pra diferenciar rápido no mapa.

export const EVENT_CATEGORIES = [
  {
    id: 'general',
    label: 'Geral',
    color: '#6c63ff',
    // pin genérico
    path: 'M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z',
  },
  {
    id: 'training',
    label: 'Treino',
    color: '#00d4aa',
    // halter (dumbbell): duas barras verticais grossas + linha central
    path: 'M4 9h2v6H4zM18 9h2v6h-2zM7 11h10v2H7zM2 10.5h1v3H2zM21 10.5h1v3h-1z',
  },
  {
    id: 'happy_hour',
    label: 'Happy hour',
    color: '#ffd166',
    // caneca de chopp: corpo + alça + espuma
    path: 'M6 8h9v10a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8zm9 2h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2v-7zM7 5.5C7 4.7 7.7 4 8.5 4S10 4.7 10 5.5 9.3 7 8.5 7h-1zm3-1.2c0-.7.6-1.3 1.3-1.3s1.3.6 1.3 1.3S12 5.6 11.3 5.6 10 5 10 4.3z',
  },
  {
    id: 'food',
    label: 'Comida',
    color: '#ff9f6b',
    // garfo e faca cruzados
    path: 'M8 2v7a1 1 0 0 0 1 1v11h1V10a1 1 0 0 0 1-1V2h-1v6h-.5V2h-1v6H8V2zm8 0c-1.5 0-3 1.8-3 4.5S14.5 11 16 11v10h1V2z',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    color: '#9f7bff',
    // caixa de pipoca: trapézio com listras + "pipocas" no topo
    path: 'M7 9h10l-1 12a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1L7 9zm9.5-1H14l.3-2h2zM10 8H7.5l.2-2h2zm3.2 0h-2.4l.2-2h2z',
    // bolinhas de pipoca desenhadas à parte no ícone composto (ver renderPopcornExtras)
    extraCircles: [
      { cx: 9, cy: 6.2, r: 1.3 },
      { cx: 12, cy: 5.4, r: 1.4 },
      { cx: 15, cy: 6.2, r: 1.3 },
    ],
  },
  {
    id: 'party',
    label: 'Festa',
    color: '#ff6ba0',
    // nota musical
    path: 'M15 3v10.55A4 4 0 1 0 17 17V7h3V3h-5z',
  },
]

export function getEventCategory(id) {
  return EVENT_CATEGORIES.find((cat) => cat.id === id) || EVENT_CATEGORIES[0]
}

// HTML cru do glyph (sem o círculo de fundo) — usado tanto no picker quanto
// no marker do Leaflet, garantindo que os dois desenhem exatamente a mesma forma.
export function eventCategoryGlyphSvg(category, size = 15) {
  const extras = category.extraCircles
    ? category.extraCircles.map((c) => `<circle cx="${c.cx}" cy="${c.cy}" r="${c.r}" fill="#ffffff"/>`).join('')
    : ''
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="#ffffff" xmlns="http://www.w3.org/2000/svg"><path d="${category.path}"/>${extras}</svg>`
}
