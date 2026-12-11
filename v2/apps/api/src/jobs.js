import crypto from 'node:crypto';

import express from 'express';
import { z } from 'zod';

import { decidePlan } from '@merfee/job-state';
import { ApiError, signSession } from './http.js';
import { withTransaction } from './db.js';
import { asyncHandler, canonicalJson, sha256Hex } from './util.js';

const Consent = z.object({ version: z.string().min(1), accepted: z.literal(true) });

const Garment = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('catalog'),
    external_id: z.string().min(1),
    size: z.string().min(1).optional()
  }),
  z.object({
    source: z.literal('upload'),
    key: z.string().min(1),
    category: z.string().min(1)
  })
]);

export const TryonRequest = z.object({
  body_key: z.string().min(1),
  face_key: z.string().min(1).nullish(),
  garments: z.array(Garment).min(1).max(4),
  reference_key: z.string().min(1).nullish(),
  // Temporary until the preprocessing stage analyses the reference image:
  // the client states which categories the reference shows.
  reference_categories: z.array(z.string().min(1)).max(6).optional(),
  mode: z.enum(['image', 'image+video']).default('image'),
  consent: Consent
});

const SessionRequest = z.object({
  external_customer: z.string().min(1).optional(),
  email: z.string().email().optional()
});

const VideoRequest = z.object({ preset: z.enum(['neutral', 'turn', 'step']).default('neutral') });

export const ResultRequest = z.object({
  stage: z.enum(['image', 'video']),
  ok: z.boolean(),
  assets: z
    .object({
      image_key: z.string().optional(),
      video_key: z.string().optional()
    })
    .optional(),
  scores: z.record(z.number()).optional(),
  timings: z.record(z.number()).optional(),
  workflow_version: z.string().nullish(),
  reason: z.string().optional(),
  detail: z.record(z.any()).optional(),
  retryable: z.boolean().optional()
});

const RANK = Object.freeze({
  queued: 0,
  preprocessing: 1,
  generating: 2,
  qa: 3,
  image_ready: 4,
  video_queued: 5,
  video_generating: 6,
  video_qa: 7,
  video_ready: 8,
  failed: 9,
  video_failed: 9
});

// --------------------------------------------------------------------- SQL

async function upsertUser(client, { brandId, externalCustomer, email, consentVersion }) {
  const { rows } = await client.query(
    `INSERT INTO tryon_users (id, brand_id, external_customer, email, consent_version, consent_at)
     VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (brand_id, external_customer) WHERE external_customer IS NOT NULL
     DO UPDATE SET consent_version = EXCLUDED.consent_version, consent_at = now(),
                   email = COALESCE(EXCLUDED.email, tryon_users.email)
     RETURNING *`,
    [crypto.randomUUID(), brandId, externalCustomer, email ?? null, consentVersion]
  );
  return rows[0];
}

async function consumeQuota(client, brandId, kind) {
  const column = kind === 'image' ? 'images_used' : 'videos_used';
  const limit = kind === 'image' ? 'images_limit' : 'videos_limit';
  const { rows } = await client.query(
    `UPDATE quotas
     SET ${column} = CASE WHEN period_start < date_trunc('month', now()) THEN 1 ELSE ${column} + 1 END,
         ${kind === 'image' ? 'videos_used' : 'images_used'} =
           CASE WHEN period_start < date_trunc('month', now()) THEN 0
                ELSE ${kind === 'image' ? 'videos_used' : 'images_used'} END,
         period_start = date_trunc('month', now()),
         updated_at = now()
     WHERE brand_id = $1
       AND (CASE WHEN period_start < date_trunc('month', now()) THEN 0 ELSE ${column} END) < ${limit}
     RETURNING ${column} AS used, ${limit} AS limited, period_start`,
    [brandId]
  );
  return rows[0] ?? null;
}

