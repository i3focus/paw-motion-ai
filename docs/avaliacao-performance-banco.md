# Avaliação de performance do banco de dados

Auditoria da camada de dados do PawMotion AI (PostgreSQL 17 + PostGIS, Spring Boot 4 / Kotlin)
com foco em produção: consultas, índices, paginação, pool de conexões, cache e fronteiras
transacionais. Cada achado cita o arquivo-fonte como evidência.

> **Status: P0 REMEDIADO** (migration V34 + refactors neste branch). O veredicto abaixo
> reflete o estado anterior à remediação, mantido como registro; cada seção P0 indica
> a correção aplicada.
>
> **Veredicto geral: a base é disciplinada, mas a camada ainda não está pronta para
> crescimento real em produção sem remediação.** Para um piloto pequeno funciona —
> e há decisões muito acima da média (JDBC explícito nos hot paths, zero `FetchType.EAGER`,
> 76 índices deliberados, cache Redis com evicção por mutação, paginação sem `COUNT(*)`).
> Mas existem **problemas concentrados e graves**: uma chamada externa de IA dentro de
> transação de banco capaz de esgotar o pool, índices ausentes em caminhos quentes
> (login, engagement, bookings, assistant), N+1s reais em endpoints de leitura e o feed
> revarrendo até 500 candidatos por requisição. **A boa notícia: não exige reescrita —
> um conjunto pequeno de índices, correções de fronteira transacional e paginação keyset
> resolve a maior parte.**

---

## P0 — corrigir antes de produção (ou logo após o primeiro tráfego)

### P0.1 — CRÍTICO: chamada ao provedor de IA dentro de transação de banco ✅ REMEDIADO

> **Correção aplicada**: `send()` reescrito em três fases — prepare (tx curta: validação,
> quota, mensagem do usuário, contexto) → `provider.reply` **fora de qualquer transação**
> via `TransactionTemplate` programático → persist (tx curta: reply, action, bump da conversa).

`assistant/AssistantService.kt` (~linha 87-99): `send()` é `@Transactional` e chama
`provider.reply(...)` — uma chamada HTTP ao OpenAI com timeout de **10 segundos**
(`OPENAI_TIMEOUT_MS:10000`) — enquanto segura uma conexão do pool e eventuais locks.

Impacto: 10 chamadas lentas simultâneas de IA ocupam **todo o pool** (default Hikari: 10)
por até 10s → todas as demais requisições bloqueiam → outage em cascata.

**Correção**: validar quota/ownership em transação curta; chamar o provedor **fora** de
qualquer transação; persistir mensagens em uma segunda transação curta (idempotente).
Este é o mesmo padrão já usado corretamente em push/email pós-commit (`Notifier.kt`).

### P0.2 — Índices ausentes em caminhos quentes ✅ REMEDIADO (V34)

> **Correção aplicada**: migration `V34__p0_performance_indexes.sql` cria todos os índices
> da tabela abaixo, mais GiST em communities/community_events e o índice keyset do feed.

