// Estados e cidades do Brasil. As cidades vem da API publica do IBGE
// (so enviamos a UF, nenhum dado do usuario) e ficam em cache local.

export const BR_STATES = [
  ['AC', 'Acre'], ['AL', 'Alagoas'], ['AP', 'Amapá'], ['AM', 'Amazonas'],
  ['BA', 'Bahia'], ['CE', 'Ceará'], ['DF', 'Distrito Federal'], ['ES', 'Espírito Santo'],
  ['GO', 'Goiás'], ['MA', 'Maranhão'], ['MT', 'Mato Grosso'], ['MS', 'Mato Grosso do Sul'],
  ['MG', 'Minas Gerais'], ['PA', 'Pará'], ['PB', 'Paraíba'], ['PR', 'Paraná'],
  ['PE', 'Pernambuco'], ['PI', 'Piauí'], ['RJ', 'Rio de Janeiro'], ['RN', 'Rio Grande do Norte'],
  ['RS', 'Rio Grande do Sul'], ['RO', 'Rondônia'], ['RR', 'Roraima'], ['SC', 'Santa Catarina'],
  ['SP', 'São Paulo'], ['SE', 'Sergipe'], ['TO', 'Tocantins'],
].map(([uf, name]) => ({ uf, name }))

const memoryCache = {}
const CACHE_PREFIX = 'zonechat_ibge_cities_v1_'

export async function fetchCitiesByState(uf) {
  if (!uf) return []
  if (memoryCache[uf]) return memoryCache[uf]

  try {
    const cached = window.localStorage.getItem(CACHE_PREFIX + uf)
    if (cached) {
      const parsed = JSON.parse(cached)
      if (Array.isArray(parsed) && parsed.length) {
        memoryCache[uf] = parsed
        return parsed
      }
    }
  } catch {
    // storage indisponivel: segue para a rede
  }

  const response = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios?orderBy=nome`)
  if (!response.ok) throw new Error('Não foi possível carregar as cidades')
  const data = await response.json()
  const names = (data || []).map((item) => item.nome).filter(Boolean)
  memoryCache[uf] = names
  try {
    window.localStorage.setItem(CACHE_PREFIX + uf, JSON.stringify(names))
  } catch {
    // ignore
  }
  return names
}

export function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

export function formatPlace(city, state) {
  if (city && state) return `${city} - ${state}`
  return city || state || 'Brasil'
}
