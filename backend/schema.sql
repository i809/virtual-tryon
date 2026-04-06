-- Merfee Virtual Try-On PostgreSQL Schema
-- Run this on your NeonDB (or local PostgreSQL) instance

-- Users table: tracks try-on usage per customer
CREATE TABLE IF NOT EXISTS users (
  shopify_customer_id TEXT PRIMARY KEY,
  email TEXT,
  session_id TEXT,
  face_url TEXT,
  body_url TEXT,
  images_used INTEGER DEFAULT 0,
  videos_used INTEGER DEFAULT 0,
  period_start TIMESTAMP DEFAULT NOW(),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Image jobs: tracks each image generation request
CREATE TABLE IF NOT EXISTS image_jobs (
  job_id TEXT PRIMARY KEY,
  session_id TEXT,
  shopify_customer_id TEXT REFERENCES users(shopify_customer_id),
  product_id BIGINT,
  companion_id BIGINT,
  face_url TEXT,
  body_url TEXT,
  fit_result JSONB,
  status TEXT DEFAULT 'pending',
  image_url TEXT,
  styling_tip TEXT,
  prompt_used TEXT,
  generate_eligible BOOLEAN DEFAULT true,
  block_reason TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_image_jobs_status ON image_jobs(status);
CREATE INDEX IF NOT EXISTS idx_image_jobs_customer ON image_jobs(shopify_customer_id);
CREATE INDEX IF NOT EXISTS idx_image_jobs_created ON image_jobs(created_at DESC);

-- Video jobs: tracks each video generation request
CREATE TABLE IF NOT EXISTS video_jobs (
  job_id TEXT PRIMARY KEY,
  image_job_id TEXT REFERENCES image_jobs(job_id),
  shopify_customer_id TEXT REFERENCES users(shopify_customer_id),
  product_id BIGINT,
  status TEXT DEFAULT 'pending',
  video_url TEXT,
  prompt_used TEXT,
  created_at TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_video_jobs_status ON video_jobs(status);
CREATE INDEX IF NOT EXISTS idx_video_jobs_customer ON video_jobs(shopify_customer_id);
CREATE INDEX IF NOT EXISTS idx_video_jobs_image ON video_jobs(image_job_id);

-- Precomputed results (Optimisation D): cached outputs for demo
CREATE TABLE IF NOT EXISTS precomputed (
  id SERIAL PRIMARY KEY,
  shopify_id BIGINT NOT NULL,
  body_type TEXT NOT NULL,
  gender TEXT NOT NULL,
  height INTEGER NOT NULL,
  image_url TEXT NOT NULL,
  video_url TEXT,
  fit_result JSONB,
  product_name TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE(shopify_id, body_type, gender, height)
);
CREATE INDEX IF NOT EXISTS idx_precomputed_lookup ON precomputed(shopify_id, body_type, gender, height);

-- System config: rate limits and feature flags
CREATE TABLE IF NOT EXISTS system_config (
  key TEXT PRIMARY KEY,
  value TEXT
);

INSERT INTO system_config (key, value) VALUES
  ('image_limit', '6'),
  ('video_limit', '2'),
  ('period_days', '3'),
  ('unlimited_mode', 'false')
ON CONFLICT (key) DO NOTHING;

-- Demo user for Optimisation D
INSERT INTO users (shopify_customer_id, email, images_used, videos_used, period_start)
VALUES ('demo-merfee-001', 'demo@merfee.in', 0, 0, NOW())
ON CONFLICT (shopify_customer_id) DO NOTHING;
