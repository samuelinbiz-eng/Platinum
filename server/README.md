# Proxy Platinium (clé API côté serveur)

Le plan gratuit de Platinium fonctionne **sans que l'utilisateur fournisse de clé API** :
les appels IA passent par ce proxy, qui garde ta clé secrète et applique un **quota
quotidien par utilisateur** (40 générations/jour par défaut).

> ⚠️ Ne mets JAMAIS ta clé API dans `platinium.html` : un fichier côté client est
> lisible par tout le monde. La clé ne vit que dans les secrets du Worker.

## Méthode SANS terminal (tableau de bord Cloudflare, ~10 min)

Si tu préfères ne pas utiliser de ligne de commande, tout se fait sur
[dash.cloudflare.com](https://dash.cloudflare.com) (compte gratuit) :

1. **Créer le Worker** : menu **Workers & Pages → Create → Create Worker**,
   nomme-le `platinium-proxy`, clique **Deploy**, puis **Edit code**.
2. **Coller le code** : supprime tout le code d'exemple et colle le contenu
   **complet** de `server/worker.js`, puis **Deploy**.
3. **Créer le stockage des quotas** : menu **Storage & Databases → KV →
   Create namespace**, nomme-le `QUOTA`.
4. **Lier le KV au Worker** : page du Worker → **Settings → Bindings → Add →
   KV namespace** → nom de la variable : `QUOTA`, namespace : `QUOTA` → Deploy.
5. **Ajouter les variables** : **Settings → Variables and Secrets → Add** :

   | Type | Nom | Valeur |
   |---|---|---|
   | Secret | `API_KEY` | ta clé API (CoArena, Groq… — jamais dans le code) |
   | Text | `API_URL` | `https://coarena.ai/api/v1/chat/completions` |
   | Text | `MODEL` | identifiant du modèle gratuit (ex. `GPT-6-luna` — vérifie le catalogue CoArena) |
   | Text | `DAILY_LIMIT` | `40` |
   | Text | `MAX_TOKENS` | `16000` |
   | Text | `ALLOWED_ORIGIN` | `https://samuelinbiz-eng.github.io` |

6. **Récupérer l'URL** : affichée sur la page du Worker
   (`https://platinium-proxy.<ton-sous-domaine>.workers.dev`).
7. Dans Platinium : **Paramètres → « Relais CORS — URL du Worker »** → colle-la.

## Méthode avec terminal (wrangler, ~10 minutes)

1. Installe et connecte l'outil :
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. Crée l'espace de stockage des quotas :
   ```bash
   wrangler kv:namespace create QUOTA
   ```
3. À la racine du dépôt, crée un fichier `wrangler.toml` :
   ```toml
   name = "platinium-proxy"
   main = "server/worker.js"
   compatibility_date = "2024-01-01"

   [[kv_namespaces]]
   binding = "QUOTA"
   id = "<ID_RETOURNÉ_À_L'ÉTAPE_2>"

   [vars]
   API_URL = "https://api.groq.com/openai/v1/chat/completions"
   MODEL = "openai/gpt-oss-120b"
   DAILY_LIMIT = "40"
   MAX_TOKENS = "16000"
   ALLOWED_ORIGIN = "https://samuelinbiz-eng.github.io"
   ```
   - `MODEL` : le modèle offert au plan gratuit (choisis-en un rapide et pas cher).
   - `DAILY_LIMIT` : générations par utilisateur et par jour.
4. Enregistre ta clé en secret (jamais dans le code) :
   ```bash
   wrangler secret put API_KEY
   ```
5. Déploie :
   ```bash
   wrangler deploy
   ```
6. Copie l'URL affichée (ex. `https://platinium-proxy.<ton-sous-domaine>.workers.dev`)
   puis dans Platinium : **Paramètres → « Relais CORS — URL du Worker »** et colle-la
   (elle est sauvegardée sur l'appareil, comme la clé API — aucune édition de code).
   Alternativement, édite la constante dans `platinium.html` :
   ```js
   const PROXY={url:'https://platinium-proxy....workers.dev'};
   ```

## Fonctionnement

| Plan | Chemin des appels IA | Quota | Filigrane |
|---|---|---|---|
| Gratuit (sans clé) | Proxy Worker | DAILY_LIMIT / jour | Oui |
| Pro (clé perso) | Fournisseur direct (Groq, OpenRouter…) | Illimité | Non |

Le client envoie un identifiant stable (`X-Platinium-Client`, généré une seule fois)
qui sert de clé de quota. Le serveur impose son propre modèle et plafonne
`max_tokens` — l'utilisateur ne peut pas contourner les limites.

## Mode relais CORS (Mistral AI, Cloudflare Workers AI…)

Certaines API **refusent les appels directs depuis un navigateur** (pas de header
`Access-Control-Allow-Origin`) : c'est le cas de `api.mistral.ai`, et cela peut
arriver avec `api.cloudflare.com`. Dans Platinium, ces appels échouent avec
« Failed to fetch ».

Platinium gère ça **automatiquement** : si un appel direct échoue et que
`PROXY.url` est renseignée, il retente via le même Worker avec
`?relay=<url de l'API>`. Le relais rejoue la requête **avec la clé de
l'utilisateur** (header `Authorization` transmis tel quel) et **ne consomme pas
le quota** — il ne sert qu'à contourner le blocage du navigateur.

Domaines autorisés par le relais (liste dans `server/worker.js`) :
`api.mistral.ai`, `api.cloudflare.com`, `api.groq.com`, `openrouter.ai`, `coarena.ai`.

En résumé :
- Tu as déployé le Worker et collé son URL dans **Paramètres → « Relais CORS »** → **Mistral et Cloudflare fonctionnent** avec ta clé perso, sans autre réglage.
- Pas de Worker déployé → utilise Groq, OpenRouter ou CoArena (CORS ouverts).