async function quotaSnapshot(client, brandId) {
  const { rows } = await client.query(
    `SELECT images_limit, images_used, videos_limit, videos_used, period_start,
            date_trunc('month', now()) + interval '1 month' AS reset_at
     FROM quotas WHERE brand_id = $1`,
    [brandId]
  );
  return rows[0] ?? null;
}

async function refundQuota(client, job, kind) {
  const { rows: existing } = await client.query(
    `SELECT 1 FROM job_events
     WHERE job_id = $1 AND reason = 'quota_refund' AND detail->>'kind' = $2`,
    [job.id, kind]
  );
  if (existing.length > 0) return false;
  const column = kind === 'image' ? 'images_used' : 'videos_used';
  await client.query(
    `UPDATE quotas SET ${column} = GREATEST(${column} - 1, 0), updated_at = now() WHERE brand_id = $1`,
    [job.brand_id]
  );
  await client.query(
    `INSERT INTO job_events (job_id, brand_id, stage, reason, detail)
     VALUES ($1, $2, $3, 'quota_refund', $4)`,
    [job.id, job.brand_id, kind, JSON.stringify({ kind })]
  );
  return true;
}

async function activePipelineConfig(client) {
  const { rows } = await client.query('SELECT * FROM pipeline_config WHERE active LIMIT 1');
  if (!rows[0]) throw new ApiError(500, 'pipeline_not_configured');
  return rows[0];
}

async function insertQueue(client, jobId, kind) {
  const { rows } = await client.query(
    'INSERT INTO dispatch_queue (job_id, kind) VALUES ($1, $2) RETURNING *',
    [jobId, kind]
  );
  return rows[0];
}

