# PLANO ZONECHAT — consenso dos 3 agentes + decisões do dono

> Criado em 19/nov/2026. Base: análise de 3 agentes (pessimista, neutro, otimista) com dados reais
> do Google Search Console, Vercel, banco e painel do Supabase. Este arquivo é o roteiro de trabalho:
> marque `[x]` conforme for entregando.

---

## 1. Diagnóstico (dados reais)

| Dado | Valor |
|---|---|
| Cliques Google (28 dias) | **4.840** (~170/dia), CTR 13,2%, posição média 8,6 |
| Intenção de busca | **84% dos cliques em `/chat-18`** ("chat +18", "chat+18", "chat 18", "conversa +18"...) |
| Dispositivo | **94% celular** |
| Cadastros | ~90/dia no fim de out → **zero de 08 a 16/nov** (app fora do ar) → 58 em 18/nov |
| Gênero dos novos (28d) | **982 homens, 87 mulheres**, 19 outro |
| Conversas por modo (28d) | normal 403, **+18 só 9** (o +18 está escondido) |
| Vendas totais | **1 boost de perfil (R$ 2,90)**. Premium: 0. Moedas: 3 canceladas |
| Infra | Supabase FREE, grace period acabou em 09/out → estourou cota (egress 5,95/5 GB, logs 1,83/1 GB) → projeto restrito até o ciclo virar |
| SEO técnico | `/chat-18` indexada 2x (www e sem www); og:image em SVG (não aparece no WhatsApp) |
| Analytics | Vercel Web Analytics **desligado**; nenhum funil medido |

**Conclusão:** aquisição existe e é grátis. O problema é depois do clique: quem busca "chat +18" cai
num app que esconde o +18, mostra mural de cidade vazio e ficou 10 dias fora do ar. Com 90% homens,
o que vende é **ser visto e ser respondido**, não recursos abstratos.

---

## 2. Decisões do dono (19/nov)

- **Supabase Pro: ainda não.** Por isso, redução de egress/requests continua sendo prioridade e
  entra uma tela "voltamos já" quando a API falhar.
- **Foco total no +18**: quem chega pela busca +18 tem que achar o +18 em segundos, com chat
  liberado, cadastro de convidado em 1 toque e monetização clara.
- **"Sala +18" = pessoas online procurando +18** (lista de quem está online agora com +18 ativado,
  conversa 1:1). **Não** é um chat em grupo público (os 3 agentes rejeitaram por assédio/moderação/ECA).

---

## 3. Plano de execução

### Fase A — Consertos rápidos (sem mudança de banco)
- [x] **A1. Domínio único `www`**: `SITE_URL`, canonical, og:url, sitemap, robots → `https://www.zonechat.com.br`.
- [x] **A2. Redirects 301** no `vercel.json`: `/chat-adulto*` → `/chat-18`; `/buzzr`, `/alternativa-buzzr` → `/chat-anonimo`. Remover keywords omegle/buzzr do meta.
- [x] **A3. og:image PNG 1200×630** (hoje SVG) em `index.html` e `seo.js`.
- [x] **A4. Catálogo enxuto**: tirar passe 30 dias, impulsionar post, reviver post e boost de perfil 2h (boost 2h volta quando o de 30 min vender 10+ vezes). Ficam: **Passe 24h R$ 4,90**, **Passe 7d R$ 14,90** (âncora) e **Boost de perfil 30 min R$ 2,90**.
- [x] **A5. Esconder o que não vende/não funciona**: moedas/presentes no chat, enquetes, ticker, contador "online" por Presence na landing (gasta cota). "Em alta"/ranking só aparecem com conteúdo.
- [x] **A6. Tela "voltamos já"** quando o Supabase responder 402/5xx (em vez de cadastro falhando sem explicação).
- [x] **A7. Corrigir função `create-boost-payment`** (hoje aceita qualquer duração por R$ 2,90). Código pronto, deploy pendente de autorização (`verify_jwt`).

### Fase B — Foco +18 (o coração do plano) — ✅ feito e testado em 19/nov

**B1. Nova página `/chat-18` (landing)**
- Hero direto: "Chat +18 anônimo. Entre em 1 toque." + número real "**X pessoas online procurando +18 agora**" (vindo do banco com cache, não Presence).
- Prévia borrada da Sala +18 (apelidos, idade, cidade/UF de quem está online) para mostrar que tem gente.
- CTA único: **"Entrar agora — tenho 18+"**.
- Texto de regras curto: consentimento, sem menores, sem venda de conteúdo, denúncia/bloqueio.
- Prerender do HTML para o Google (Fase C se der trabalho).

**B2. Entrada em 1 toque (convidado)**
- Toque no CTA → **data de nascimento** (único campo obrigatório; bloqueia < 18) → login anônimo automático → **apelido gerado** (editável depois) + **gênero e "procuro: mulheres/homens/todos"** em 1 tela de botões grandes → cai **direto na Sala +18**.
- Cidade fica opcional, pedida depois.
- Quem entra pela home (não +18) segue o fluxo normal, que também fica curto.

