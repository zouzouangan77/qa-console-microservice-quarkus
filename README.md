# QA Console Microservices

Mini interface React pour tester rapidement les endpoints du gateway (microservices-quakus).

## Fonctions incluses

- Login via `POST /gateway/auth/token`
- Inscription via `POST /gateway/auth/register`
- Gestion du token JWT (stockage `sessionStorage` + aperçu payload)
- Actions rapides prêtes à tirer
- Health dashboard (gateway/auth/products/users/orders)
- Bouton `Run all checks` pour exécuter une batterie smoke test HTTP
- Requête custom (méthode, route, body)
- Console de réponse avec status et latence

## Configuration

Créer un fichier `.env` à partir de `.env.example`.

Variable disponible:

- `VITE_GATEWAY_URL` (par défaut: `http://localhost:8080`)

## Lancer en local

```bash
npm install
npm run dev
```

Application accessible sur l'URL affichée par Vite (généralement `http://localhost:5173`).

## Build

```bash
npm run build
npm run preview
```
