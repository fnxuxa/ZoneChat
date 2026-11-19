import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, MapPin, Search, X } from 'lucide-react'
import { BR_STATES, fetchCitiesByState, normalizeText } from '../lib/brLocations'

export function CityPicker({ initialState = '', initialCity = '', confirmLabel = 'Confirmar', onConfirm, busy = false }) {
  const [uf, setUf] = useState(initialState || '')
  const [cities, setCities] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [city, setCity] = useState(initialCity || '')

  useEffect(() => {
    if (!uf) {
      setCities([])
      return
    }
    let cancelled = false
    setLoading(true)
    setError('')
    fetchCitiesByState(uf)
      .then((list) => { if (!cancelled) setCities(list) })
      .catch((err) => { if (!cancelled) setError(err?.message || 'Erro ao carregar cidades') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [uf])

  const filtered = useMemo(() => {
    const q = normalizeText(query)
    if (!q) return cities.slice(0, 60)
    return cities.filter((name) => normalizeText(name).includes(q)).slice(0, 60)
  }, [cities, query])

  return (
    <div className="space-y-3">
      <div>
        <p className="text-zone-muted text-xs font-body mb-2">Estado</p>
        <select
          value={uf}
          onChange={(event) => { setUf(event.target.value); setCity(''); setQuery('') }}
          className="input-field"
        >
          <option value="">Selecione o estado</option>
          {BR_STATES.map((item) => (
            <option key={item.uf} value={item.uf}>{item.name} ({item.uf})</option>
          ))}
        </select>
      </div>

      {uf && (
        <div>
          <p className="text-zone-muted text-xs font-body mb-2">Cidade</p>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zone-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={loading ? 'Carregando cidades...' : 'Buscar cidade'}
              className="input-field pl-10"
              disabled={loading}
            />
          </div>
          {error && <p className="text-zone-coral text-xs font-body mt-2">{error}</p>}
          <div className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-zone-border bg-zone-surface">
            {!loading && filtered.length === 0 && (
              <p className="text-zone-muted text-xs font-body p-3">Nenhuma cidade encontrada.</p>
            )}
            {filtered.map((name) => {
              const selected = name === city
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setCity(name)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-sm font-body transition-colors ${
                    selected ? 'bg-zone-accent/15 text-zone-text' : 'text-zone-muted hover:bg-white/5 hover:text-zone-text'
                  }`}
                >
                  <span className="truncate">{name}</span>
                  {selected && <Check className="w-4 h-4 text-zone-accent flex-shrink-0" />}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        disabled={!uf || !city || busy}
        onClick={() => onConfirm?.({ city, state: uf })}
        className="btn-primary w-full flex items-center justify-center gap-2"
      >
        <MapPin className="w-4 h-4" />
        {busy ? 'Salvando...' : city ? `${confirmLabel}: ${city} - ${uf}` : confirmLabel}
      </button>
    </div>
  )
}

export function CityPickerModal({ title, subtitle, onClose, ...pickerProps }) {
  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 20000, background: 'rgba(10,10,15,0.82)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center', padding: 16 }}
      onClick={onClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md card p-5"
        style={{ maxHeight: '88dvh', overflowY: 'auto', marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display font-bold text-lg text-zone-text">{title}</h2>
            {subtitle && <p className="text-zone-muted text-xs font-body mt-1">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="text-zone-muted hover:text-zone-text p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
        <CityPicker {...pickerProps} />
      </div>
    </div>,
    document.body
  )
}
