/**
 * Proxy Platinium — Cloudflare Worker
 * Garde la clé API secrète côté serveur et applique un quota quotidien par utilisateur.
 *
 * Déploiement (10 min) :
 *   1. npm install -g wrangler && wrangler login
 *   2. wrangler kv:namespace create QUOTA   (note l'id retourné)
 *   3. crée wrangler.toml :
 *        name = "platinium-proxy"
 *        main = "worker.js"
 *        compatibility_date = "2024-01-01"
 *        [[kv_namespaces]]
 *        binding = "QUOTA"
 *        id = "<ID_DU_NAMESPACE>"
 *        [vars]
 *        API_URL = "https://api.groq.com/openai/v1/chat/completions"
 *        MODEL = "openai/gpt-oss-120b"
 *        DAILY_LIMIT = "40"
 *        MAX_TOKENS = "16000"
 *        ALLOWED_ORIGIN = "https://samuelinbiz-eng.github.io"
 *   4. wrangler secret put API_KEY   (colle ta clé Groq/OpenRouter — jamais dans le code)
 *   5. wrangler deploy
 *   6. copie l'URL affichée dans PROXY.url (platinium.html)
 */

export default {
  async fetch(req, env) {
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN || '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Platinium-Client',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Max-Age': '86400'
    };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method !== 'POST') return json({ error: { message: 'Méthode non autorisée.' } }, 405, cors);

    const u = new URL(req.url);
    const relayTarget = u.searchParams.get('relay');
    if (relayTarget) {
      let host = '';
      try { host = new URL(relayTarget).hostname; } catch (_) {}
      const ALLOW = ['api.mistral.ai', 'api.cloudflare.com', 'api.groq.com', 'openrouter.ai', 'coarena.ai'];
      if (!ALLOW.includes(host)) return json({ error: { message: 'Domaine non autorisé pour le relais.' } }, 403, cors);
      const fwdHeaders = { 'Content-Type': 'application/json' };
      const auth = req.headers.get('Authorization');
      if (auth) fwdHeaders['Authorization'] = auth;
      const r = await fetch(relayTarget, { method: 'POST', headers: fwdHeaders, body: await req.text() });
      const out = new Response(r.body, r);
      Object.keys(cors).forEach(k => out.headers.set(k, cors[k]));
      return out;
    }

    const cid = req.headers.get('X-Platinium-Client') || '';
    if (!cid) return json({ error: { message: 'Identifiant client manquant.' } }, 400, cors);

    const day = new Date().toISOString().slice(0, 10);
    const qkey = 'quota:' + cid + ':' + day;
    const used = parseInt((await env.QUOTA.get(qkey)) || '0', 10);
    const limit = parseInt(env.DAILY_LIMIT || '40', 10);
    if (used >= limit) {
      return json({
        error: { message: 'Quota gratuit atteint pour aujourd\'hui (' + limit + ' générations). Ajoute ta clé API dans les paramètres pour continuer sans limite.' }
      }, 429, cors);
    }
    await env.QUOTA.put(qkey, String(used + 1), { expirationTtl: 90000 });

    let body;
    try { body = await req.json(); }
    catch (_) { return json({ error: { message: 'Requête invalide.' } }, 400, cors); }

    const payload = {
      model: env.MODEL || body.model,
      messages: Array.isArray(body.messages) ? body.messages : [],
      temperature: typeof body.temperature === 'number' ? body.temperature : 0.3,
      max_tokens: Math.min(parseInt(body.max_tokens || '2000', 10) || 2000, parseInt(env.MAX_TOKENS || '16000', 10)),
      stream: !!body.stream
    };
    if (env.REASONING_EFFORT) payload.reasoning_effort = env.REASONING_EFFORT;

    const r = await fetch(env.API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + env.API_KEY
      },
      body: JSON.stringify(payload)
    });

    const out = new Response(r.body, r);
    Object.keys(cors).forEach(k => out.headers.set(k, cors[k]));
    return out;
  }
};

function json(obj, status, cors) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json' }, cors)
  });
}
