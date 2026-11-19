import { useState } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import {
  GENDER_OPTIONS, SEEKING_OPTIONS, ageFromBirthdate, maskBirthdateInput, parseBirthdateInput,
} from '../lib/adult'

function OptionRow({ options, value, onChange }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${options.length}, 1fr)`, gap: 8 }}>
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            style={{
              minHeight: 48, borderRadius: 14, cursor: 'pointer',
              border: `1px solid ${active ? 'rgba(255,77,109,0.75)' : '#2a2a3d'}`,
              background: active ? 'rgba(255,77,109,0.16)' : '#12121a',
              color: active ? '#fff' : '#b5b5cb',
              fontFamily: 'DM Sans, sans-serif', fontSize: 14, fontWeight: 700,
            }}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

// Tela unica de entrada no +18: data de nascimento + genero + o que procura.
export default function AdultEntryForm({ initialGender = '', initialSeeking = '', askGender = true, busy = false, submitLabel = 'Entrar na Sala +18', onSubmit }) {
  const [birthInput, setBirthInput] = useState('')
  const [gender, setGender] = useState(initialGender)
  const [seeking, setSeeking] = useState(initialSeeking)
  const [touched, setTouched] = useState(false)

  const birthdate = parseBirthdateInput(birthInput)
  const age = ageFromBirthdate(birthdate)
  const underage = birthdate && age !== null && age < 18
  const birthError = touched && birthInput.length > 0 && (!birthdate ? 'Data inválida (dd/mm/aaaa)' : underage ? 'Só para maiores de 18 anos.' : '')
  const ready = Boolean(birthdate && !underage && (!askGender || gender) && seeking)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        setTouched(true)
        if (ready) onSubmit?.({ birthdate, gender: askGender ? gender : undefined, seeking })
      }}
      style={{ display: 'grid', gap: 16 }}
    >
      <label style={{ display: 'grid', gap: 6 }}>
        <span style={labelStyle}>Data de nascimento</span>
        <input
          inputMode="numeric"
          autoComplete="bday"
          placeholder="dd/mm/aaaa"
          value={birthInput}
          onChange={(event) => setBirthInput(maskBirthdateInput(event.target.value))}
          onBlur={() => setTouched(true)}
          className="input-field"
          style={{ fontSize: 18, letterSpacing: 1, textAlign: 'center', height: 52 }}
        />
        {birthError && <span style={{ color: '#ff7a7a', fontSize: 12, fontFamily: 'DM Sans, sans-serif' }}>{birthError}</span>}
      </label>

      {askGender && (
        <div style={{ display: 'grid', gap: 6 }}>
          <span style={labelStyle}>Eu sou</span>
          <OptionRow options={GENDER_OPTIONS} value={gender} onChange={setGender} />
        </div>
      )}

      <div style={{ display: 'grid', gap: 6 }}>
        <span style={labelStyle}>Quero conversar com</span>
        <OptionRow options={SEEKING_OPTIONS} value={seeking} onChange={setSeeking} />
      </div>

      <button
        type="submit"
        disabled={busy || !ready}
        style={{
          minHeight: 54, borderRadius: 16, border: 0, cursor: ready && !busy ? 'pointer' : 'not-allowed',
          background: ready ? 'linear-gradient(135deg, #ff4d6d, #c2185b)' : '#2a2a3d',
          color: '#fff', fontFamily: 'DM Sans, sans-serif', fontSize: 16, fontWeight: 800,
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
          boxShadow: ready ? '0 12px 32px rgba(255,77,109,0.35)' : 'none',
        }}
      >
        {busy ? 'Entrando...' : <>{submitLabel} <ArrowRight size={18} /></>}
      </button>

      <p style={{ margin: 0, display: 'flex', gap: 8, alignItems: 'flex-start', color: '#7a7a9a', fontSize: 11.5, lineHeight: 1.5, fontFamily: 'DM Sans, sans-serif' }}>
        <ShieldCheck size={14} style={{ flexShrink: 0, marginTop: 1 }} color="#9a9ab0" />
        <span>
          Ao entrar você confirma ter 18 anos ou mais e aceita os <a href="/termos-de-uso" style={{ color: '#c9c5ff' }}>Termos</a>.
          Conversas +18 só entre maiores, com consentimento. Proibido menores, venda de conteúdo e assédio: denúncia e bloqueio a 1 toque.
        </span>
      </p>
    </form>
  )
}

const labelStyle = { color: '#c9c9db', fontSize: 13, fontWeight: 700, fontFamily: 'DM Sans, sans-serif' }