async function insertEvent(client, { jobId, brandId, stage, from = null, to = null, reason = null, detail = null }) {
  await client.query(
    `INSERT INTO job_events (job_id, brand_id, stage, from_state, to_state, reason, detail)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [jobId, brandId, stage, from, to, reason, detail ? JSON.stringify(detail) : null]
  );
}

// -------------------------------------------------------------------- service

export function createJobsService({ pool, catalog, brandId }) {
  async function resolveGarments(garments) {
    const resolved = [];
    for (const item of garments) {
      if (item.source === 'upload') {
        resolved.push({
          externalId: null,
          name: item.category,
          category: item.category,
          productType: item.category.toLowerCase(),
          key: item.key,
          size: null
        });
        continue;
      }
      const product = await catalog.get(item.external_id);
      if (!product) throw new ApiError(422, 'input_rejected', { reason: 'unknown_product' });
      if (!product.images[0]) throw new ApiError(422, 'input_rejected', { reason: 'product_without_image' });
      resolved.push({ ...product, key: product.images[0], size: item.size ?? null });
    }
    return resolved;
  }

  async function createJob({ externalCustomer, input }) {
    const requestHash = sha256Hex(canonicalJson(input));
    const resolved = await resolveGarments(input.garments);
    const reference = input.reference_key
      ? { look: true, categories: input.reference_categories ?? [] }
      : null;
    const plan = decidePlan({ garments: resolved, reference, catalog });

    if (plan.kind === 'invalid') {
      throw new ApiError(422, 'input_rejected', { reason: plan.reason });
    }
    if (plan.kind === 'needs_companion') {
      throw new ApiError(409, 'needs_companion', {
        missing: plan.missing,
        suggestions: plan.suggestions.map((product) => ({
          external_id: product.externalId,
          name: product.name,
          category: product.category,
          image: product.images[0] ?? null
        }))
      });
    }

    try {
      return await withTransaction(pool, async (client) => {
        const user = await upsertUser(client, {
          brandId,
          externalCustomer,
          consentVersion: input.consent.version
        });
        const quota = await consumeQuota(client, brandId, 'image');
        if (!quota) {
          const snapshot = await quotaSnapshot(client, brandId);
          throw new ApiError(402, 'quota_exhausted', {
            limit: snapshot?.images_limit ?? 0,
            used: snapshot?.images_used ?? 0,
            reset_at: snapshot?.reset_at ?? null
          });
        }
        const pipeline = await activePipelineConfig(client);
        const jobId = crypto.randomUUID();
        const { rows } = await client.query(
          `INSERT INTO tryon_jobs
             (id, brand_id, user_id, external_customer, plan, mode, body_key, face_key,
              garment_keys, reference_key, workflow_version, graph_hash, image_digest,
              image_model, video_model, request_hash, idempotency_key)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
           RETURNING *`,
          [
            jobId,
            brandId,
            user.id,
            externalCustomer,
            JSON.stringify({ ...plan, garments: resolved }),
            input.mode,
            input.body_key,
            input.face_key ?? null,
            resolved.map((garment) => garment.key),
            input.reference_key ?? null,
            pipeline.version,
            pipeline.graph_hash ?? 'dev',
            pipeline.image_digest ?? 'dev',
            pipeline.image_model,
            pipeline.video_model,
            requestHash,
            input.idempotencyKey
          ]
        );
        const job = rows[0];
        await insertQueue(client, job.id, 'image');
        await insertEvent(client, {
          jobId: job.id,
          brandId,
          stage: 'ingest',
          to: 'queued',
          reason: 'created'
        });
        return { job, quota };
      });
    } catch (error) {
      if (error.code === '23505' && String(error.constraint).includes('idem')) {
        const { rows } = await pool.query(
          'SELECT * FROM tryon_jobs WHERE brand_id = $1 AND idempotency_key = $2',
          [brandId, input.idempotencyKey]
        );
        const existing = rows[0];
        if (existing && existing.request_hash === requestHash) {
          return { job: existing, quota: null, duplicate: true };
        }
        throw new ApiError(409, 'duplicate_job', { job_id: existing?.id ?? null });
      }
      throw error;
    }
  }

  async function getJob({ externalCustomer, jobId }) {
    const { rows } = await pool.query(
      `SELECT j.* FROM tryon_jobs j
       JOIN tryon_users u ON u.id = j.user_id
       WHERE j.id = $1 AND j.brand_id = $2 AND u.external_customer = $3`,
      [jobId, brandId, externalCustomer]
    );
    if (!rows[0]) throw new ApiError(404, 'not_found');
    return rows[0];
  }

  async function listHistory({ externalCustomer, limit = 20 }) {
    const { rows } = await pool.query(
      `SELECT j.* FROM tryon_jobs j
       JOIN tryon_users u ON u.id = j.user_id
       WHERE j.brand_id = $1 AND u.external_customer = $2
       ORDER BY j.created_at DESC LIMIT $3`,
      [brandId, externalCustomer, Math.min(limit, 100)]
    );
    return rows;
  }

  async function requestVideo({ externalCustomer, jobId, idempotencyKey, preset }) {
    return withTransaction(pool, async (client) => {
      const { rows } = await client.query(
        `SELECT j.* FROM tryon_jobs j
         JOIN tryon_users u ON u.id = j.user_id
         WHERE j.id = $1 AND j.brand_id = $2 AND u.external_customer = $3
         FOR UPDATE OF j`,
        [jobId, brandId, externalCustomer]
      );
      const job = rows[0];
      if (!job) throw new ApiError(404, 'not_found');
      if (job.video_idempotency_key && job.video_idempotency_key === idempotencyKey) {
        return { job, duplicate: true };
      }
      if (!['image_ready', 'video_failed'].includes(job.state)) {
        throw new ApiError(409, 'invalid_state', { state: job.state });
      }
      const quota = await consumeQuota(client, brandId, 'video');
      if (!quota) {
        const snapshot = await quotaSnapshot(client, brandId);
        throw new ApiError(402, 'quota_exhausted', {
          limit: snapshot?.videos_limit ?? 0,
          used: snapshot?.videos_used ?? 0,
          reset_at: snapshot?.reset_at ?? null
        });
      }
      const { rows: updated } = await client.query(
        `UPDATE tryon_jobs
         SET state = 'video_queued', video_idempotency_key = $2, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [job.id, idempotencyKey]
      );
      await insertQueue(client, job.id, 'video');
      await insertEvent(client, {
        jobId: job.id,
        brandId,
        stage: 'video',
        from: job.state,
        to: 'video_queued',
        reason: `requested:${preset}`
      });
      return { job: updated[0], duplicate: false };
    });
  }

  async function applyResult({ jobId, result }) {
    return withTransaction(pool, async (client) => {
      const { rows } = await client.query('SELECT * FROM tryon_jobs WHERE id = $1 FOR UPDATE', [jobId]);
      const job = rows[0];
      if (!job) throw new ApiError(404, 'not_found');

      const target = result.ok
        ? result.stage === 'image'
          ? 'image_ready'
          : 'video_ready'
        : result.stage === 'image'
          ? 'failed'
          : 'video_failed';

      if (RANK[job.state] >= RANK[target]) {
        await insertEvent(client, {
          jobId: job.id,
          brandId: job.brand_id,
          stage: result.stage,
          from: job.state,
          to: job.state,
          reason: 'duplicate_callback',
          detail: { target }
        });
        return { job, duplicate: true };
      }

      const { rows: updatedRows } = await client.query(
        `UPDATE tryon_jobs
         SET state = $2,
             image_key = COALESCE($4, image_key),
             video_key = COALESCE($5, video_key),
             scores = COALESCE($6, scores),
             failure_reason = $7,
             failure_detail = $8,
             updated_at = now(),
             finished_at = CASE WHEN $3 THEN now() ELSE finished_at END
         WHERE id = $1 RETURNING *`,
        [
          job.id,
          target,
          ['video_ready', 'failed', 'video_failed'].includes(target),
          result.assets?.image_key ?? null,
          result.assets?.video_key ?? null,
          result.scores ? JSON.stringify(result.scores) : null,
          result.ok ? null : result.reason ?? 'generation_failed',
          result.detail ? JSON.stringify(result.detail) : null
        ]
      );
      const updated = updatedRows[0];
      await insertEvent(client, {
        jobId: job.id,
        brandId: job.brand_id,
        stage: result.stage,
        from: job.state,
        to: target,
        reason: result.ok ? 'completed' : result.reason ?? 'generation_failed',
        detail: { scores: result.scores ?? null, timings: result.timings ?? null }
      });

      if (!result.ok) {
        await refundQuota(client, job, result.stage === 'image' ? 'image' : 'video');
        return { job: updated, duplicate: false };
      }

      if (result.stage === 'image' && job.mode === 'image+video') {
        const quota = await consumeQuota(client, job.brand_id, 'video');
        if (quota) {
          const { rows: videoRows } = await client.query(
            `UPDATE tryon_jobs SET state = 'video_queued', updated_at = now()
             WHERE id = $1 RETURNING *`,
            [job.id]
          );
          await insertQueue(client, job.id, 'video');
          await insertEvent(client, {
            jobId: job.id,
            brandId: job.brand_id,
            stage: 'video',
            from: 'image_ready',
            to: 'video_queued',
            reason: 'auto'
          });
          return { job: videoRows[0], duplicate: false };
        }
        await insertEvent(client, {
          jobId: job.id,
          brandId: job.brand_id,
          stage: 'video',
          from: 'image_ready',
          to: 'image_ready',
          reason: 'video_deferred_quota'
        });
      }
      return { job: updated, duplicate: false };
    });
  }

  async function failDispatch({ jobId, kind }) {
    return withTransaction(pool, async (client) => {
      const { rows } = await client.query(
        'SELECT * FROM tryon_jobs WHERE id = $1 FOR UPDATE',
        [jobId]
      );
      const job = rows[0];
      if (!job || RANK[job.state] >= RANK.failed) return { job: job ?? null, changed: false };
      await client.query(
        `UPDATE tryon_jobs
         SET state = 'failed', failure_reason = 'dispatch_failed',
             updated_at = now(), finished_at = now()
         WHERE id = $1`,
        [job.id]
      );
      await insertEvent(client, {
        jobId: job.id,
        brandId: job.brand_id,
        stage: kind,
        from: job.state,
        to: 'failed',
        reason: 'dispatch_failed'
      });
      await refundQuota(client, job, kind);
      return { job, changed: true };
    });
  }

  return { createJob, getJob, listHistory, requestVideo, applyResult, failDispatch };
}