| Consulta quente | Problema | Índice recomendado |
|---|---|---|
| Login/registro/reset: `findByEmailIgnoreCase` (`OwnerJpaRepository.kt`) usado em `AuthenticateOwnerService.kt:23` | `IgnoreCase` gera `lower(email)` — o índice único plain `uq_owners_email (email)` **não serve**; scan cresce com a tabela | `CREATE UNIQUE INDEX uq_owners_email_lower ON owners (lower(email))` |
| Badge stats a cada atividade (`EngagementService.kt:194-199`) | `playdates` não tem índice por `organizer_pet_id`; `playdate_invites` tem unique `(playdate_id, invitee_pet_id)` — leftmost não atende `invitee_pet_id = :pet` | `idx_playdates_organizer_pet_status (organizer_pet_id, status)`; `idx_playdate_invites_invitee_pet_status (invitee_pet_id, status)` |
| Challenge evaluation a cada atividade (`EngagementService.kt:302-309`) | PK de `challenge_participants` é `(challenge_id, pet_id)` — lookup por `pet_id` não é atendido | `idx_challenge_participants_pet (pet_id, challenge_id) WHERE completed_at IS NULL` |
| Overlap de booking na criação (`BookingService.kt:100-107`) | índices existentes lideram por partner/owner, não por `service_id` | `idx_bookings_service_start_status (service_id, starts_at, status)` |
| Abertura de conversa do assistant (`AssistantService.kt:67-76`) | `ai_actions` só tem índice por owner; consulta é por `conversation_id` em tabela append-only com JSONB | `idx_ai_actions_conversation (conversation_id, created_at)` |
| Webhook de pagamento fallback (`ProcessPaymentWebhookService.kt:120-122`) | lookup por `(provider, provider_checkout_id)` sem índice | `idx_payment_transactions_provider_checkout (provider, provider_checkout_id) WHERE provider_checkout_id IS NOT NULL` |
| Métricas de campanha (`AdsService.kt:284-287`) | `bookings.campaign_id` sem índice | `idx_bookings_campaign_created (campaign_id, created_at DESC) WHERE campaign_id IS NOT NULL` |

**Impacto combinado**: escrever uma simples atividade dispara XP + badges + challenges
com agregações síncronas sobre tabelas que só crescem — várias delas sem índice que
atenda o predicado. É o principal problema de escala de escrita do sistema.

> Nota Flyway: `CREATE INDEX CONCURRENTLY` não roda dentro de transação — como as
> migrations Flyway são transacionais, usar `CREATE INDEX` simples na migration
> (instantâneo em tabelas vazias/pequenas de um lançamento) e reservar `CONCURRENTLY`
> para operação manual quando as tabelas já forem grandes.

### P0.3 — N+1s reais em endpoints de leitura ✅ REMEDIADO

> **Correção aplicada**: os três endpoints agora usam hidratação em lote (padrão do feed):
> `PetProfileService.posts` (1 query base + 3 agrupadas em vez de ~52), `MapService.myPlaydates`
> (2 queries em vez de ~101), `Notifier.notifyNearby` (insert multi-row + 2 lookups agrupados
> + dispatch pós-commit único, em vez de ~600 operações).

| Endpoint | Padrão | Custo por requisição |
|---|---|---|
| Posts do perfil do pet (`PetProfileService.kt:53-65` + `:133-135`) | `postMedia()` executa query extra **por linha** dentro do row mapper; contagens de reactions/comments também são subselects escalares por linha | ~52 queries por página de 50 |
| Lista "meus playdates" (`MapService.kt:351-359` + `:416-432`) | query inicial retorna até 50 IDs e `.map { playdate(it) }` faz 2 queries por ID (invites + row) | ~101 queries |
| Fanout de alerta de pet perdido (`Notifier.kt:128-139`, `:91-123`) | por destinatário: insert + lookup de preferências + lookup de push tokens, até 200 recipients | ~600 operações de banco |

**Correção**: copiar o padrão que o próprio feed já usa corretamente — hidratação em
lote com `IN (:ids)` + agrupamento em memória (`JdbcFeedRepository.kt:132-170`). Para o
fanout: inserts multi-row/batch e push pós-commit.

### P0.4 — Feed: janela de 500 candidatos revarrida a cada requisição ✅ REMEDIADO

> **Correção aplicada**: paginação movida para o SQL (`ORDER BY published_at DESC, id DESC
> LIMIT/OFFSET` sobre `idx_feed_items_keyset`), eliminando o scan de 500 por requisição e o
> teto de navegação — sem mudança de contrato (page/size/hasNext preservados). Keyset por
> cursor permanece como evolução futura caso offsets profundos apareçam nas métricas.

`JdbcFeedRepository.kt:56-122` + `FeedService.kt:42-47`:

```
LIMIT 500 candidatos (14 dias) → ranking em memória → drop(offset).take(limit) em memória
```

