# Deploy ZoneChat

## Vercel

Configure no projeto da Vercel:

```bash
VITE_SUPABASE_URL=https://wscbykptsmzsemoxrzui.supabase.co
VITE_SUPABASE_ANON_KEY=...
VITE_MERCADO_PAGO_PUBLIC_KEY=...
```

Build command:

```bash
npm run build
```

Output directory:

```bash
dist
```

## Supabase Edge Functions

O fluxo premium usa Checkout Transparente com Payment Brick.

Configure os secrets no Supabase:

```bash
supabase secrets set MERCADO_PAGO_ACCESS_TOKEN="..." --project-ref wscbykptsmzsemoxrzui
supabase secrets set MERCADO_PAGO_WEBHOOK_SECRET="..." --project-ref wscbykptsmzsemoxrzui
supabase secrets set APP_URL="https://sua-url-da-vercel.vercel.app" --project-ref wscbykptsmzsemoxrzui
```

Enquanto o dominio nao propaga, use a URL da Vercel em `APP_URL`.
Depois troque para:

```bash
supabase secrets set APP_URL="https://zonechat.com.br" --project-ref wscbykptsmzsemoxrzui
```

Deploy das functions:

```bash
supabase functions deploy create-premium-payment --project-ref wscbykptsmzsemoxrzui --workdir "C:\Users\Vitor\Desktop\projeto\geochat" --use-api
supabase functions deploy mercadopago-webhook --project-ref wscbykptsmzsemoxrzui --workdir "C:\Users\Vitor\Desktop\projeto\geochat" --use-api --no-verify-jwt
```

Se o deploy retornar `403`, o token logado no Supabase CLI nao tem permissao no projeto. Rode `supabase login` com a conta dona/admin do projeto ou gere um access token nessa conta.

## Mercado Pago

Webhook:

```text
https://wscbykptsmzsemoxrzui.supabase.co/functions/v1/mercadopago-webhook
```

Evento:

```text
payment / Pagamentos
```
