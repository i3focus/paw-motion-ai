-- Auditoria de performance (docs/avaliacao-performance-banco.md, P0.2/P0.4):
-- indices ausentes em caminhos quentes. Todos aditivos; CREATE INDEX simples porque
-- Flyway executa migrations em transacao (CONCURRENTLY nao e permitido em transacao)
-- e as tabelas estao pequenas/vazias nesta fase pre-lancamento.

-- Login/registro/reset usam findByEmailIgnoreCase -> lower(email); o unique plain nao atende.
CREATE UNIQUE INDEX uq_owners_email_lower ON owners (lower(email));

-- Badge stats (EngagementService): contagens por pet a cada atividade registrada.
CREATE INDEX idx_playdates_organizer_pet_status ON playdates (organizer_pet_id, status);
CREATE INDEX idx_playdate_invites_invitee_pet_status ON playdate_invites (invitee_pet_id, status);

-- Challenge evaluation: lookup por pet; a PK (challenge_id, pet_id) nao atende.
CREATE INDEX idx_challenge_participants_pet_open ON challenge_participants (pet_id, challenge_id) WHERE completed_at IS NULL;

-- Overlap na criacao de booking filtra por service_id; indices existentes lideram por partner/owner.
CREATE INDEX idx_bookings_service_start_status ON bookings (service_id, starts_at, status);

-- Metricas de campanha agregam bookings por campaign_id.
CREATE INDEX idx_bookings_campaign_created ON bookings (campaign_id, created_at DESC) WHERE campaign_id IS NOT NULL;

-- Conversa do assistant carrega todas as acoes por conversation_id (tabela append-only com JSONB).
CREATE INDEX idx_ai_actions_conversation ON ai_actions (conversation_id, created_at);

-- Fallback do webhook de pagamento faz lookup por (provider, provider_checkout_id).
CREATE INDEX idx_payment_transactions_provider_checkout ON payment_transactions (provider, provider_checkout_id) WHERE provider_checkout_id IS NOT NULL;

-- Discover de comunidades filtra por proximidade sem suporte geoespacial.
CREATE INDEX idx_communities_location ON communities USING GIST (location);
CREATE INDEX idx_community_events_location ON community_events USING GIST (location);

-- Feed estritamente cronologico: suporta pagina keyset por (published_at, id).
CREATE INDEX idx_feed_items_keyset ON feed_items (published_at DESC, id DESC) WHERE deleted_at IS NULL;
