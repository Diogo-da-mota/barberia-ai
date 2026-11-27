/**
 * Chave de IA da barbearia (OpenAI ou Anthropic) para a Assistente. Só o proprietário ou o gerente da barbearia.
 *   POST { barbearia }                     → { conexao: { provedor, final, atualizado_em } | null }
 *   POST { barbearia, verificar: true }    → idem, com `estado`: 'ok' ou o código da recusa, testando a chave salva com a
 *                                            mesma chamada e o mesmo modelo da Lara (F07: o card mostra o estado real)
 *   POST { barbearia, provedor, chave }    → confere a chave no provedor (mesmo teste), cifra, grava → { conexao }
 *   POST { barbearia, remover: true }      → apaga → { conexao: null }
 * A chave nunca volta ao navegador nem vai para o log: fica cifrada em ai_credentials (migration 0024, sem acesso do navegador).
 * Assinatura do ChatGPT (Sign in with ChatGPT) não entra: a OpenAI só libera para apps aprovados (OPERACAO.md).
 */
import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders, handleCors } from '../_shared/cors.ts';
import { AuthError, requireBarbershopManagement } from '../_shared/auth.ts';
import { UUID_RE } from '../_shared/image.ts';
import { decryptSecret, encryptSecret } from '../_shared/secret.ts';
import { probeKey } from '../_shared/assistant.ts';

type Provider = 'openai' | 'anthropic';
const PROVIDERS: readonly string[] = ['openai', 'anthropic'];
const KEY_RE = /^[\x21-\x7e]{20,300}$/; // caracteres visíveis, sem espaço: nada além da chave chega ao cabeçalho do provedor

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

serve(async (req) => {
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  try {
    const body = (await req.json().catch(() => null)) as { barbearia?: unknown; provedor?: unknown; chave?: unknown; remover?: unknown; verificar?: unknown } | null;
    const shopId = String(body?.barbearia ?? '');
    if (!UUID_RE.test(shopId)) return json({ error: 'invalid_request' }, 400);
    const { supabase } = await requireBarbershopManagement(req, shopId);

    if (body?.remover === true) {
      const { error } = await supabase.from('ai_credentials').delete().eq('barbershop_id', shopId);
      if (error) throw error;
      return json({ conexao: null });
    }

    if (body?.chave !== undefined) {
      const provider = String(body.provedor ?? '');
      const key = String(body.chave).trim();
      if (!PROVIDERS.includes(provider) || !KEY_RE.test(key)) return json({ error: 'invalid_key' }, 400);
      const master = Deno.env.get('AI_CREDENTIALS_KEY');
      if (!master) return json({ error: 'not_configured' }, 503);
      let recusa: string | null;
      try {
        recusa = await probeKey(provider as Provider, key); // antes: só listava modelos, e a chave sem acesso ao modelo passava
      } catch {
        return json({ error: 'provider_unavailable' }, 502); // sem detalhe: a resposta do provedor não interessa à tela
      }
      if (recusa) return json({ error: recusa }, 400);
      const conexao = { provedor: provider, final: key.slice(-4), atualizado_em: new Date().toISOString() };
      const { error } = await supabase.from('ai_credentials').upsert({ barbershop_id: shopId, ...conexao, chave_cifrada: await encryptSecret(key, shopId, master) });
      if (error) throw error;
      return json({ conexao: { ...conexao, estado: 'ok' } }); // acabou de passar no mesmo teste da Lara
    }

    const { data, error } = await supabase.from('ai_credentials').select('provedor, final, atualizado_em, chave_cifrada').eq('barbershop_id', shopId).maybeSingle();
    if (error) throw error;
    if (!data) return json({ conexao: null });
    const { chave_cifrada, ...conexao } = data;
    if (body?.verificar !== true) return json({ conexao });
    let estado: string;
    try {
      estado = (await probeKey(conexao.provedor as Provider, await decryptSecret(chave_cifrada, shopId, Deno.env.get('AI_CREDENTIALS_KEY')))) ?? 'ok';
    } catch {
      estado = 'provider_unavailable'; // provedor fora do ar agora: não afirma que a chave funciona nem que foi recusada
    }
    return json({ conexao: { ...conexao, estado } });
  } catch (err) {
    if (err instanceof AuthError) return json({ error: 'forbidden' }, err.status);
    console.error('[ai-credentials]', err instanceof Error ? err.message : 'erro');
    return json({ error: 'ai_credentials_failed' }, 500);
  }
});
