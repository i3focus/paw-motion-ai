# Deploying PawMotion AI on Hostinger

Step-by-step guide to deploy the full stack — Spring Boot 4 backend (Kotlin, JDK 21),
PostgreSQL 17 + PostGIS, React frontend and the nginx edge chain — to a single
**Hostinger VPS** with Docker Compose and HTTPS via Caddy.

The mobile app is not deployed to the VPS: it is built with Expo/EAS and pointed at
the public API URL (§12).

> Scope: only a **VPS** works — shared/"Premium" Hostinger web hosting cannot run
> Docker, Java or PostgreSQL.

**Prerequisite versions:** Docker Compose **v2.24+** (for the `!reset` YAML tag used
below). The `docker-compose-plugin` package installed in §2 is current and satisfies this.

---

## 1. What you need

| Item | Recommendation |
|---|---|
| Hostinger product | **VPS KVM 2** (2 vCPU / 8 GB RAM / 100 GB NVMe). KVM 1 (4 GB) works but is tight — Docker builds images locally; add swap (§2.4) or build in CI and pull. |
| OS image | Ubuntu 24.04 LTS |
| Domain | `A` records for `i3pet.com.br` and `partner.i3pet.com.br` pointing at the VPS IPv4 (`AAAA` optional; `www` optional) |
| Accounts | AbacatePay (payments, §7), Resend (email, §7a — optional but recommended), Expo/EAS (mobile push, optional) |

