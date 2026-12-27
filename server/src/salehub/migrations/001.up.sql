CREATE TABLE IF NOT EXISTS sh_signals (
  scope TEXT NOT NULL, event_id UUID NOT NULL, received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  consumed_at TIMESTAMPTZ, PRIMARY KEY (scope,event_id)
);
CREATE INDEX IF NOT EXISTS sh_signal_pending ON sh_signals(scope) WHERE consumed_at IS NULL;

CREATE TABLE IF NOT EXISTS sh_accounts (
  scope TEXT NOT NULL, subject_ref TEXT NOT NULL, consent_ref UUID NOT NULL,
  account_ref UUID NOT NULL, user_id INT REFERENCES users(id) ON DELETE SET NULL,
  state TEXT NOT NULL CHECK (state IN ('VERIFICATION_REQUIRED','CONNECTED','REJECTED','DISCONNECTED','EXPIRED')),
  operation TEXT NOT NULL, request_id UUID NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
  token_encrypted BYTEA, token_digest TEXT, PRIMARY KEY (scope,subject_ref), UNIQUE (scope,account_ref),
  UNIQUE (scope,token_digest)
);
CREATE UNIQUE INDEX IF NOT EXISTS sh_one_connected_user ON sh_accounts(scope,user_id)
  WHERE state='CONNECTED';
CREATE TABLE IF NOT EXISTS sh_link_tokens (
  scope TEXT NOT NULL, token_digest TEXT NOT NULL, expires_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (scope,token_digest)
);
CREATE INDEX IF NOT EXISTS sh_link_tokens_expiry ON sh_link_tokens(scope,expires_at);

CREATE TABLE IF NOT EXISTS sh_listings (
  scope TEXT NOT NULL, external_listing_id UUID NOT NULL, local_listing_id INT UNIQUE NOT NULL REFERENCES listings(id),
  account_ref UUID NOT NULL, request_id UUID NOT NULL, revision BIGINT NOT NULL,
  contact_phone TEXT, state TEXT NOT NULL, PRIMARY KEY (scope,external_listing_id),
  FOREIGN KEY (scope,account_ref) REFERENCES sh_accounts(scope,account_ref)
);
CREATE TABLE IF NOT EXISTS sh_media (
  id UUID PRIMARY KEY, listing_id INT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  mime TEXT NOT NULL, content BYTEA NOT NULL
);
CREATE INDEX IF NOT EXISTS sh_media_listing ON sh_media(listing_id);

CREATE TABLE IF NOT EXISTS sh_jobs (
  scope TEXT NOT NULL, idempotency_key UUID NOT NULL, request_id UUID NOT NULL, type TEXT NOT NULL, digest TEXT NOT NULL,
  outcome_event_id UUID, account_ref UUID, external_listing_id UUID, outcome TEXT,
  PRIMARY KEY (scope,idempotency_key), UNIQUE (scope,request_id)
);
CREATE TABLE IF NOT EXISTS sh_outbox (
  scope TEXT NOT NULL, event_id UUID NOT NULL, request_id UUID NOT NULL, sequence INT NOT NULL,
  channel TEXT NOT NULL, encrypted_body BYTEA, replaces_event_id UUID,
  attempts INT NOT NULL DEFAULT 0, next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), acked_at TIMESTAMPTZ, state TEXT NOT NULL DEFAULT 'pending',
  PRIMARY KEY (scope,event_id), UNIQUE (scope,replaces_event_id)
);
CREATE INDEX IF NOT EXISTS sh_outbox_pending ON sh_outbox(scope,request_id,sequence,next_attempt_at)
  WHERE state='pending';
CREATE TABLE IF NOT EXISTS sh_claims (
  scope TEXT PRIMARY KEY, claim_id UUID NOT NULL, body JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sh_conflicts (
  scope TEXT NOT NULL, request_id UUID NOT NULL, digest TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (scope,request_id,digest)
);
