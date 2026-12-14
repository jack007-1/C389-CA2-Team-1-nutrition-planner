# Meal & Spending Assistant — C389 CA2 (S1 Meal & Nutrition Logger)

Static web front end and exported n8n workflows for **C389 CA2 · Scenario S1 (Meal & Nutrition Logger)**.
No build step or framework required — ready to serve locally or host directly on GitHub Pages.

## Repository Contents
- `index.html`, `styles.css`, `app.js`, `config.js` — Static web app (pinned `@n8n/chat@1.41.4` + MapLibre GL JS `5.24.1` 3D map with OpenFreeMap tiles + OpenStreetMap data)
- `workflows/11_Profile_and_Goals.json` — Role 6: Profile & Goals CRUD + today's calorie progress (`POST /webhook/ca2-profile`)
- `workflows/12_Nearby_Healthier_Food.json` — Role 6: OpenStreetMap healthier eatery search & saved favourites (`POST /webhook/ca2-nearby`)

## Run Locally (Port 8080)

```bash
py -m http.server 8080
```

Open **`http://localhost:8080`** (never open via `file:///`).

## Hosting on GitHub Pages

1. In GitHub → **Settings → Pages**, set **Source** to **Deploy from a branch** → `main` / `/ (root)`.
2. Your live site URL will be `https://jack007-1.github.io/C389-CA2-Team-1-nutrition-planner/`.
3. Update `allowedOrigins` on the Hub Chat Trigger and every n8n webhook to:
   `https://jack007-1.github.io`
   *(Origin is scheme + host only — no repo path, no trailing slash, and never `*`.)*

## Wiring Teammate Workflows

Edit `config.js` (or click **Webhooks** in the app header) to add Production Webhook URLs for Roles 1, 2, and 4 as teammates merge their workflows. Never paste API keys, tokens, or credentials into any file in this repo.
