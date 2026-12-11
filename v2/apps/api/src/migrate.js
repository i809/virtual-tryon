import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadConfig } from './config.js';
import { createPool } from './db.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION = path.join(HERE, 'migrations', '001_init.sql');

export async function runMigrations(pool) {
  await pool.query(fs.readFileSync(MIGRATION, 'utf8'));
}

/** Seed the rows a brand needs before its first job. Idempotent. */
export async function ensureBrand(pool, config) {
  await pool.query(
    `INSERT INTO quotas (brand_id, images_limit, videos_limit)
     VALUES ($1, $2, $3)
     ON CONFLICT (brand_id) DO NOTHING`,
    [config.BRAND_ID, config.QUOTA_IMAGES, config.QUOTA_VIDEOS]
  );
  await pool.query(
    `INSERT INTO pipeline_config
       (version, image_model, image_lora, video_model, steps, cfg, thresholds, active)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true)
     ON CONFLICT DO NOTHING`,
    [
      'img-2026-12-a',
      'qwen-image-edit-2511',
      'foxbaze-try-on-qwen-edit-lora-alpha',
      'wan2.2-ti2v-5b',
      40,
      4.0,
      JSON.stringify({
        garment_dino: 0.75,
        garment_clip: 0.85,
        silhouette_iou: 0.8,
        face_cos: 0.55,
        lpips: 0.25
      })
    ]
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const config = loadConfig();
  const pool = createPool(config.DATABASE_URL);
  await runMigrations(pool);
  await ensureBrand(pool, config);
  await pool.end();
  console.log('migrations applied');
}