> **Payments: AbacatePay, not Stripe.** The billing integration in this repository
> is **[AbacatePay](https://abacatepay.com)** (PIX-first, Brazilian provider) behind
> the `PAYMENT_PROVIDER` abstraction (`app.billing.provider`). There is no Stripe
> code in the codebase. Outside the `local` profile the backend **refuses to boot**
> unless `PAYMENT_PROVIDER=abacatepay` with both its keys set
> (`StartupSecurityValidator`). If Stripe is ever required, it means writing a new
> adapter for the billing port — it is not a configuration switch.

The owner app answers at `https://i3pet.com.br`; the partner landing answers at
`https://partner.i3pet.com.br` (and `/partner` on either host). The protected partner portal
lives under `/partner/*`, admin review under `/app/admin`, and the API under `/api/*`.

---

## 2. One-time VPS setup (~10 min)

```bash
# 2.1 System + deploy user
sudo apt update && sudo apt -y upgrade
sudo adduser deploy && sudo usermod -aG sudo deploy

# 2.2 Docker Engine + Compose plugin
sudo apt -y install ca-certificates curl gnupg ufw
sudo install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] \
  https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list
sudo apt update && sudo apt -y install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin git
sudo usermod -aG docker deploy   # log out/in after this

# 2.3 Firewall — only SSH, HTTP, HTTPS. Everything else stays private.
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw --force enable

# 2.4 (KVM 1 only) 4 GB swap so local image builds don't OOM
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Verify as `deploy`: `docker run --rm hello-world` and `docker compose version` (≥ v2.24).

---

## 3. Get the code

```bash
sudo mkdir -p /opt/pawmotion && sudo chown deploy:deploy /opt/pawmotion
cd /opt/pawmotion
git clone https://github.com/i3focus/paw-motion-ai.git .
```

Private repo: use a GitHub **deploy key** (read-only) on the VPS.

---

## 4. The `.env` file (5 min)

Create `/opt/pawmotion/.env` with `chmod 600` (never commit it — already gitignored).
Required values first; optional integrations can be left for later.

```bash
# ============ REQUIRED — the stack does not boot without these ============
# Generate each secret with: openssl rand -base64 48
POSTGRES_PASSWORD=
POSTGRES_DB=pawmotion
POSTGRES_USER=pawmotion
JWT_SECRET=
PAYMENT_PROVIDER=abacatepay
ABACATEPAY_API_KEY=<live abc_... key>
ABACATEPAY_WEBHOOK_SECRET=<secret you will register in the AbacatePay dashboard, §7>

# Your real domain, https only — exact origin, no wildcard
CORS_ALLOWED_ORIGINS=https://i3pet.com.br,https://partner.i3pet.com.br
APP_BASE_URL=https://i3pet.com.br
PARTNER_PORTAL_BASE_URL=https://partner.i3pet.com.br/partner

# Comma-separated emails promoted to ADMIN at first login — operators only
ADMIN_EMAILS=you@example.com

# Proxy trust chain: fixed /32 IPs matching docker-compose.yml. Do not widen.
GATEWAY_TRUSTED_PROXY_CIDR=172.28.0.2/32
TRUSTED_PROXY_CIDRS=172.28.0.3/32
TRUSTED_PROXIES=172.28.0.11/32

# API docs OFF in production
API_DOCS_ENABLED=false

# Rate limits: ship in shadow (measures, doesn't block), promote to enforce post-launch (§13)
RATE_LIMIT_MODE=shadow

# Empty in production — never "local" (the local profile enables fake payments)
SPRING_PROFILES_ACTIVE=

# ============ OPTIONAL — safe defaults, fill when needed ============
JWT_ISSUER=https://api.pawmotion.ai
JWT_TTL_SECONDS=3600
FAKE_WEBHOOK_SECRET=<generate anyway: openssl rand -base64 32>
BILLING_CURRENCY=BRL
BILLING_CREDITS_PER_CURRENCY_UNIT=10
BILLING_MIN_PURCHASE_AMOUNT=10.00
BILLING_MAX_PURCHASE_AMOUNT=10000.00
BILLING_PENDING_TTL=24h
CAMPAIGN_PRICE_AMOUNT=50.00
CAMPAIGN_CREATION_COST_CREDITS=500
CAMPAIGN_DURATION_DAYS=30
ABACATEPAY_CREDIT_PRODUCT_EXTERNAL_ID=pawmotion-credits-brl

# AI assistant (OpenAI) — empty key keeps the deterministic local assistant only.
# With a key, OpenAI (model below) answers first and ANY failure — quota, network, parse —
# degrades automatically to the local assistant, so the feature never goes down.
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
OPENAI_BASE_URL=https://api.openai.com
OPENAI_TIMEOUT_MS=10000

# Email (Resend) — MAIL_ENABLED=false logs instead of sending; full setup in §8
MAIL_ENABLED=false
RESEND_API_KEY=
RESEND_FROM_EMAIL=Paw Motion AI <noreply@example.com>
SUPPORT_EMAIL=support@example.com

# Expo push notifications
EXPO_PUSH_ENABLED=false

# Read cache (Redis) — the redis service is part of the compose stack and never leaves the
# private subnet (prod override closes its port). Defaults are sane; tune only if needed.
# CACHE_TTL_SECONDS=900        # max staleness bound for owner-scoped resources
# CACHE_PROFILE_TTL_SECONDS=300 # social aggregate (pet profile) — fresher
# Flushing everything is always safe: docker compose exec redis redis-cli FLUSHALL

# Frontend build: empty = same-origin /api via the nginx chain (correct for this layout)
VITE_API_BASE_URL=
```

Notes:

- **Every variable above is actually passed to the backend container** by
  `docker-compose.yml` — if you add others (e.g. quota overrides like
  `LIMITS_MAX_PETS_PER_OWNER`), check `application.yml` and add a matching
  passthrough line to the compose file, or the variable is silently ignored.
- `PAYMENT_PROVIDER=fake` + the `fake-complete` endpoint let any partner mint
  unlimited credits. Production must use `abacatepay`.
- `JWT_AUDIENCE` / `JWT_LEGACY_COMPAT_UNTIL` only matter when migrating users
  with tokens issued by an older deployment — skip on a fresh install.

---

## 5. The Caddyfile — versioned owner/partner subdomains (2 min)

The production override **`docker-compose.prod.yml` and the edge `Caddyfile` are versioned in the repo** —
the `git clone` in §3 already brought both. The override adds restart policies, closes the
dev port publishes with `ports: !reset []` on postgres/backend/gateway (without
those lines the dev publishes survive the merge — compose merges lists instead
of replacing them), and adds the Caddy edge. Verify the merged result any time with
`docker compose -f docker-compose.yml -f docker-compose.prod.yml config | grep -A2 ports`.

The versioned `Caddyfile` terminates TLS for both public hostnames and proxies them to the
same internal gateway:

- `i3pet.com.br` — owner landing/app
- `partner.i3pet.com.br` — partner landing, with the authenticated portal under `/partner/*`
- `www.i3pet.com.br` — permanent redirect to the apex owner domain

Caddy issues and renews the Let's Encrypt certificates automatically once both DNS records
point at the VPS, and redirects HTTP→HTTPS. No certbot, no renewal cron. If you use a different
domain, edit only the hostnames at the top of `Caddyfile` and set matching `.env` values:

```bash
CORS_ALLOWED_ORIGINS=https://i3pet.com.br,https://partner.i3pet.com.br
APP_BASE_URL=https://i3pet.com.br
PARTNER_PORTAL_BASE_URL=https://partner.i3pet.com.br/partner
```

---

## 6. Build, start, verify (first build ~10-20 min)

```bash
cd /opt/pawmotion
docker compose -f docker-compose.yml -f docker-compose.prod.yml build
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

`ps` must show **only `caddy` with published ports** (80/443). Then watch the
backend apply all Flyway migrations (V1–V33 at the time of writing) once:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs backend | grep -i flyway | tail -5
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps backend   # expect (healthy)
```

Smoke checks — run from your laptop, not the VPS:

```bash
# 1. SPA loads through Caddy + gateway + frontend nginx: expect 200
curl -fsSI https://i3pet.com.br/ | head -1

# 2. SPA fallback for the partner portal: expect 200
curl -fsSI https://partner.i3pet.com.br/ | head -1

# 3. Full chain reaches Spring Boot: POST login with an empty body returns
#    a 400 validation error as JSON (RFC 7807 problem+json) — anything JSON
#    proves the request crossed every proxy into the backend.
curl -s -X POST https://i3pet.com.br/api/auth/login \
  -H 'content-type: application/json' -d '{}' | head -c 200; echo

# 4. Actuator is NOT public — correct and required. Because the SPA fallback
#    answers unknown paths, this returns the SPA HTML (200), and must NEVER
#    return the backend's {"status":"UP"} JSON. Do not add proxy rules for it.
curl -s https://i3pet.com.br/actuator/health | head -c 80; echo   # expect <!doctype html> or <html>, never {"status"
```

Final end-to-end proof: register a real owner account in the web UI and log in.

---

## 7. AbacatePay webhook (required for payments)

1. Dashboard: register the webhook URL
   `https://i3pet.com.br/api/webhooks/payments/abacatepay`
   with the same secret as `ABACATEPAY_WEBHOOK_SECRET` in `.env`.
2. The webhook traffic takes the shortcut `Caddy → gateway → backend nginx → backend`
   (POST-only route); everything else flows through the frontend nginx.
3. The backend verifies secret + HMAC signature, re-fetches the checkout
   server-side, and reconciles pending purchases every 5 min — a missed webhook
   self-heals via `ReconcilePendingPaymentsService`.
4. Test with a small real purchase:
   `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs backend | grep -i webhook`

Full details: `docs/abacatepay-setup.md`.

---

## 8. Resend — transactional email (recommended before real users)

Email covers welcome, password reset and credit-purchase confirmations. With
`MAIL_ENABLED=false` the backend only **logs** the messages — fine for the first
smoke tests, but real users need password-reset email, so configure this before launch.

**8.1 Resend dashboard (~10 min, mostly DNS waiting):**

1. Create the account at [resend.com](https://resend.com) and generate an API key
   (permission: *Sending access* is enough).
2. **Domains → Add domain**: use a subdomain of the same domain as the app, e.g.
   `mail.example.com` — sending from the bare apex domain of the app itself hurts
   deliverability and complicates the `A` record setup.
3. Resend shows the DNS records to create — typically one `TXT` for verification/SPF
   and three `CNAME`/`MX` records for DKIM/tracking. Create them where the domain's
   DNS is hosted (hPanel if Hostinger hosts the zone). Wait for the dashboard to show
   **Verified** (usually minutes, up to a few hours).
4. Optional but recommended: a `DMARC` TXT record on `_dmarc.example.com` with
   `v=DMARC1; p=none` to start (monitoring mode).

**8.2 Backend configuration:**

```bash
# .env
MAIL_ENABLED=true
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL=Paw Motion AI <noreply@mail.example.com>   # must match the verified domain
SUPPORT_EMAIL=support@example.com
```

Recreate the backend and verify in the logs that mail no longer says `disabled`:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d backend
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs backend | grep -i mail | tail -3
```

**8.3 End-to-end test:** trigger a password reset for your own account in the web UI
and confirm delivery (check spam the first time; the Resend dashboard's *Logs* tab
shows bounces/complaints per message).

Outbound traffic goes only to `api.resend.com` — no inbound webhook is needed, so
nothing changes in Caddy or the firewall.

---

## 9. Backups — set up before real users

`/opt/pawmotion/backup.sh` (chmod +x; crontab of `deploy`: `17 3 * * *`):

```bash
#!/usr/bin/env bash
set -euo pipefail
cd /opt/pawmotion
COMPOSE="docker compose -f docker-compose.yml -f docker-compose.prod.yml"
DEST=/opt/pawmotion/backups/$(date +%F_%H%M)
mkdir -p "$DEST"

# Database (adjust -U/-d if you customized POSTGRES_USER/POSTGRES_DB)
$COMPOSE exec -T postgres pg_dump -U pawmotion -Fc pawmotion > "$DEST/pawmotion.dump"

# Uploaded media — streamed out of the backend container, no volume names involved
$COMPOSE exec -T backend tar czf - -C /app/data/media . > "$DEST/media.tar.gz"

find /opt/pawmotion/backups -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
```

Both commands use `docker compose exec`, so they work regardless of the compose
project name. Also enable **VPS snapshots** in hPanel (weekly), copy `backups/`
off-box for real redundancy, and test one restore before launch:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  pg_restore -U pawmotion -d pawmotion --clean < pawmotion.dump
```

---

## 10. Updating

```bash
cd /opt/pawmotion
# 1. Pre-upgrade dump (DB rollback requires it — Flyway only moves forward)
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  pg_dump -U pawmotion -Fc pawmotion > /opt/pawmotion/backups/pre-upgrade-$(date +%F).dump
# 2. Pull + rebuild
git pull
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
# 3. Verify
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f --tail=100 backend
```

Flyway runs migrations automatically on boot (`ddl-auto: validate`).
Bad release: `git checkout <prev-tag> && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`.

---

## 11. Database performance

The production stack ships already tuned — no manual steps:

- **Postgres**: `docker-compose.prod.yml` overrides the server command with NVMe-aware
  planner settings (`random_page_cost=1.1`, `effective_io_concurrency=200`) and memory
  sizing safe for both KVM 1 and KVM 2 (`shared_buffers=768MB`). It also keeps the
  base image's `jit=off`, which avoids ~0.5 s JIT compilation spikes on geospatial queries.
- **HikariCP**: the backend pool is explicit at 20 connections (default was 10),
  leaving headroom in Postgres `max_connections=100` for backups and ops sessions.

A full audit of the data layer — queries, indexes, pagination strategies, UUID key
fragmentation, cache — lives in **`docs/avaliacao-performance-banco.md`**. Headline:
the schema carries 76 deliberate indexes (composite, partial, GIST, covering) and hot
paths are explicit JDBC (no JPA lazy-loading/N+1 class of bugs). It also documents
**concentrated pre-launch remediations** — an AI provider call inside a DB transaction,
missing hot-path indexes (login, engagement, bookings, assistant), three real N+1
endpoints, and the feed's bounded-candidate design with the keyset-pagination path.
Read the P0 section before exposing the stack to real growth.

Post-launch hygiene (monthly, 10 min) — spot slow queries and dead indexes:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  psql -U pawmotion -d pawmotion -c \
  "SELECT relname, seq_scan, idx_scan FROM pg_stat_user_tables \
   WHERE seq_scan > idx_scan AND n_live_tup > 1000 ORDER BY seq_scan DESC LIMIT 10;"
```

---

## 12. Mobile app (Expo) — build once, point at prod

The mobile app is a client; nothing runs on the VPS.

```bash
cd mobile
EXPO_PUBLIC_API_BASE_URL=https://i3pet.com.br eas build --platform android --profile production
EXPO_PUBLIC_API_BASE_URL=https://i3pet.com.br eas build --platform ios --profile production
```

`mobile/src/api/client.ts` reads `EXPO_PUBLIC_API_BASE_URL` at build time; without
it the app falls back to dev `10.0.2.2`/`localhost` URLs. Push notifications need
`extra.eas.projectId` in `app.json` plus `EXPO_PUSH_ENABLED=true` on the backend.

---

## 13. Post-launch: promote rate limits to enforce

The write/AI/webhook buckets ship in `shadow` (`RATE_LIMIT_MODE=shadow`): they
measure violations into the `ratelimit.shadow_violations` metric without blocking
anyone. Read quotas, XP/media/owner quotas already run in `enforce`.

After a few days of real traffic, verify the webhook bucket sees no legitimate
violations, then set `RATE_LIMIT_MODE=enforce` in `.env` and recreate the backend:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d backend
```

Reading the metric: actuator endpoints require an **ADMIN** JWT and are reachable
only inside the Docker network (they are not proxied — by design). Log in as an
`ADMIN_EMAILS` user in the web UI, copy the token, then:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T backend \
  curl -fsS -H "Authorization: Bearer <ADMIN_JWT>" \
  localhost:8080/actuator/metrics/ratelimit.shadow_violations
```

---

## 14. Production security checklist (verify before launch)

- [ ] `PAYMENT_PROVIDER=abacatepay` and `SPRING_PROFILES_ACTIVE` empty (never `fake`/`local` with real users).
- [ ] `API_DOCS_ENABLED=false`.
- [ ] `JWT_SECRET`, `POSTGRES_PASSWORD`, `FAKE_WEBHOOK_SECRET` ≥ 32 random bytes, unique per environment; `.env` is `chmod 600`.
- [ ] `ADMIN_EMAILS` contains only intended operator emails.
- [ ] `CORS_ALLOWED_ORIGINS` is exactly your `https://` origin — no wildcard, no http.
- [ ] Proxy trust vars are the fixed `/32` IPs from §4 (`172.28.0.2/32`, `172.28.0.3/32`, `172.28.0.11/32`) — never wide ranges like `172.16.0.0/12`: any container in a wide range could choose its own rate-limit key via `X-Forwarded-For`.
- [ ] `ufw status` shows only 22/80/443; `docker compose -f docker-compose.yml -f docker-compose.prod.yml ps` shows only `caddy` published.
- [ ] The three `ports: !reset []` lines are in `docker-compose.prod.yml` (§5) — confirm no `5432`/`8080`/`5173` in the `ps` output.
- [ ] `git check-ignore .env` prints `.env`.
- [ ] AbacatePay webhook secret matches the dashboard registration.
- [ ] Backups scheduled + one restore tested.
- [ ] Smoke checks §6 all pass, including the expected 404 on `/actuator/health`.
- [ ] XFF spoof test: 12 logins with a rotating `X-Forwarded-For` header end in 429 (Caddy overwrites the client header) — see `docs/security/hostinger-deploy-checklist.md` for the full validation battery.

---

## 15. Operating notes & limits of this layout

- **Single point of failure** — one VPS, no replicas. Fine for MVP; rate limiters
  are in-memory per instance, so horizontal backend replicas would need a shared
  limiter anyway.
- **Scheduled jobs** (payment reconciliation, campaign expiry, reminders) run in
  the single backend — do not scale replicas without leader election.
- **Logs**: `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f backend|caddy`.
- **If a CDN/proxy goes in front of Caddy** (e.g. Cloudflare), Caddy needs its own
  `trusted_proxies` directive — otherwise the client IP becomes the CDN's and all
  users share one rate-limit bucket.
- **Larger scale path**: managed Postgres (or a second VPS) + image registry pulls
  + a real APM; the compose layout already isolates the data tier.

---

## Appendix — architecture on the VPS

```
                 ┌──────────────────────── Hostinger KVM VPS ────────────────────────┐
Internet 80/443─▶│  ufw → caddy (TLS, auto-cert)                                      │
                 │        └─▶ gateway nginx :80 (main proxy)                          │
                 │              ├─▶ frontend nginx :80 (SPA + /api proxy)             │
                 │              │         └─▶ backend nginx :80 (/api only)           │
                 │              └─▶ (webhook only) backend nginx ─▶ Spring Boot :8080 ─▶ postgres:5432 │
                 │  volumes: postgres-data, media-data, caddy-data                    │
                 └────────────────────────────────────────────────────────────────────┘
Outbound only:  api.abacatepay.com · api.resend.com · exp.host (push) · registry/docker pulls
```
