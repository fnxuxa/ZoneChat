// Apaga do Storage as midias de chat 1:1 e de grupo com mais de 48h.
// As mensagens ja sao apagadas por cron em 48h, mas os arquivos ficavam orfaos no bucket
// (ocupando os 1GB do plano free). Usa a API do Storage (nao SQL) para remover o arquivo de verdade.
//
// Agendamento (SQL Editor, depois de deploy e de `supabase secrets set CLEANUP_SECRET=...`):
//   select cron.schedule('cleanup-expired-media', '30 */6 * * *', $$
//     select net.http_post(
//       url := 'https://<PROJECT_REF>.supabase.co/functions/v1/cleanup-expired-media',
//       headers := jsonb_build_object('x-cleanup-secret', '<CLEANUP_SECRET>', 'Content-Type', 'application/json')
//     ) $$);
import { createClient } from 'npm:@supabase/supabase-js@2'

// Inline (sem ../_shared) para funcionar em deploy pelo painel, que envia so este arquivo.
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cleanup-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const BUCKET = 'media'
const PREFIXES = ['chats', 'groups']
const MAX_AGE_MS = 48 * 60 * 60 * 1000
const PAGE = 1000

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const secret = Deno.env.get('CLEANUP_SECRET')
  if (!secret || req.headers.get('x-cleanup-secret') !== secret) {
    return jsonResponse({ error: 'unauthorized' }, 401)
  }

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const storage = supabase.storage.from(BUCKET)
  const cutoff = Date.now() - MAX_AGE_MS
  let removed = 0

  for (const prefix of PREFIXES) {
    const { data: folders } = await storage.list(prefix, { limit: PAGE })
    for (const folder of folders || []) {
      const folderPath = `${prefix}/${folder.name}`
      const { data: files } = await storage.list(folderPath, { limit: PAGE })
      const expired = (files || [])
        .filter((f) => f.id && f.created_at && new Date(f.created_at).getTime() < cutoff)
        .map((f) => `${folderPath}/${f.name}`)
      if (expired.length > 0) {
        const { error } = await storage.remove(expired)
        if (!error) removed += expired.length
      }
    }
  }

  return jsonResponse({ removed })
})
