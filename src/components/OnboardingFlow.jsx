import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { User, AlertTriangle, ArrowRight, Check } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { toast } from 'sonner'

const AVATAR_COLORS = [
  '#6c63ff', '#00d4aa', '#ff6b6b', '#ffa94d',
  '#74c0fc', '#f06595', '#a9e34b', '#da77f2',
]

const slide = {
  initial: { opacity: 0, x: 40 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -40 },
  transition: { duration: 0.3 },
}

export default function OnboardingFlow({ session, onComplete }) {
  const [step, setStep] = useState(0) // 0: age warning, 1: gender, 2: username
  const [gender, setGender] = useState(null)
  const [username, setUsername] = useState('')
  const [avatarColor, setAvatarColor] = useState(AVATAR_COLORS[0])
  const [loading, setLoading] = useState(false)

  async function handleFinish() {
    if (!username.trim()) return toast.error('Escolha um nome de usuário')
    if (username.trim().length < 3) return toast.error('Nome muito curto (mín. 3 caracteres)')

    setLoading(true)
    try {
      const { error } = await supabase.from('profiles').upsert({
        id: session.user.id,
        username: username.trim().toLowerCase().replace(/\s+/g, '_'),
        gender,
        age_confirmed: true,
        is_guest: session.user.is_anonymous || false,
        avatar_color: avatarColor,
      })
      if (error) {
        if (error.code === '23505') throw new Error('Nome de usuário já está em uso')
        throw error
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single()

      onComplete(profile)
    } catch (err) {
      toast.error(err.message || 'Erro ao salvar perfil')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-zone-bg flex items-center justify-center px-4 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/3 left-1/3 w-80 h-80 bg-zone-accent/5 rounded-full blur-3xl" />
      </div>

      <div className="w-full max-w-sm relative z-10">
        {/* Progress dots */}
        <div className="flex justify-center gap-2 mb-8">
          {[0, 1, 2].map(i => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === step ? 'w-8 bg-zone-accent' : i < step ? 'w-4 bg-zone-accent/40' : 'w-4 bg-zone-border'
              }`}
            />
          ))}
        </div>

        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div key="age" {...slide} className="card p-6 text-center">
              <div className="w-16 h-16 bg-zone-coral/10 border border-zone-coral/30 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <AlertTriangle className="w-8 h-8 text-zone-coral" />
              </div>
              <h2 className="font-display font-bold text-2xl text-zone-text mb-3">
                Conteúdo adulto
              </h2>
              <p className="text-zone-muted text-sm font-body leading-relaxed mb-6">
                O ZoneChat pode conter <strong className="text-zone-text">conversas e salas para maiores de 18 anos</strong>.
                Ao continuar, você confirma que tem 18 anos ou mais.
              </p>
              <div className="bg-zone-surface border border-zone-border rounded-xl p-4 mb-6 text-left">
                <ul className="space-y-2 text-sm text-zone-muted font-body">
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-zone-teal mt-0.5 flex-shrink-0" />
                    <span>Salas gerais são abertas para todos</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-zone-teal mt-0.5 flex-shrink-0" />
                    <span>Salas <span className="text-zone-coral font-medium">+18</span> requerem confirmação de idade</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-zone-teal mt-0.5 flex-shrink-0" />
                    <span>Sua localização exata nunca é revelada</span>
                  </li>
                </ul>
              </div>
              <button onClick={() => setStep(1)} className="btn-primary w-full flex items-center justify-center gap-2">
                Tenho 18 anos ou mais
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="text-zone-muted/50 text-xs mt-3 font-body">
                Menores de idade não têm permissão de acesso.
              </p>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div key="gender" {...slide} className="card p-6">
              <h2 className="font-display font-bold text-2xl text-zone-text mb-1">
                Como se identificar?
              </h2>
              <p className="text-zone-muted text-sm font-body mb-6">
                Isso aparecerá no seu perfil para outras pessoas.
              </p>

              <div className="space-y-3">
                {[
                  { value: 'male', label: 'Homem', emoji: '♂' },
                  { value: 'female', label: 'Mulher', emoji: '♀' },
                  { value: 'other', label: 'Prefiro não informar', emoji: '—' },
                ].map(opt => (
                  <button
                    key={opt.value}
                    onClick={() => setGender(opt.value)}
                    className={`w-full flex items-center gap-4 p-4 rounded-xl border transition-all duration-200 font-body text-sm ${
                      gender === opt.value
                        ? 'border-zone-accent bg-zone-accent/10 text-zone-text'
                        : 'border-zone-border bg-zone-surface hover:border-zone-ghost text-zone-muted hover:text-zone-text'
                    }`}
                  >
                    <span className="text-xl w-6 text-center">{opt.emoji}</span>
                    <span className="font-medium">{opt.label}</span>
                    {gender === opt.value && (
                      <Check className="w-4 h-4 text-zone-accent ml-auto" />
                    )}
                  </button>
                ))}
              </div>

              <button
                onClick={() => setStep(2)}
                disabled={!gender}
                className="btn-primary w-full flex items-center justify-center gap-2 mt-6"
              >
                Continuar
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="username" {...slide} className="card p-6">
              <h2 className="font-display font-bold text-2xl text-zone-text mb-1">
                Seu apelido
              </h2>
              <p className="text-zone-muted text-sm font-body mb-6">
                Como as pessoas vão te encontrar. Pode mudar depois.
              </p>

              <div className="relative mb-4">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zone-muted" />
                <input
                  type="text"
                  value={username}
                  onChange={e => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="seu_apelido"
                  maxLength={24}
                  className="input-field pl-10"
                  autoFocus
                />
              </div>

              <p className="text-zone-muted text-xs font-body mb-6">
                Apenas letras minúsculas, números e _
              </p>

              {/* Avatar color picker */}
              <div className="mb-6">
                <p className="text-zone-muted text-xs font-body mb-3">Cor do avatar</p>
                <div className="flex gap-2 flex-wrap">
                  {AVATAR_COLORS.map(c => (
                    <button
                      key={c}
                      onClick={() => setAvatarColor(c)}
                      style={{ background: c }}
                      className={`w-8 h-8 rounded-full transition-all duration-150 ${
                        avatarColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-zone-card scale-110' : 'opacity-60 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              {/* Preview */}
              {username && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="flex items-center gap-3 bg-zone-surface border border-zone-border rounded-xl p-3 mb-6"
                >
                  <div
                    className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-display font-bold text-white flex-shrink-0"
                    style={{ background: avatarColor }}
                  >
                    {username[0]?.toUpperCase()}
                  </div>
                  <div>
                    <p className="text-zone-text text-sm font-medium font-body">{username}</p>
                    <p className="text-zone-muted text-xs font-body">
                      {gender === 'male' ? 'Homem' : gender === 'female' ? 'Mulher' : 'Usuário'}
                    </p>
                  </div>
                </motion.div>
              )}

              <button
                onClick={handleFinish}
                disabled={loading || username.trim().length < 3}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                {loading ? (
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <>
                    Entrar no ZoneChat
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
