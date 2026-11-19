# AGENTS.md

## Estado atual (nov/2026) — LEIA PRIMEIRO

O produto foi refeito: **nao existe mais mapa/zona no app**. ZoneChat agora e um **mural por cidade + chat privado**.

- Abas: `community` (Mural, tela inicial), `convs` (Mensagens), `profile` (Perfil). `MapPage`, `PeoplePage`, `RandomMatchCard`, eventos/pins no mapa e grupos por area nao sao mais importados (arquivos legados, podem ser removidos).
- `CommunityPage.jsx`: mural com alcance Cidade/Estado/Brasil, modo turista (ver outra cidade), tags, Em alta, respostas (`community_replies`), posts impulsionados e "Chamar no privado".
- Cidade: `profiles.city/state` (lista IBGE via `src/lib/brLocations.js`), escolhida no onboarding ou no card `CityPrivacyCard` do perfil. Troca gratis 1x/7 dias (trigger). `profiles.hide_city` mostra so a UF nos posts; no feed Brasil nunca aparece cidade.
- Posts: expiram em 24h (72h premium), decidido no servidor por trigger. Postar na propria cidade e no Brasil e gratis; postar em outra cidade exige premium (RLS).
- Monetizacao: catalogo em `supabase/functions/_shared/products.ts` (preco real) e `src/lib/products.js` (exibicao). Passes `pass_24h/7d/30d`, boosts `boost_city`, `boost_national`, `revive_post`. `create-premium-payment` + `mercadopago-webhook` usam `grantOrder` (idempotente). `premium_until` e a fonte de verdade do premium.
- Banco: mudancas novas vao em `supabase/migrations/` e sao aplicadas com `supabase db push --linked` (projeto `wscbykptsmzsemoxrzui`).
- Deploy do site: push na `main` de `github.com/fnxuxa/ZoneChat` (Vercel publica sozinha).

O restante deste arquivo descreve a versao antiga com mapa e serve so como historico.

## Projeto (versao antiga, com mapa)

ZoneChat e um app React + Supabase de chat baseado em regioes no mapa. O usuario seleciona uma area no Leaflet, encontra pessoas com zonas sobrepostas, abre conversas 1:1 e tambem pode criar/entrar em grupos regionais.

## Stack e comandos

- React 18 + Vite.
- Tailwind CSS com tema escuro em `tailwind.config.js`.
- Leaflet/react-leaflet para mapa.
- Supabase para auth, banco, storage e realtime.
- Supabase Edge Functions para checkout/webhook do Mercado Pago.
- Framer Motion para animacoes.
- Sonner para toasts.

Comandos principais:

```bash
npm install
npm run dev
npm run build
```

Use `npm run build` antes de finalizar mudancas de codigo.

## Arquitetura atual

- `src/App.jsx`: roteador manual por estado (`mode` e `tab`), sessao Supabase, perfil, zona ativa, pessoas proximas, contagem de mensagens nao lidas e online.
- `src/components/MapPage.jsx`: mapa, selecao de zona pessoal, heatmap agregado de atividade, criacao de grupo por area, calculo de escala/overlap e carregamento da zona ativa.
- `src/components/PeoplePage.jsx`: abas de pessoas e grupos que intersectam a zona do usuario.
- `src/components/ChatPage.jsx`: chat 1:1 com texto, imagem, video, audio, upload no bucket `media`, signed URLs e realtime em `messages`.
- `src/components/GroupChatPage.jsx`: chat de grupo regional com entrada de membros, painel de membros, texto, imagem, video, audio e realtime em `group_messages`.
- `src/components/ConversationList.jsx`: lista de conversas 1:1, polling de 10s, nao lidas e permissao basica de notificacao.
- `src/components/LoginPage.jsx`: login, cadastro e convidado anonimo.
- `src/components/OnboardingFlow.jsx`: confirmacao +18, genero, username e cor do avatar.
- `src/components/ProfilePage.jsx`: edicao de username, cor/foto do avatar e logout.
- `src/components/PeopleList.jsx`: parece ser uma versao antiga de lista/bottom sheet e nao e importada pelo fluxo atual.
- `src/lib/supabaseClient.js`: cliente Supabase e SQL comentado para schema, RLS, realtime, storage e cron.