// -------------------------------------------------------------------- routes

function jobResponse(job) {
  const garments = (job.plan?.garments ?? []).map((garment) => ({
    external_id: garment.externalId ?? null,
    name: garment.name ?? null,
    category: garment.category ?? null
  }));
  return {
    job_id: job.id,
    state: job.state,
    mode: job.mode,
    products: garments,
    image: job.image_key
      ? { key: job.image_key, url: null, expires_at: null }
      : null,
    video: job.video_key
      ? { key: job.video_key, url: null, expires_at: null }
      : job.state === 'video_failed'
        ? { state: 'video_failed', reason: job.failure_reason }
        : null,
    scores: job.scores ?? {},
    failure: job.failure_reason
      ? { reason: job.failure_reason, detail: job.failure_detail }
      : null,
    workflow_version: job.workflow_version,
    graph_hash: job.graph_hash,
    image_digest: job.image_digest,
    created_at: job.created_at,
    updated_at: job.updated_at
  };
}

export function createJobsRoutes({ service, config, sessionAuth }) {
  const router = express.Router();

  router.post(
    '/session',
    asyncHandler(async (req, res) => {
      const body = SessionRequest.parse(req.body ?? {});
      const externalCustomer = body.external_customer ?? `anon_${crypto.randomUUID()}`;
      const token = signSession(
        { userId: externalCustomer, brandId: config.BRAND_ID },
        config.SESSION_SECRET
      );
      res.status(200).json({ session_token: token, expires_in: 7200, external_customer: externalCustomer });
    })
  );

  router.post(
    '/tryon',
    sessionAuth,
    asyncHandler(async (req, res) => {
      const body = TryonRequest.parse(req.body ?? {});
      const idempotencyKey = req.get('idempotency-key');
      if (!idempotencyKey) throw new ApiError(400, 'idempotency_key_required');
      const { job, duplicate } = await service.createJob({
        externalCustomer: req.shopper.externalCustomer,
        input: { ...body, idempotencyKey }
      });
      res.status(duplicate ? 200 : 202).json({
        job_id: job.id,
        state: job.state,
        plan: { kind: job.plan.kind, garments: job.plan.garments?.map((g) => ({ category: g.category })) },
        poll_after_ms: 1500
      });
    })
  );

  router.get(
    '/jobs/:id',
    sessionAuth,
    asyncHandler(async (req, res) => {
      const job = await service.getJob({
        externalCustomer: req.shopper.externalCustomer,
        jobId: req.params.id
      });
      res.status(200).json(jobResponse(job));
    })
  );

  router.post(
    '/jobs/:id/video',
    sessionAuth,
    asyncHandler(async (req, res) => {
      const body = VideoRequest.parse(req.body ?? {});
      const idempotencyKey = req.get('idempotency-key');
      if (!idempotencyKey) throw new ApiError(400, 'idempotency_key_required');
      const { duplicate } = await service.requestVideo({
        externalCustomer: req.shopper.externalCustomer,
        jobId: req.params.id,
        idempotencyKey,
        preset: body.preset
      });
      res.status(duplicate ? 200 : 202).json({ state: 'video_queued', duplicate });
    })
  );

  router.get(
    '/history',
    sessionAuth,
    asyncHandler(async (req, res) => {
      const jobs = await service.listHistory({
        externalCustomer: req.shopper.externalCustomer
      });
      res.status(200).json({
        items: jobs.map((job) => ({
          job_id: job.id,
          state: job.state,
          image_key: job.image_key,
          created_at: job.created_at
        })),
        next_cursor: null
      });
    })
  );

  return router;
}
