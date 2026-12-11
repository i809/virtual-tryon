import { applyTransition } from '@merfee/job-state';

import { log } from './log.js';

const CLAIM = `WITH next AS (
  SELECT id FROM dispatch_queue
  WHERE status = 'pending' AND run_after <= now()
  ORDER BY priority, id
  FOR UPDATE SKIP LOCKED
  LIMIT 1
)
UPDATE dispatch_queue q
SET status = 'claimed', claimed_at = now(), attempts = attempts + 1
FROM next WHERE q.id = next.id
RETURNING q.*`;

/**
 * Compute interface:
 *   submit({ job, kind, onResult }) => Promise<void>
 *
 * FixtureCompute runs in-process and calls onResult, which is the same service
 * function the HTTP callback uses. A Modal-backed implementation would POST to
 * the GPU worker and return immediately; the callback arrives over HTTP.
 */
export class FixtureCompute {
  async submit({ job, kind, onResult }) {
    if (kind === 'image') {
      await onResult({
        jobId: job.id,
        result: {
          stage: 'image',
          ok: true,
          assets: { image_key: `t/${job.brand_id}/outputs/${job.id}/image.png` },
          scores: { garment_dino: 0.81, garment_clip: 0.88, silhouette_iou: 0.84, face_cos: 0.62, lpips: 0.18 },
          timings: { total_ms: 1000 }
        }
      });
    } else {
      await onResult({
        jobId: job.id,
        result: {
          stage: 'video',
          ok: true,
          assets: { video_key: `t/${job.brand_id}/outputs/${job.id}/video.mp4` },
          scores: { temporal_stability: 0.9 },
          timings: { total_ms: 2000 }
        }
      });
    }
  }
}

export function createDispatcher({ pool, compute, service, retryDelaySeconds = 30 }) {
  async function dispatchOnce() {
    const client = await pool.connect();
    let item;
    try {
      await client.query('BEGIN');
      item = (await client.query(CLAIM)).rows[0];
      if (!item) {
        await client.query('ROLLBACK');
        return null;
      }

      const { rows } = await client.query(
        'SELECT * FROM tryon_jobs WHERE id = $1 FOR UPDATE',
        [item.job_id]
      );
      const job = rows[0];
      const target = item.kind === 'image' ? 'preprocessing' : 'video_generating';

      if (!job) {
        await client.query(
          "UPDATE dispatch_queue SET status = 'dead', last_error = 'job_missing' WHERE id = $1",
          [item.id]
        );
        await client.query('COMMIT');
        return item;
      }

      let transition;
      try {
        transition = applyTransition({ id: job.id, state: job.state }, target, {
          stage: item.kind
        });
      } catch {
        await client.query(
          "UPDATE dispatch_queue SET status = 'dead', last_error = 'job_not_dispatchable' WHERE id = $1",
          [item.id]
        );
        await client.query('COMMIT');
        return item;
      }

      if (transition.changed) {
        await client.query(
          'UPDATE tryon_jobs SET state = $1, updated_at = now() WHERE id = $2',
          [target, job.id]
        );
        await client.query(
          `INSERT INTO job_events (job_id, brand_id, stage, from_state, to_state, reason)
           VALUES ($1, $2, $3, $4, $5, 'dispatched')`,
          [job.id, job.brand_id, item.kind, job.state, target]
        );
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    try {
      await compute.submit({
        job: { id: item.job_id, kind: item.kind, brand_id: item.brand_id },
        kind: item.kind,
        onResult: service.applyResult
      });
      await pool.query("UPDATE dispatch_queue SET status = 'done' WHERE id = $1", [item.id]);
    } catch (error) {
      log.error({ queue_id: item.id, error: error?.name ?? 'Error' }, 'dispatch failed');
      const dead = item.attempts >= 3;
      await pool.query(
        `UPDATE dispatch_queue
         SET status = $2, run_after = now() + ($4 * interval '1 second'), last_error = $3
         WHERE id = $1`,
        [item.id, dead ? 'dead' : 'pending', error?.name ?? 'Error', retryDelaySeconds]
      );
      if (dead) await service.failDispatch({ jobId: item.job_id, kind: item.kind });
    }
    return item;
  }

  return { dispatchOnce };
}