## Dados principais

Tabelas documentadas em `src/lib/supabaseClient.js`:

- `profiles`: usuario, genero, convidado, avatar.
- `zones`: area ativa do usuario em `bounds` JSON `{ north, south, east, west }`.
- `conversations`: conversa 1:1 com `user_a` e `user_b` ordenados por id no cliente.
- `messages`: mensagens 1:1, tipos `text`, `image`, `audio`, `video`, `read_by`.
- `region_groups`: grupos por area, criador, escala, limite de membros.
- `region_group_members`: membros dos grupos.
- `group_messages`: mensagens de grupo.
- `group_invites`: convites pendentes para grupos regionais.
- `blocks`: bloqueios 1:1 feitos pelo usuario.
- `reports`: denuncias de conversa/grupo/mensagem para moderacao.
- `premium_orders`: pedidos de passe premium via Mercado Pago.

## Regras de produto existentes

- A zona pessoal e um retangulo desenhado no mapa.
- Pessoas aparecem quando a sobreposicao da zona delas com a zona atual passa do limiar local `OVERLAP_THRESHOLD = 0.25`.
- Grupos aparecem quando existe qualquer intersecao com a zona atual.
- Mensagens 1:1 e de grupo sao planejadas para expirar em 48h via cron SQL.
- A localizacao exata do usuario nao e exposta; o app trabalha por area selecionada.
- O mapa mostra atividade de forma agregada por grade grossa, nao por pins individuais.
- O contador online usa Supabase Realtime Presence, nao contagem de zonas.
- Zona pessoal tem limite minimo de 2 km2. Gratis permite ate 650.000 km2 por 4h; premium preparado para ate 2.500.000 km2 por 24h.
- Grupo regional tem limite minimo de 5 km2. Gratis permite ate 250.000 km2 por 48h; premium preparado para ate 1.000.000 km2 por 168h.
- Gratis pode criar 1 grupo ativo; premium fica preparado para 5 grupos ativos.
- Ao selecionar uma zona, o app mostra um resumo com quantidade de pessoas e grupos encontrados.
- Grupos regionais tem `topic`/tag (`geral`, `eventos`, `amizade`, `ajuda`, `compra_venda`, `adulto`).
- Pessoas podem ser convidadas para grupos ativos criados pelo usuario via `group_invites`.
- Chat 1:1 tem acoes de bloquear usuario e denunciar conversa.
- Notificacoes in-app usam toast quando o contador de mensagens nao lidas sobe fora da aba de mensagens.
- A tela simples de premium existe como modal de upsell e renderiza o Payment Brick do Mercado Pago.
- Premium inicial e passe unico de 6h por R$ 4,90 via Mercado Pago Checkout Transparente com Payment Brick.
- `profiles.premium_until` e a fonte principal de validade do passe. Compras aprovadas somam tempo ao fim atual se ainda estiver ativo.
- Edge Functions:
  - `create-premium-payment`: processa o pagamento do Payment Brick.
  - `mercadopago-webhook`: valida pagamento aprovado e atualiza `premium_until`.

## Padroes de implementacao

- Preserve o estilo visual escuro, denso e mobile-first.
- Prefira componentes pequenos e estados locais; o projeto ainda nao usa React Router nem state manager.
- Ao mexer no mapa, respeite `WORLD_BOUNDS` em `MapPage.jsx` para nao pedir tiles invalidos do CARTO.
- Ao animar elementos centralizados com Framer Motion, use `x: '-50%'` dentro de `initial/animate/exit` em vez de misturar `transform` no `style`.
- Para media privada, salve path relativo no banco e gere signed URL na leitura, como em `ChatPage.jsx`.
- Nao duplique mais logica de overlap/escala; se for tocar nisso, crie helpers compartilhados em `src/lib/geo.js`.
- Antes de criar novos campos/tabelas, atualize tambem o SQL comentado em `src/lib/supabaseClient.js`.