**B3. Sala +18 (nova aba principal)**
- Lista de **quem está online agora com +18 ativado** (ativo nos últimos 10 min), mostrando apelido, idade, gênero, UF/cidade (respeita "esconder cidade"), foto (borrada se +18).
- Filtros grandes: **Mulheres / Homens / Todos**, **Minha cidade / Meu estado / Brasil**.
- Botão **"Chamar"** abre conversa 1:1 **já em modo +18** (os dois ativaram +18 e confirmaram idade = consentimento de entrada; qualquer um pode sair, bloquear ou denunciar).
- Topo da sala: perfis com **boost** ("Em destaque") — a faixa já codada vira o topo da sala.
- Toggle **"Estou procurando +18 agora"** no topo; presença por `last_active_at` atualizado a cada ~2 min com o app aberto (barato), não Presence global.
- Abas do app passam a ser: **Sala +18 · Mural · Mensagens · Perfil** (quem entrou pela `/chat-18` cai na Sala; os outros, no Mural).

**B4. Regras de segurança (obrigatórias)**
- Data de nascimento salva + data do aceite; +18 indisponível sem ela.
- Convidados **não enviam mídia** em conversa +18 (só texto); imagens sempre borradas até tocar.
- Denúncia e bloqueio em 1 toque na sala e no chat; banidos somem da sala.
- Nunca cobrar por conteúdo; cobrar só por **visibilidade e alcance** (regra do Mercado Pago).

**B5. Monetização clara (dentro da Sala)**
- **Limite grátis: 5 conversas novas sem resposta por dia** (para todos os perfis grátis — gênero é autodeclarado). Ao bater o limite → **Passe 24h R$ 4,90**: conversas ilimitadas, topo da sala, ver quem visitou.
- **Boost 30 min R$ 2,90** oferecido no momento certo: depois de mandar mensagem e não ter resposta em X minutos ("apareça no topo da sala").
- Mulheres não pagam nada (são quem faz a sala ter valor).

### Fase C — Retenção e medição
- [x] **C1. Ligar Vercel Web Analytics** (grátis no Hobby).
- [ ] **C2. Tabela `events`**: landing_view, guest_signup, sala_view, first_message, first_reply_received (por gênero), paywall_view, checkout_start, purchase.
- [ ] **C3. Push "alguém te respondeu"**, pedindo permissão logo após a 1ª mensagem enviada.
- [ ] **C4. Prerender das landing pages** (HTML estático por rota).
- [ ] **C5. Apagar código legado do mapa** (~8 mil linhas: MapPage, PeoplePage, PeopleList, RandomMatchCard, MapEvents*, MapSlotPhoto*, SponsoredEvent*, CreateMapEventModal, ShareZoneButton).
- [ ] **C6. Reduzir egress**: ConversationList N+1 → 1 RPC; mover mídia para Cloudflare R2 (sem custo de egress) se continuar estourando.

### Fase D — Depois, só com dados
- 2–3 páginas SEO novas com demanda comprovada ("chat +18 sem cadastro", "chat anônimo").
- Passe "Noite" 12h e "mensagem prioritária" como teste A/B.
- Páginas por estado só quando os murais estaduais tiverem posts reais.

---

## 4. O que os 3 agentes rejeitaram (e por quê)
- **Chat em grupo +18 público**: com 90% homens vira assédio coletivo; dev solo não modera em tempo real; risco máximo de ECA/Mercado Pago/Google.
- **27 páginas por estado agora**: conteúdo raso/duplicado, risco de penalização.
- **Moedas/presentes**: zero vendas e cara de "pagar mulher por atenção".

## 4b. Registro de execução (19/nov)
- Banco: migrations `20261119050000_sala_18` (birthdate, adult_enabled, seeking, last_active_at, RPCs `sala18_online`/`sala18_count`/`touch_active`, limite de 5 conversas novas sem resposta/24h, convidado sem foto/vídeo no +18), `..051000` (grants), `..052000` (ordem boost > premium).
- Funções publicadas: `create-boost-payment` (preço por duração no servidor; só 30 min), `create-premium-payment` + `mercadopago-webhook` (produtos fora do catálogo marcados `sellable:false`).
- Front: `/chat-18` nova (`AdultLandingPage`), entrada 1 toque (`AdultEntryForm` + `lib/adult.js`), aba **Sala +18** (`Sala18Page`), paywall no limite (ChatPage), aviso de instabilidade (`OutageBanner`).
- Presence global removida: "online" agora = `last_active_at` (heartbeat de 3 min via `touch_active`) e contador do topo = `sala18_count`.
- Teste ponta a ponta feito com convidado de teste `zona_1901` (gênero "Outro"), que saiu da sala ao final.
- Publicado no commit `97dcc38`; Vercel Web Analytics ligado (plano Hobby, grátis).

## 5. Metas para medir o sucesso
- Uptime: zero dias fora do ar.
- Funil `/chat-18` → convidado: > 35%.
- % de novos que **recebem 1ª resposta em 10 min** (por gênero).
- Conversão para pagante: 1–1,5% → R$ 130–250/mês no começo (paga a infra e prova o modelo).