- Toda página — da 1ª à última — paga o scan de até 500 linhas + subselects escalares
  de contagem por linha + predicado de visibilidade com cadeia de ORs.
- Nada além dos 500 candidatos é alcançável — paginação profunda retorna vazio.
- Como o feed agora é **estritamente cronológico** (`FeedRanking.kt:36-39`), a migração
  para keyset pagination é conceitualmente direta:

```sql
WHERE (published_at, id) < (:lastPublishedAt, :lastId)
ORDER BY published_at DESC, id DESC LIMIT :sizePlusOne
-- índice de suporte:
CREATE INDEX idx_feed_items_keyset ON feed_items (published_at DESC, id DESC) WHERE deleted_at IS NULL;
```

O predicado de visibilidade (OR entre próprio/seguidos/próximos/bairro/global) continua
sendo o custo dominante — em escala, o caminho é fanout materializado ou streams com
UNION em vez de um único OR. **Não antecipar a reescrita; mas os P0.2/P0.3 sim.**

---

## P1 — endurecimento de curto prazo

1. **Pool HikariCP**: já endereçado neste repo — o override de produção agora fixa
   pool de 20 (`SPRING_DATASOURCE_HIKARI_MAXIMUM_POOL_SIZE`) em vez do default implícito
   de 10, com headroom no `max_connections=100` do Postgres para backups e jobs.
   Complementar exportando métricas de conexões ativas/pendentes antes do lançamento.
2. **Lookup de segurança por requisição** (`ActiveAccountFilter.kt:19-42`): todo request
   autenticado faz um `findById` no owner (status/tokenVersion/role). É PK lookup —
   barato — mas multiplica round trips. Candidato a snapshot curto em Redis com evicção
   explícita em reset/role-change/disable; medir antes.
3. **Leaderboard semanal** (`EngagementService.kt:352-367`): agrega 7 dias de xp_events
   com GROUP BY por requisição. O índice covering de V29 ajuda, mas é o candidato
   natural a cache de 15-60s — tolera staleness.
4. **Comunidades/discover** (`CommunityService.kt:218-234`): `communities.location` e
   `community_events.location` **não têm índice GiST**; discover ordena por distância
   computada fazendo scan+sort global. Adicionar GiST + bounding com `ST_DWithin` antes
   do sort; considerar `member_count` desnormalizado.
5. **Busca com wildcard à esquerda** (`ILIKE '%q%'` em places e comunidades): sem índice
   possível em B-tree — se busca por substring é requisito, `pg_trgm` com GIN.
6. **Paginação de endpoints não paginados**: purchases do partner (`BillingController.kt:63`),
   mensagens/ações do assistant, health passport completo, campanhas — todos crescem sem
   bound. O padrão `PageResponse` +1 da casa evita `COUNT(*)` — manter.
7. **Writes de mídia dentro de transação** (`MediaService.kt:69-77`): I/O de disco
   segurando conexão e lock de quota. Considerar write-first + transação curta com
   compensação.
8. **Retenção**: `xp_events`, `campaign_events`, `notifications`, `ai_messages/ai_actions`,
   `payment_webhook_events` crescem para sempre; só insights tem TTL (desligado por
   default). Definir política antes do crescimento real.

## P2 — arquitetura de longo prazo

- Badges/challenges síncronos → contadores desnormalizados ou avaliação assíncrona via outbox.
- Feed → fanout materializado por viewer se a rede crescer.
- **FKs ausentes em tabelas antigas** (`pets.owner_id`, `activities.*`, `insights.*`,
  `partner_campaigns.partner_id`, ledger/billing): integridade hoje é só aplicacional.
  Adicionar constraints ou documentar a decisão.
- UUID v4 aleatório → v7 time-ordered nas tabelas append-only novas (insert locality;
  em Postgres é menos grave que em InnoDB/SQL Server, mas ainda melhora localidade).
