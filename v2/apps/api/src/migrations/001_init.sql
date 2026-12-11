-- Merfee VTON v2 control plane, first slice.
-- One database per brand. brand_id is kept anyway (DECISIONS.md D6).
-- Idempotent: safe to run on every boot and in tests.

DO $$ BEGIN
  CREATE TYPE job_state AS ENUM (
    'queued', 'preprocessing', 'generating', 'qa', 'image_ready',
    'video_queued', 'video_generating', 'video_qa', 'video_ready',
    'failed', 'video_failed'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS tryon_users (
  id                UUID PRIMARY KEY,
  brand_id          TEXT NOT NULL,
  external_customer TEXT,
  email             TEXT,
  consent_version   TEXT NOT NULL,
  consent_at        TIMESTAMPTZ NOT NULL,
  reuse_assets      BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_external
  ON tryon_users (brand_id, external_customer)
  WHERE external_customer IS NOT NULL;

CREATE TABLE IF NOT EXISTS quotas (
  brand_id      TEXT PRIMARY KEY,
  period_start  DATE NOT NULL DEFAULT date_trunc('month', now()),
  images_limit  INTEGER NOT NULL,
  videos_limit  INTEGER NOT NULL,
  images_used   INTEGER NOT NULL DEFAULT 0,
  videos_used   INTEGER NOT NULL DEFAULT 0,
  max_concurrent_images INTEGER NOT NULL DEFAULT 2,
  max_concurrent_videos INTEGER NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pipeline_config (
  version       TEXT PRIMARY KEY,
  image_model   TEXT NOT NULL,
  image_lora    TEXT,
  video_model   TEXT NOT NULL,
  steps         INTEGER NOT NULL,
  cfg           NUMERIC NOT NULL,
  thresholds    JSONB NOT NULL,
  stage_budgets JSONB NOT NULL
                DEFAULT '{"image":"12 minutes","video":"32 minutes"}',
  notes         TEXT,
  active        BOOLEAN NOT NULL DEFAULT false,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pipeline_active
  ON pipeline_config (active) WHERE active;

CREATE TABLE IF NOT EXISTS tryon_jobs (
  id                UUID PRIMARY KEY,
  brand_id          TEXT NOT NULL,
  user_id           UUID NOT NULL REFERENCES tryon_users(id),
  external_customer TEXT,

  state             job_state NOT NULL DEFAULT 'queued',
  plan              JSONB NOT NULL,
  mode              TEXT NOT NULL CHECK (mode IN ('image', 'image+video')),

  body_key          TEXT NOT NULL,
  face_key          TEXT,
  garment_keys      TEXT[] NOT NULL,
  reference_key     TEXT,
  garment_source    TEXT NOT NULL DEFAULT 'flat',

  image_key         TEXT,
  video_key         TEXT,
  scores            JSONB,
  failure_reason    TEXT,
  failure_detail    JSONB,
  attempts          SMALLINT NOT NULL DEFAULT 0,

  workflow_version  TEXT NOT NULL,
  graph_hash        TEXT NOT NULL DEFAULT 'dev',
  image_digest      TEXT NOT NULL DEFAULT 'dev',
  image_model       TEXT NOT NULL,
  video_model       TEXT,

  request_hash      TEXT,
  idempotency_key   TEXT,
  video_idempotency_key TEXT,

  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at        TIMESTAMPTZ,
  finished_at       TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_idem
  ON tryon_jobs (brand_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_jobs_video_idem
  ON tryon_jobs (brand_id, video_idempotency_key)
  WHERE video_idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_jobs_user_created ON tryon_jobs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_jobs_state_created ON tryon_jobs (state, created_at);

CREATE TABLE IF NOT EXISTS job_events (
  id          BIGSERIAL PRIMARY KEY,
  job_id      UUID NOT NULL REFERENCES tryon_jobs(id) ON DELETE CASCADE,
  brand_id    TEXT NOT NULL,
  stage       TEXT NOT NULL,
  from_state  job_state,
  to_state    job_state,
  reason      TEXT,
  detail      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_events_job ON job_events (job_id, created_at);

CREATE TABLE IF NOT EXISTS dispatch_queue (
  id          BIGSERIAL PRIMARY KEY,
  job_id      UUID NOT NULL REFERENCES tryon_jobs(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL CHECK (kind IN ('image', 'video')),
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'claimed', 'done', 'dead')),
  priority    SMALLINT NOT NULL DEFAULT 100,
  run_after   TIMESTAMPTZ NOT NULL DEFAULT now(),
  claimed_at  TIMESTAMPTZ,
  attempts    SMALLINT NOT NULL DEFAULT 0,
  last_error  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_queue_ready
  ON dispatch_queue (status, run_after, priority)
  WHERE status = 'pending';
