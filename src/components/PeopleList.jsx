import { motion } from 'framer-motion'
import { X, RefreshCw, MessageCircle, Users, Zap } from 'lucide-react'

function OverlapBar({ pct }) {
  const color = pct >= 0.8 ? '#00d4aa' : pct >= 0.5 ? '#6c63ff' : '#ffa94d'
  return (
    <div className="mt-2">
      <div className="flex items-center justify-between mb-1">
        <span className="text-zone-muted text-[10px] font-body">área em comum</span>
        <span className="font-mono text-[10px] font-medium" style={{ color }}>
          {Math.round(pct * 100)}%
        </span>
      </div>
      <div className="h-1 bg-zone-surface rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${Math.round(pct * 100)}%`, background: color }}
        />
      </div>
    </div>
  )
}

function PersonCard({ person, onChat }) {
  const initials = person.username.slice(0, 2).toUpperCase()
  const genderLabel = person.gender === 'male' ? 'H' : person.gender === 'female' ? 'M' : '—'

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 p-3 rounded-xl bg-zone-surface border border-zone-border hover:border-zone-ghost transition-all duration-200"
    >
      <div className="relative flex-shrink-0">
        <div
          className="w-11 h-11 rounded-full flex items-center justify-center text-sm font-display font-bold text-white"
          style={{ background: person.avatar_color || '#6c63ff' }}
        >
          {initials}
        </div>
        <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-zone-teal rounded-full border-2 border-zone-card online-dot" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-zone-text text-sm font-body font-medium truncate">
            {person.username}
          </span>
          <span className="text-zone-muted text-[10px] font-mono bg-zone-card px-1.5 py-0.5 rounded">
            {genderLabel}
          </span>
        </div>
        <OverlapBar pct={person.overlap} />
      </div>

      <button
        onClick={() => onChat(person)}
        className="flex-shrink-0 w-9 h-9 bg-zone-accent/10 hover:bg-zone-accent/20 border border-zone-accent/30 rounded-xl flex items-center justify-center transition-all duration-200 active:scale-95"
      >
        <MessageCircle className="w-4 h-4 text-zone-accent" />
      </button>
    </motion.div>
  )
}

export default function PeopleList({ people, loading, onClose, onRefresh, onOpenChat, profile }) {
  return (
    <motion.div
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={{ type: 'spring', damping: 28, stiffness: 300 }}
      className="absolute bottom-0 left-0 right-0 z-30 bg-zone-card border-t border-zone-border rounded-t-3xl shadow-2xl"
      style={{ maxHeight: '70vh' }}
    >
      {/* Handle */}
      <div className="flex justify-center pt-3 pb-1">
        <div className="w-10 h-1 bg-zone-border rounded-full" />
      </div>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-zone-border">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-zone-accent/10 border border-zone-accent/20 rounded-lg flex items-center justify-center">
            <Users className="w-3.5 h-3.5 text-zone-accent" />
          </div>
          <div>
            <p className="text-zone-text text-sm font-body font-medium">
              {loading ? 'Buscando...' : `${people.length} pessoa${people.length !== 1 ? 's' : ''} na sua área`}
            </p>
            <p className="text-zone-muted text-[10px] font-body">mínimo 30% de zona em comum</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="p-2 text-zone-muted hover:text-zone-text transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={onClose} className="p-2 text-zone-muted hover:text-zone-text transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* List */}
      <div className="overflow-y-auto p-4 space-y-2" style={{ maxHeight: 'calc(70vh - 100px)' }}>
        {loading ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3">
            <div className="w-8 h-8 border-2 border-zone-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-zone-muted text-sm font-body">Calculando sobreposições...</p>
          </div>
        ) : people.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-center">
            <div className="w-14 h-14 bg-zone-surface border border-zone-border rounded-2xl flex items-center justify-center">
              <Zap className="w-7 h-7 text-zone-muted" />
            </div>
            <div>
              <p className="text-zone-text text-sm font-body font-medium">Ninguém na sua área ainda</p>
              <p className="text-zone-muted text-xs font-body mt-1">
                Tente selecionar uma região maior ou aguarde outros usuários
              </p>
            </div>
          </div>
        ) : (
          people.map((person, i) => (
            <motion.div
              key={person.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
            >
              <PersonCard person={person} onChat={onOpenChat} />
            </motion.div>
          ))
        )}
      </div>
    </motion.div>
  )
}
