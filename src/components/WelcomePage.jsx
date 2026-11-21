import { motion } from 'framer-motion'
import { Check, ArrowRight, MessageCircle, MapPin, Clock } from 'lucide-react'

// Pagina de sucesso exibida em /bem-vindo logo apos o cadastro.
// E a URL usada como "pagina de confirmacao" de conversao no Google Ads.
export default function WelcomePage({ profile, onContinue }) {
  const city = profile?.city ? `${profile.city}${profile.state ? ` - ${profile.state}` : ''}` : null

  const tips = [
    { icon: MapPin, text: city ? `Veja o que ${city} está postando no mural.` : 'Veja o que a sua cidade está postando no mural.' },
    { icon: MessageCircle, text: 'Responda posts ou chame alguém no privado.' },
    { icon: Clock, text: 'Posts somem em 24h — fale o que quiser.' },
  ]

  return (
    <div className="min-h-screen bg-zone-bg flex items-center justify-center px-4 relative overflow-hidden">
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-80 h-80 bg-zone-accent/10 rounded-full blur-3xl" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="w-full max-w-sm relative z-10 card p-6 text-center"
      >
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.1, type: 'spring', stiffness: 260, damping: 18 }}
          className="mx-auto mb-4 w-16 h-16 rounded-full bg-zone-accent/15 border border-zone-accent/40 flex items-center justify-center"
        >
          <Check className="w-8 h-8 text-zone-accent" />
        </motion.div>

        <h1 className="font-display font-bold text-2xl text-zone-text mb-1">
          Conta criada!
        </h1>
        <p className="text-zone-muted text-sm font-body mb-6">
          {profile?.username ? `Bem-vindo(a) ao ZoneChat, ${profile.username}.` : 'Bem-vindo(a) ao ZoneChat.'}
        </p>

        <ul className="space-y-3 text-left mb-6">
          {tips.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-3 text-sm font-body text-zone-text">
              <Icon className="w-4 h-4 text-zone-accent mt-0.5 shrink-0" />
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <button
          onClick={onContinue}
          className="btn-primary w-full flex items-center justify-center gap-2"
        >
          Entrar no ZoneChat
          <ArrowRight className="w-4 h-4" />
        </button>
      </motion.div>
    </div>
  )
}
