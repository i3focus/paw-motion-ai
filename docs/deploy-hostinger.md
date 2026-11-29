# Deploying PawMotion AI on Hostinger

Step-by-step guide to deploy the full stack — Spring Boot 4 backend (Kotlin, JDK 21),
PostgreSQL 17 + PostGIS, React frontend and the nginx edge chain — to a single
**Hostinger VPS** with Docker Compose and HTTPS via Caddy.

The mobile app is not deployed to the VPS: it is built with Expo/EAS and pointed at
the public API URL (§10).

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
| Domain | One `A` record pointing at the VPS IPv4 (`AAAA` optional) |
| Accounts | AbacatePay (payments, §7), Resend + Expo/EAS (optional) |

One hostname serves everything: owner portal `/`, partner portal `/partner`,
admin review `/app/admin`, API `/api/*`.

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
CORS_ALLOWED_ORIGINS=https://app.example.com
APP_BASE_URL=https://app.example.com
PARTNER_PORTAL_BASE_URL=https://app.example.com/partner

# Comma-separated emails promoted to ADMIN at first login — operators only
ADMIN_EMAILS=you@example.com

# Proxy trust chain: fixed /32 IPs matching docker-compose.yml. Do not widen.
GATEWAY_TRUSTED_PROXY_CIDR=172.28.0.2/32
TRUSTED_PROXY_CIDRS=172.28.0.3/32
TRUSTED_PROXIES=172.28.0.11/32

# API docs OFF in production
API_DOCS_ENABLED=false

# Rate limits: ship in shadow (measures, doesn't block), promote to enforce post-launch (§11)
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

# Email (Resend) — MAIL_ENABLED=false logs instead of sending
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

## 5. The Caddyfile — the only file you create by hand (2 min)

The production override **`docker-compose.prod.yml` is versioned in the repo** —
the `git clone` in §3 already brought it. It adds restart policies, closes the
dev port publishes with `ports: !reset []` on postgres/backend/gateway (without
those lines the dev publishes survive the merge — compose merges lists instead
of replacing them), and adds the Caddy edge. You never edit it; verify the
merged result any time with
`docker compose -f docker-compose.yml -f docker-compose.prod.yml config | grep -A2 ports`.

The one file you must create at `/opt/pawmotion/Caddyfile`, with your domain:

```caddy
app.example.com {
    encode zstd gzip
    reverse_proxy gateway:80
    header {
        X-Content-Type-Options nosniff
        X-Frame-Options DENY
        Referrer-Policy strict-origin-when-cross-origin
        -Server
    }
}
```

Caddy issues and renews the Let's Encrypt certificate automatically once DNS
points at the VPS, and redirects HTTP→HTTPS. No certbot, no renewal cron.

---

## 6. Build, start, verify (first build ~10-20 min)

```bash
cd /opt/pawmotion
docker compose -f docker-compose.yml -f docker-compose.prod.yml build
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

`ps` must show **only `caddy` with published ports** (80/443). Then watch the
backend apply all Flyway migrations (V1–V30) once:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml logs backend | grep -i flyway | tail -5
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps backend   # expect (healthy)
```

Smoke checks — run from your laptop, not the VPS:

```bash
# 1. SPA loads through Caddy + gateway + frontend nginx: expect 200
curl -fsSI https://app.example.com/ | head -1

# 2. SPA fallback for the partner portal: expect 200
curl -fsSI https://app.example.com/partner | head -1

# 3. Full chain reaches Spring Boot: POST login with an empty body returns
#    a 400 validation error as JSON (RFC 7807 problem+json) — anything JSON
#    proves the request crossed every proxy into the backend.
curl -s -X POST https://app.example.com/api/auth/login \
  -H 'content-type: application/json' -d '{}' | head -c 200; echo

# 4. Actuator is NOT public — correct and required. Because the SPA fallback
#    answers unknown paths, this returns the SPA HTML (200), and must NEVER
#    return the backend's {"status":"UP"} JSON. Do not add proxy rules for it.
curl -s https://app.example.com/actuator/health | head -c 80; echo   # expect <!doctype html> or <html>, never {"status"
```

Final end-to-end proof: register a real owner account in the web UI and log in.

---

## 7. AbacatePay webhook (required for payments)

1. Dashboard: register the webhook URL
   `https://app.example.com/api/webhooks/payments/abacatepay`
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

## 8. Backups — set up before real users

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

## 9. Updating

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

## 10. Mobile app (Expo) — build once, point at prod

The mobile app is a client; nothing runs on the VPS.

```bash
cd mobile
EXPO_PUBLIC_API_BASE_URL=https://app.example.com eas build --platform android --profile production
EXPO_PUBLIC_API_BASE_URL=https://app.example.com eas build --platform ios --profile production
```

`mobile/src/api/client.ts` reads `EXPO_PUBLIC_API_BASE_URL` at build time; without
it the app falls back to dev `10.0.2.2`/`localhost` URLs. Push notifications need
`extra.eas.projectId` in `app.json` plus `EXPO_PUSH_ENABLED=true` on the backend.

---

## 11. Post-launch: promote rate limits to enforce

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

## 12. Production security checklist (verify before launch)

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

## 13. Operating notes & limits of this layout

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