- Extra SELECT antes de cada save nos persistence adapters (`OwnerPersistenceAdapter.kt:14-27`
  etc.) — distinguir create de update.
- `hibernate.jdbc.batch_size` não configurado — irrelevante hoje (JPA quase não escreve
  em lote), configurar se surgirem backfills/imports.

---

## O que já está correto — preservar

- **`ddl-auto: validate` + `open-in-view: false`** (`application.yml`) — as duas
  configurações mais importantes de Hibernate em produção.
- **Zero associações JPA** — sem `@ManyToOne`/`@OneToMany` no código inteiro: a classe
  inteira de problemas de lazy loading/N+1 de ORM não existe. Hot paths são `JdbcClient`
  com SQL explícito.
- **76 índices deliberados**: compostos casando ordenação das queries
  (`idx_activities_owner_started_at`), parciais (`idx_feed_items_published WHERE deleted_at
  IS NULL`), GiST geoespaciais (places, playdates, feed_items, lost_pet_alerts), covering
  com INCLUDE (`idx_xp_events_occurred_at` V29). V22-V30 mostram remediação de
  performance contínua e disciplinada.
- **Paginação +1 sem COUNT(*)** no padrão `PageResponse` (`shared/Page.kt`) — correto.
- **Hidratação em lote no feed** — o padrão certo, que precisa ser copiado para os
  endpoints do P0.3.
- **Push/email pós-commit** (`Notifier.kt`, `CreditPurchaseEmail.kt`) — o padrão certo
  que o assistant viola (P0.1).
- **Locks pessimistas com timeout de 2s no ledger** (`LedgerPersistence.kt:134-147`).
- **Cache Redis**: evicção por mutação, TTL como bound de staleness, degradação para o
  banco quando Redis falha, `allkeys-lru` 128MB sem persistência — correto para cache.
- **`jit=off` no Postgres** — decisão informada para queries geoespaciais curtas.
- Outbox de deleção de mídia com processamento estilo `SKIP LOCKED`; dedup de eventos
  de campanha com advisory lock + índice composto (V28).

## Higiene operacional pós-lançamento (mensal, 10 min)

```bash
# tabelas com seq scan dominante (candidatas a índice)
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  psql -U pawmotion -d pawmotion -c \
  "SELECT relname, seq_scan, idx_scan, n_live_tup FROM pg_stat_user_tables
   WHERE seq_scan > idx_scan AND n_live_tup > 1000 ORDER BY seq_scan DESC LIMIT 10;"

# índices nunca usados (candidatos a remoção — cuidado com réplicas/constraints)
docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T postgres \
  psql -U pawmotion -d pawmotion -c \
  "SELECT indexrelname, idx_scan FROM pg_stat_user_indexes
   WHERE idx_scan = 0 AND schemaname='public' ORDER BY indexrelname;"
```

## Plano de remediação priorizado — resumo

| # | Ação | Esforço | Risco |
|---|---|---|---|
| 1 | Mover chamada de IA para fora da transação (P0.1) | ½–1 d | baixo — mesmo padrão já usado em push/email |
| 2 | Migration V34 com os índices do P0.2 | ½ d | muito baixo — aditivo |
| 3 | Hidratação em lote nos 3 endpoints do P0.3 | 1–2 d | baixo — copiar padrão do feed |
| 4 | Keyset pagination no feed (P0.4) | 1–2 d | médio — mudança de contrato de API (cursor) |
| 5 | Cache do security snapshot + leaderboard (P1.1/1.3) | 1 d | médio — invalidação de segurança exige cuidado |
| 6 | GiST em communities + redesign do discover (P1.4) | 1 d | baixo/médio |
| 7 | Paginação dos endpoints restantes (P1.6) | 1–2 d | baixo |

**Recomendação de sequência**: itens 1–3 antes do lançamento (são localizados e de
risco baixo); 4–7 nas primeiras semanas, guiados por métricas reais de latência.
