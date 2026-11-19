// supabase/functions/create-boost-payment/index.ts
//
// Boost de perfil: o perfil aparece na faixa "Em destaque agora" no topo do
// mural (cidade, estado e Brasil) enquanto profiles.boost_until estiver ativo.
//
// Fluxo:
// 1. Recebe formData (do Brick ou do Pix manual) + durationMinutes
// 2. Valida a duracao contra BOOST_PLANS (o PRECO vem daqui, nunca do cliente)
// 3. Cria o registro em profile_boosts com status 'pending'
// 4. Chama a API do Mercado Pago pra processar o pagamento
// 5. Se aprovado na hora: marca 'approved' e chama activate_profile_boost()
// 6. Se pending (Pix): o webhook create-payment-webhook ativa quando aprovar
//
// Versao anterior (deploy v5) aceitava qualquer durationMinutes vindo do
// cliente cobrando sempre R$ 2,90. Agora so duracoes do catalogo valem.

import { serve } from 'https://deno.land/std@0.203.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const MP_ACCESS_TOKEN = Deno.env.get('MERCADO_PAGO_ACCESS_TOKEN')!
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

// Manter em sincronia com BOOST_PLANS em src/lib/products.js (so exibicao).
const BOOST_PLANS: Record<number, { priceCents: number; label: string }> = {
  30: { priceCents: 290, label: '30min' },
  // 120 (2h, R$ 6,90) volta quando o boost de 30 min passar de 10 vendas.
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return jsonError('missing auth', 401)

    const supabaseClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      global: { headers: { Authorization: authHeader } },
    })
    const { data: userData, error: userError } = await supabaseClient.auth.getUser()
    if (userError || !userData?.user?.id) return jsonError('invalid session', 401)
    const userId = userData.user.id

    const body = await req.json()
    const formData = body?.formData
    const durationMinutes = Number(body?.durationMinutes || 30)
    if (!formData) return jsonError('missing formData', 400)

    const plan = BOOST_PLANS[durationMinutes]
    if (!plan) return jsonError('invalid duration', 400)

    // 1. cria o registro pending
    const { data: boostRow, error: insertError } = await supabaseClient
      .from('profile_boosts')
      .insert({
        user_id: userId,
        duration_minutes: durationMinutes,
        price_cents: plan.priceCents,
        payment_status: 'pending',
      })
      .select()
      .single()
    if (insertError) throw insertError

    // 2. processa no Mercado Pago
    const mpResponse = await fetch('https://api.mercadopago.com/v1/payments', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${MP_ACCESS_TOKEN}`,
        'X-Idempotency-Key': boostRow.id,
      },
      body: JSON.stringify({
        transaction_amount: plan.priceCents / 100,
        description: `ZoneChat — perfil em destaque ${plan.label}`,
        payment_method_id: formData.payment_method_id,
        token: formData.token,
        installments: formData.installments || 1,
        issuer_id: formData.issuer_id,
        payer: formData.payer,
        metadata: { boost_id: boostRow.id, user_id: userId, kind: 'profile_boost' },
        notification_url: `${SUPABASE_URL}/functions/v1/create-payment-webhook`,
      }),
    })

    const paymentResult = await mpResponse.json()
    if (!mpResponse.ok) {
      await supabaseClient.from('profile_boosts').update({ payment_status: 'rejected' }).eq('id', boostRow.id)
      return jsonError(paymentResult.message || 'mercado pago recusou o pagamento', 402, paymentResult)
    }

    const status = paymentResult.status // approved | pending | in_process | rejected
    await supabaseClient
      .from('profile_boosts')
      .update({ payment_id: String(paymentResult.id), payment_status: status === 'approved' ? 'approved' : status })
      .eq('id', boostRow.id)

    if (status === 'approved') {
      const { error: activateError } = await supabaseClient.rpc('activate_profile_boost', { p_boost_id: boostRow.id })
      if (activateError) console.error('activate_profile_boost failed:', activateError)
    }

    return new Response(JSON.stringify(paymentResult), { headers: { 'Content-Type': 'application/json', ...corsHeaders }, status: 200 })
  } catch (err) {
    console.error('create-boost-payment error:', err)
    return jsonError(err?.message || 'internal error', 500)
  }
})

function jsonError(message: string, status: number, details?: unknown) {
  return new Response(JSON.stringify({ error: message, details }), {
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
    status,
  })
}
