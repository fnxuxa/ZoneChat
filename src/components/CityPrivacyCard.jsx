import { useState } from 'react'
import { EyeOff, MapPin } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '../lib/supabaseClient'
import { formatPlace } from '../lib/brLocations'
import { CityPickerModal } from './CityPicker.jsx'

// Cartao do perfil: cidade do mural + opcao de esconder a cidade nos posts.
export default function CityPrivacyCard({ profile, setProfile }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const hideCity = Boolean(profile?.hide_city)

  async function updateProfile(patch, successMessage) {
    setSaving(true)
    try {
      const { data, error } = await supabase
        .from('profiles')
        .update(patch)
        .eq('id', profile.id)
        .select('*')
        .single()
      if (error) throw error
      setProfile?.(data)
      if (successMessage) toast.success(successMessage)
      return true
    } catch (err) {
      const message = String(err?.message || '')
      if (message.includes('city_change_cooldown')) {
        toast.error('Grátis: 1 troca de cidade a cada 7 dias. Com Premium você troca quando quiser.')
      } else {
        toast.error(message || 'Não foi possível salvar')
      }
      return false
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="card p-4 space-y-3">
      <div>
        <p className="text-zone-text text-sm font-body font-semibold flex items-center gap-2">
          <MapPin className="w-4 h-4 text-zone-accent" />
          Cidade e privacidade
        </p>
        <p className="text-zone-muted text-xs font-body mt-1">
          Sua cidade define o mural onde você posta grátis. Sua localização exata nunca é usada.
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 rounded-xl border border-zone-border bg-zone-surface p-3">
        <div className="min-w-0">
          <p className="text-zone-muted text-[11px] font-body">Minha cidade</p>
          <p className="text-zone-text text-sm font-body font-semibold truncate">
            {profile?.city ? formatPlace(profile.city, profile.state) : 'Não definida'}
          </p>
        </div>
        <button type="button" onClick={() => setPickerOpen(true)} disabled={saving} className="btn-ghost text-xs flex-shrink-0">
          {profile?.city ? 'Trocar' : 'Definir'}
        </button>
      </div>

      <button
        type="button"
        disabled={saving}
        onClick={() => updateProfile(
          { hide_city: !hideCity },
          hideCity ? 'Sua cidade volta a aparecer nos posts' : 'Seus posts agora mostram só o estado'
        )}
        className="w-full flex items-center justify-between gap-3 rounded-xl border border-zone-border bg-zone-surface p-3 text-left"
      >
        <div className="flex items-start gap-3 min-w-0">
          <EyeOff className={`w-4 h-4 mt-0.5 flex-shrink-0 ${hideCity ? 'text-zone-teal' : 'text-zone-muted'}`} />
          <div className="min-w-0">
            <p className="text-zone-text text-sm font-body font-semibold">Esconder minha cidade</p>
            <p className="text-zone-muted text-[11px] font-body mt-0.5">
              Nos seus posts aparece só o estado (ex.: “SP”). Você continua no mural da sua cidade.
              No mural Brasil a cidade de ninguém aparece.
            </p>
          </div>
        </div>
        <span
          aria-hidden
          className="relative inline-flex h-6 w-11 flex-shrink-0 rounded-full transition-colors"
          style={{ background: hideCity ? '#00d4aa' : '#2a2a3d' }}
        >
          <span
            className="absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all"
            style={{ left: hideCity ? 22 : 2 }}
          />
        </span>
      </button>

      {pickerOpen && (
        <CityPickerModal
          title="Sua cidade"
          subtitle="Você posta grátis no mural da sua cidade. Pode trocar 1x a cada 7 dias."
          initialState={profile?.state || ''}
          initialCity={profile?.city || ''}
          confirmLabel="Salvar"
          busy={saving}
          onClose={() => setPickerOpen(false)}
          onConfirm={async (place) => {
            const ok = await updateProfile({ city: place.city, state: place.state }, `Sua cidade agora é ${formatPlace(place.city, place.state)}`)
            if (ok) setPickerOpen(false)
          }}
        />
      )}
    </div>
  )
}
