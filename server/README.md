# Proxy Platinium (clé API côté serveur)

Le plan gratuit de Platinium fonctionne **sans que l'utilisateur fournisse de clé API** :
les appels IA passent par ce proxy, qui garde ta clé secrète et applique un **quota
quotidien par utilisateur** (40 générations/jour par défaut).

> ⚠️ Ne mets JAMAIS ta clé API dans `platinium.html` : un fichier côté client est
> lisible par tout le monde. La clé ne vit que dans les secrets du Worker.

## Déploiement (Cloudflare Workers, ~10 minutes)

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
   et colle-la dans `platinium.html` :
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
