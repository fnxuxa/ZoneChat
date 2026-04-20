import { useState, useRef } from 'react'
import { motion } from 'framer-motion'
import { Camera, Check, LogOut, User } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { toast } from 'sonner'

const AVATAR_COLORS = [
  '#6c63ff', '#00d4aa', '#ff6b6b', '#ffa94d',
  '#74c0fc', '#f06595', '#a9e34b', '#da77f2',
]

export default function ProfilePage({ profile, setProfile, onLogout }) {
  const [username, setUsername] = useState(profile.username || '')
  const [avatarColor, setAvatarColor] = useState(profile.avatar_color || '#6c63ff')
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || null)
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const fileRef = useRef(null)

  const initials = username?.slice(0, 2).toUpperCase() || '??'
  const genderLabel = profile.gender === 'male' ? 'Homem' : profile.gender === 'female' ? 'Mulher' : 'Não informado'

  async function handlePhotoChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { toast.error('Foto máx 5MB'); return }
    setUploading(true)
    try {
      const ext = file.name.split('.').pop()
      const path = `avatars/${profile.id}.${ext}`
      const { error: upErr } = await supabase.storage.from('media').upload(path, file, {
        contentType: file.type, upsert: true,
      })
      if (upErr) throw upErr
      const { data: { publicUrl } } = supabase.storage.from('media').getPublicUrl(path)
      setAvatarUrl(publicUrl)
      toast.success('Foto atualizada!')
    } catch (err) {
      toast.error('Erro ao enviar foto')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  async function handleSave() {
    if (username.trim().length < 3) { toast.error('Nome muito curto'); return }
    setSaving(true)
    try {
      const updates = {
        username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''),
        avatar_color: avatarColor,
        avatar_url: avatarUrl,
      }
      const { error } = await supabase.from('profiles').update(updates).eq('id', profile.id)
      if (error) {
        if (error.code === '23505') throw new Error('Nome já em uso')
        throw error
      }
      setProfile({ ...profile, ...updates })
      toast.success('Perfil salvo!')
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="h-full flex flex-col bg-zone-bg overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zone-border bg-zone-bg/95 backdrop-blur flex-shrink-0">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-zone-muted" />
          <span className="text-zone-text text-sm font-body font-medium">Meu perfil</span>
        </div>
        <button onClick={onLogout} className="flex items-center gap-1.5 text-zone-muted hover:text-zone-coral text-xs font-body transition-colors">
          <LogOut className="w-3.5 h-3.5" /> Sair
        </button>
      </div>

      <div className="p-6 space-y-6">
        {/* Avatar */}
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <div
              className="w-24 h-24 rounded-full flex items-center justify-center text-2xl font-display font-bold text-white overflow-hidden"
              style={{ background: avatarUrl ? 'transparent' : avatarColor }}
            >
              {avatarUrl ? (
                <img src={avatarUrl} alt="avatar" className="w-full h-full object-cover" />
              ) : initials}
            </div>
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="absolute -bottom-1 -right-1 w-8 h-8 bg-zone-accent rounded-full flex items-center justify-center border-2 border-zone-bg hover:bg-zone-accent/80 transition-colors"
            >
              {uploading
                ? <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                : <Camera className="w-3.5 h-3.5 text-white" />}
            </button>
            <input ref={fileRef} type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
          </div>
          <div className="text-center">
            <p className="text-zone-text text-sm font-body font-medium">{profile.username}</p>
            <p className="text-zone-muted text-xs font-body">{genderLabel} · {profile.is_guest ? 'Convidado' : 'Cadastrado'}</p>
          </div>
        </div>

        {/* Username */}
        <div>
          <label className="text-zone-muted text-xs font-body block mb-2">Apelido</label>
          <input
            type="text"
            value={username}
            onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
            maxLength={24}
            className="input-field"
            placeholder="seu_apelido"
          />
          <p className="text-zone-muted text-[10px] font-body mt-1">Apenas letras minúsculas, números e _</p>
        </div>

        {/* Cor do avatar (só mostra se não tiver foto) */}
        {!avatarUrl && (
          <div>
            <label className="text-zone-muted text-xs font-body block mb-2">Cor do avatar</label>
            <div className="flex gap-2 flex-wrap">
              {AVATAR_COLORS.map(c => (
                <button
                  key={c}
                  onClick={() => setAvatarColor(c)}
                  style={{ background: c }}
                  className={`w-9 h-9 rounded-full transition-all duration-150 ${
                    avatarColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-zone-card scale-110' : 'opacity-60 hover:opacity-100'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {/* Remove foto */}
        {avatarUrl && (
          <button
            onClick={() => setAvatarUrl(null)}
            className="text-zone-muted text-xs font-body hover:text-zone-coral transition-colors"
          >
            Remover foto e usar cor
          </button>
        )}

        {/* Info readonly */}
        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-zone-muted text-xs font-body">Gênero</span>
            <span className="text-zone-text text-xs font-body">{genderLabel}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zone-muted text-xs font-body">Tipo de conta</span>
            <span className="text-zone-text text-xs font-body">{profile.is_guest ? 'Convidado' : 'Email'}</span>
          </div>
          {profile.is_guest && (
            <p className="text-zone-muted text-[10px] font-body border-t border-zone-border pt-2">
              Contas convidadas podem perder dados. Crie uma conta com e-mail para salvar seu perfil.
            </p>
          )}
        </div>

        {/* Save */}
        <button
          onClick={handleSave}
          disabled={saving}
          className="btn-primary w-full flex items-center justify-center gap-2"
        >
          {saving
            ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            : <><Check className="w-4 h-4" /> Salvar alterações</>}
        </button>
      </div>
    </div>
  )
}
