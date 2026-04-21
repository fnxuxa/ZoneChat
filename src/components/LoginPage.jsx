import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { MapPin, Mail, Lock, Eye, EyeOff, ArrowRight, Zap } from 'lucide-react'
import { supabase } from '../lib/supabaseClient'
import { toast } from 'sonner'

export default function LoginPage({ onSuccess }) {
  const [tab, setTab] = useState('login') // login | signup
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [loading, setLoading] = useState(false)

  async function handleAuth(e) {
    e.preventDefault()
    setLoading(true)
    try {
      if (tab === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        onSuccess()
      } else {
        const { error } = await supabase.auth.signUp({ email, password })
        if (error) throw error
        toast.success('Conta criada! Verifique seu e-mail.')
      }
    } catch (err) {
      toast.error(err.message || 'Erro ao autenticar')
    } finally {
      setLoading(false)
    }
  }

  async function handleGuest() {
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInAnonymously()
      if (error) throw error
      onSuccess()
    } catch (err) {
      toast.error('Erro ao entrar como convidado')
    } finally {
      setLoading(false)
    }
  }

  async function handleGoogleAuth() {
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            prompt: 'select_account',
          },
        },
      })

      if (error) throw error
    } catch (err) {
      toast.error(err.message || 'Erro ao entrar com Google')
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-zone-bg flex flex-col items-center justify-center px-4 relative overflow-hidden">
      {/* Background decoration */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-zone-accent/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-64 h-64 bg-zone-teal/5 rounded-full blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage: `linear-gradient(#6c63ff 1px, transparent 1px), linear-gradient(90deg, #6c63ff 1px, transparent 1px)`,
            backgroundSize: '60px 60px',
          }}
        />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="w-full max-w-sm relative z-10"
      >
        {/* Logo */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-14 h-14 bg-zone-accent/10 border border-zone-accent/30 rounded-2xl mb-4">
            <MapPin className="w-7 h-7 text-zone-accent" />
          </div>
          <h1 className="font-display font-bold text-3xl text-zone-text tracking-tight">ZoneChat</h1>
          <p className="text-zone-muted text-sm mt-1.5 font-body">
            Selecione uma área. Converse com quem está lá.
          </p>
        </div>

        {/* Card */}
        <div className="card p-6">
          {/* Tabs */}
          <div className="flex bg-zone-surface rounded-xl p-1 mb-6">
            {['login', 'signup'].map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 py-2 text-sm font-body font-medium rounded-lg transition-all duration-200 ${
                  tab === t
                    ? 'bg-zone-accent text-white'
                    : 'text-zone-muted hover:text-zone-text'
                }`}
              >
                {t === 'login' ? 'Entrar' : 'Criar conta'}
              </button>
            ))}
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            <div className="relative">
              <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zone-muted" />
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="seu@email.com"
                required
                className="input-field pl-10"
              />
            </div>

            <div className="relative">
              <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zone-muted" />
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Senha"
                required
                minLength={6}
                className="input-field pl-10 pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zone-muted hover:text-zone-text transition-colors"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full flex items-center justify-center gap-2"
            >
              {loading ? (
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  {tab === 'login' ? 'Entrar' : 'Criar conta'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="flex items-center gap-3 my-5">
            <div className="flex-1 h-px bg-zone-border" />
            <span className="text-zone-muted text-xs font-body">ou</span>
            <div className="flex-1 h-px bg-zone-border" />
          </div>

          <button
            type="button"
            onClick={handleGoogleAuth}
            disabled={loading}
            className="btn-ghost w-full flex items-center justify-center gap-2 mb-3"
          >
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white text-[13px] font-bold text-zone-bg">
              G
            </span>
            {tab === 'login' ? 'Entrar com Google' : 'Criar conta com Google'}
          </button>

          <button
            onClick={handleGuest}
            disabled={loading}
            className="btn-ghost w-full flex items-center justify-center gap-2"
          >
            <Zap className="w-4 h-4" />
            Entrar como convidado
          </button>
        </div>

        <p className="text-center text-zone-muted/60 text-xs mt-6 font-body leading-relaxed px-4">
          Ao continuar, você confirma ter 18 anos ou mais e concorda com os{' '}
          <a href="/termos-de-uso" className="text-zone-accent hover:text-zone-teal transition-colors">
            Termos de Uso
          </a>{' '}
          e a{' '}
          <a href="/politica-de-privacidade" className="text-zone-accent hover:text-zone-teal transition-colors">
            Política de Privacidade
          </a>
          .
        </p>
      </motion.div>
    </div>
  )
}
