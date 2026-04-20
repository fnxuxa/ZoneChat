# ZoneChat

Chat em tempo real por área no mapa. Selecione uma região, veja quem está lá, converse.

## Stack

- React 18 + Vite
- Tailwind CSS (dark theme)
- Framer Motion (animações)
- Leaflet + react-leaflet (mapa)
- Supabase (auth + realtime + DB)
- Lucide React (ícones)
- Sonner (toasts)

## Setup

### 1. Instalar dependências

```bash
npm install
```

### 2. Variáveis de ambiente

```bash
cp .env.example .env
```

Preencha com suas credenciais do Supabase.

### 3. Banco de dados

Rode o SQL do arquivo `src/lib/supabaseClient.js` no SQL Editor do Supabase.
Está nos comentários do arquivo, seção "SUPABASE — SQL para criar as tabelas".

Passos no Supabase:
1. Crie um novo projeto
2. Vá em SQL Editor → New query
3. Cole e rode todo o SQL dos comentários
4. Habilite "Anonymous sign-ins" em Authentication → Settings → Auth Providers

### 4. Rodar local

```bash
npm run dev
```

### 5. Deploy Vercel

```bash
npx vercel --prod
```

Adicione as env vars no painel da Vercel.

## Arquivos

```
src/
├── App.jsx               # Roteador raiz (sem React Router)
├── main.jsx              # Entry point
├── index.css             # Tailwind + estilos globais
├── lib/
│   └── supabaseClient.js # Cliente Supabase + SQL schema
└── components/
    ├── LoginPage.jsx     # Login / signup / convidado
    ├── OnboardingFlow.jsx# Alerta 18+, gênero, username
    ├── MapPage.jsx       # Mapa + seleção de zona
    ├── PeopleList.jsx    # Bottom sheet com pessoas
    └── ChatPage.jsx      # Chat 1:1 em tempo real
```

## Lógica de sobreposição

Duas seleções entram no mesmo grupo apenas se a intersecção for ≥ 30% da menor área.
Calculado no frontend com `calcOverlap()` em `MapPage.jsx`.
Para produção: mover cálculo para Edge Function no Supabase.

## Monetização futura

- Boost de visibilidade (aparecer primeiro na lista)
- Zona ativa por mais tempo (padrão: 4h)
- Salas +18 premium
- Filtros avançados (gênero, % mínimo)
