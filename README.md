# PŘEHLED — Anti-Clickbait AI News Aggregator (Web + PWA)

Full-stack webová a PWA aplikace pro osobní i multi-user zpravodajský přehled bez clickbaitu a bulváru. Optimalizovaná na minimální spotřebu LLM tokenů pomocí dvoufázové filtrace, ořezání článků podle obrácené pyramidy a vektorového slučování témat přes `pgvector`.

---

## Klíčové vlastnosti

- **Úsporná 4-fázová AI pipeline (`/api/cron/fetch-news`):**
  1. **Krok A:** Stažení RSS/Atom feedů (`rss-parser`) i webových stránek (`cheerio`) dle `config/sources.json` + dávková deduplikace URL proti DB.
  2. **Krok B1 (rychlá triage):** Levný model (`gpt-5-nano` / `gemini-3.5-flash-lite`) rozhoduje jen z titulku a RSS popisku (~80–120 tokenů). Vyřazuje bulvár, PR a běžný sport do `HIDDEN_JUNK` bez stahování HTML. Obsahuje lokální výjimku pro **Prahu 6** (Dejvice, Bubeneč, Břevnov, Střešovice, Vokovice, Veleslavín, Liboc, Ruzyně, Sedlec) a důležité události v Praze.
  3. **Krok B2 (obrácená pyramida):** Podmíněné stažení HTML (`@mozilla/readability` + `jsdom`), ořez na první 3 odstavce (max. 2 000 znaků; při `clickbait_score >= 7` max. 4 000 znaků) bez ukládání plného textu. Extrakce faktů, skóre hustoty informací a sekundární kontrola clickbaitu.
  4. **Krok C (pgvector):** Embedding `text-embedding-3-small` (1536 dim.) + kosinová podobnost (`>= 0.84`) napříč celou historií databáze (HNSW index).
  5. **Krok D (přepis):** Anti-clickbaitový český nadpis + perex (2–4 věty, obrácená pyramida) přes `gpt-5-mini` / `gpt-6-luna` a výběr nejlepšího zdroje (`sourcePriority` + `informationDensityScore`).
- **Editorial Design System (Light & Dark mode):** Teplý papír / hluboký antracit, `Newsreader` + `Inter` + `JetBrains Mono`, bez `shadcn/ui`, bez stínů a gradientů.
- **Multi-user izolace & PWA:** Auth.js v5 (e-mail + heslo), vlastní seznamy, stav přečtení per uživatel, Skrytá složka s možností obnovení článku do feedu, vyhledávání přes klávesu `/`, instalovatelná PWA (`@ducanh2912/next-pwa`).

---

## Nasazení na vlastní VPS přes Docker (doporučeno)

### 1. Příprava konfigurace
```bash
cp .env.example .env
```

Vyplňte v `.env` alespoň tyto klíčové hodnoty:
- `POSTGRES_PASSWORD` – silné heslo do PostgreSQL
- `AUTH_SECRET` – vygenerujte příkazem `openssl rand -base64 32`
- `CRON_SECRET` – vygenerujte příkazem `openssl rand -hex 32`
- `SEED_ADMIN_EMAIL` a `SEED_ADMIN_PASSWORD` – váš první přihlašovací účet
- `OPENAI_API_KEY` (případně navíc `GEMINI_API_KEY`, pokud nastavíte `AI_TRIAGE_MODEL=gemini-3.5-flash-lite`)
- `NEXTAUTH_URL` – veřejná URL vaší instance (např. `https://zpravy.mojedomena.cz`)

### 2. Spuštění přes Docker Compose
```bash
docker compose up -d --build
```

Co se automaticky spustí:
- **`db` (`pgvector/pgvector:pg16`):** PostgreSQL 16 s povoleným rozšířením `pgvector` a persistentním volume `pgdata`.
- **`app`:** Při startu automaticky provede SQL migrace (`drizzle/`) a idempotentně vytvoří prvního uživatele ze `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`.
- **`cron`:** Běží **5× denně** v časech **`06:45, 11:30, 15:30, 19:30, 22:30` (`Europe/Prague`)** a volá `POST http://app:3000/api/cron/fetch-news` s hlavičkou `Authorization: Bearer $CRON_SECRET`.

### 3. Úprava zdrojů bez rebuildu
Soubor `config/sources.json` je do kontejneru připojen jako read-only volume. Stačí jej upravit na hostitelském VPS a při dalším běhu pipeline (nebo kliknutí na **Aktualizovat** v hlavičce) se nové zdroje ihned načtou.

### 4. Ruční spuštění cronu / externí volání
```bash
curl -X POST \
  -H "Authorization: Bearer VAS_CRON_SECRET" \
  http://localhost:3000/api/cron/fetch-news
```

*(Aplikace obsahuje i `vercel.json` pro volitelné nasazení na Vercel.)*

---

## Lokální vývoj

```bash
# 1. Spusťte jen PostgreSQL s pgvector
docker compose up -d db

# 2. Nastavte .env (DATABASE_URL s localhost:5432)
cp .env.example .env

# 3. Nainstalujte závislosti, aplikujte migrace a seed admin účtu
pnpm install
pnpm db:migrate
pnpm db:seed

# 4. Spusťte vývojový server
pnpm dev
```

## Užitečné příkazy
- `pnpm typecheck` – TypeScript kontrola
- `pnpm lint` – ESLint kontrola
- `pnpm test` – unit testy klíčové logiky pipeline
- `pnpm build` – produkční Next.js build + generování PWA Service Workeru

---

## Automatické nasazení přes GitHub Actions

Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) při každém `push` do větve `main` (nebo ručním spuštění přes **Actions → CI & Deploy → Run workflow**):
1. Spustí CI kontroly (`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`).
2. Synchronizuje zdrojové soubory přes `rsync` na VPS (soubor `.env` na serveru zůstává nedotčený).
3. Sestaví nový Docker image, restartuje změněné kontejnery (`docker compose up -d --remove-orphans`) a ověří interní i volitelný veřejný health check (`/api/health` → HTTP `200`).

### Povinné GitHub Secrets (`Settings → Secrets and variables → Actions → Secrets`)
- `VPS_HOST` – IP adresa nebo doména VPS
- `VPS_USER` – SSH uživatel (např. `opc`)
- `VPS_SSH_KEY` – privátní SSH klíč vyhrazený pro deploy (veřejnou část `.pub` přidejte do `~/.ssh/authorized_keys` na VPS)

### Volitelné Secrets / Variables
- `VPS_KNOWN_HOSTS` *(Secret)* – výstup `ssh-keyscan -H <VPS_HOST>` pro pevné ověření otisku serveru
- `VPS_PORT` *(Secret nebo Variable, výchozí `22`)* – SSH port
- `VPS_DEPLOY_PATH` *(Variable, výchozí `/opt/better-rss`)* – cílová složka na VPS
- `VPS_COMPOSE_FILES` *(Variable, výchozí `docker-compose.yml docker-compose.caddy.yml`)* – použité compose soubory
- `DEPLOY_PUBLIC_URL` *(Variable, např. `https://news.honzaa.cz`)* – veřejná URL pro dodatečný HTTPS health check a odkaz v GitHub Environment `production`