## Riscos e debitos tecnicos

- Ha textos com mojibake no codigo, ou seja, acentos e pontuacao aparecem como sequencias quebradas. Uma tarefa util e normalizar os arquivos para UTF-8 real.
- `OVERLAP_THRESHOLD`, `calcOverlap` e `getScale` aparecem em mais de um lugar. Centralizar reduz bugs.
- Matching de pessoas/grupos acontece no frontend buscando todas as zonas/grupos ativos. Para escala real, mover para PostGIS/RPC/Edge Function.
- `ConversationList.jsx` usa polling e faz consultas N+1 por conversa. Pode ficar caro rapido.
- Online atual e baseado em zonas ativas, nao presenca real.
- `ProfilePage.jsx` usa public URL para avatar, enquanto chat usa signed URL. Decidir se avatar sera publico ou privado e ajustar RLS/storage.
- `PeopleList.jsx` parece legado e pode ser removido depois de confirmar que nao ha uso.

## Ideias boas para adicionar

### Prioridade alta

1. Filtros de descoberta
   - Filtrar por escala (`Bairro`, `Cidade`, `Estado`), genero e percentual minimo de overlap.
   - Manter defaults simples para nao prejudicar descoberta.

2. Notificacoes in-app
   - Toast/banner quando chegar mensagem fora da aba atual.
   - Pode evoluir para push notification com service worker.

### Prioridade media

4. Mapa com marcadores anonimos agregados
   - Mostrar contadores por area/cluster em vez de pins de usuarios.
   - Bom para dar vida ao mapa sem quebrar privacidade.

5. Convite rapido para grupo
   - Na lista de pessoas, botao para convidar alguem para grupo regional compartilhado.
   - Exige tabela `group_invites` ou mensagem especial.

6. Moderacao basica
   - Bloquear usuario, denunciar mensagem, ocultar conversa.
   - Tabelas sugeridas: `blocks`, `reports`.

7. Feed local temporario
    - Um mural por regiao para posts curtos que somem em 24/48h.
    - Ajuda o app a ter conteudo mesmo quando o chat direto esta vazio.

### Prioridade futura

11. PostGIS/RPC para matching
    - Guardar retangulos como geometria e calcular intersecao no banco.
    - Evita baixar todas as zonas para cada usuario.

12. Boost monetizavel
    - Perfil ou grupo patrocinado aparece acima na regiao por tempo limitado.
    - Precisa manter clareza visual para nao parecer resultado organico.

13. Salas tematicas por regiao
    - Tags como "eventos", "amizade", "trabalho", "role", "+18".
    - Pode virar campo `topic` em `region_groups`.

14. Busca de lugar
    - Campo para pesquisar cidade/bairro e mover mapa ate la.
    - Usar provider de geocoding com cuidado de custo e privacidade.

15. Modo viagem
    - Usuario salva areas favoritas e alterna entre elas sem redesenhar sempre.
    - Tabela `saved_zones`.

## Sugestao de proximo passo tecnico

Antes de features grandes, vale fazer uma refatoracao pequena:

1. Criar `src/lib/geo.js` com `calcAreaKm2`, `getScale`, `calcOverlap`, `WORLD_BOUNDS` e `OVERLAP_THRESHOLD`.
2. Trocar `MapPage.jsx`, `PeoplePage.jsx` e `App.jsx` para usar esses helpers.
3. Corrigir os textos com encoding quebrado.
4. Remover ou arquivar `PeopleList.jsx` se confirmado que nao e usado.

Depois disso, a melhor feature para implementar primeiro e "expiracao visual da zona", porque reforca o conceito central do app e prepara monetizacao/renovacao sem exigir infraestrutura pesada.
