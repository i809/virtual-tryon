import test from 'node:test';
import assert from 'node:assert/strict';

import { signCallback } from '../src/security.js';
import { createHarness, createSession, get, jobBody, post } from '../test-support/helpers.js';

async function callback(harness, jobId, body, { secret, timestamp } = {}) {
  const raw = JSON.stringify(body);
  const timestampValue = timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature = signCallback(
    secret ?? harness.config.COMPUTE_SECRET,
    timestampValue,
    raw
  );
  const response = await fetch(harness.base + `/internal/jobs/${jobId}/result`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-merfee-timestamp': timestampValue,
      'x-merfee-signature': signature
    },
    body: raw
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

const imageResult = (overrides = {}) => ({
  stage: 'image',
  ok: true,
  assets: { image_key: 't/merfee/outputs/j/image.png' },
  scores: { garment_dino: 0.81, face_cos: 0.62 },
  timings: { total_ms: 1000 },
  ...overrides
});

test('control plane API', async (t) => {
  const harness = await createHarness();
  t.after(() => harness.close());

  await t.test('creates a job, consumes quota and enqueues dispatch', async () => {
    const token = await createSession(harness.base, 'shopper-a');
    const response = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-1'
    });
    assert.equal(response.status, 202);
    assert.equal(response.body.state, 'queued');

    const quota = await harness.pool.query('SELECT images_used FROM quotas WHERE brand_id = $1', ['merfee']);
    assert.equal(quota.rows[0].images_used, 1);
    const queue = await harness.pool.query('SELECT kind, status FROM dispatch_queue');
    assert.deepEqual(queue.rows.map((row) => row.kind), ['image']);
    assert.equal(queue.rows[0].status, 'pending');
  });

  await t.test('repeating the idempotency key returns the same job and consumes quota once', async () => {
    const token = await createSession(harness.base, 'shopper-a');
    const first = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-2'
    });
    const second = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-2'
    });
    assert.equal(first.status, 202);
    assert.equal(second.status, 200);
    assert.equal(second.body.job_id, first.body.job_id);
    const { rows } = await harness.pool.query(
      "SELECT count(*)::int AS n FROM tryon_jobs WHERE idempotency_key = 'key-2'"
    );
    assert.equal(rows[0].n, 1);
  });

  await t.test('the same key with a different body is a conflict', async () => {
    const token = await createSession(harness.base, 'shopper-a');
    await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-3'
    });
    const second = await post(
      harness.base,
      '/v1/tryon',
      jobBody({ mode: 'image+video' }),
      { authorization: `Bearer ${token}`, 'idempotency-key': 'key-3' }
    );
    assert.equal(second.status, 409);
    assert.equal(second.body.error, 'duplicate_job');
  });

  await t.test('a flat shirt alone asks for a companion', async () => {
    const token = await createSession(harness.base, 'shopper-b');
    const response = await post(
      harness.base,
      '/v1/tryon',
      jobBody({ garments: [{ source: 'catalog', external_id: '2' }] }),
      { authorization: `Bearer ${token}`, 'idempotency-key': 'key-4' }
    );
    assert.equal(response.status, 409);
    assert.equal(response.body.error, 'needs_companion');
    assert.equal(response.body.missing, 'bottom');
    assert.ok(response.body.suggestions.length > 0);
    assert.ok(response.body.suggestions.every((s) => s.category === 'Trousers'));
  });

  await t.test('quota exhaustion returns 402', async () => {
    await harness.pool.query(
      `UPDATE quotas SET images_limit = 2, images_used = 2 WHERE brand_id = 'merfee'`
    );
    const token = await createSession(harness.base, 'shopper-c');
    const response = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-5'
    });
    assert.equal(response.status, 402);
    assert.equal(response.body.error, 'quota_exhausted');
    await harness.pool.query(`UPDATE quotas SET images_limit = 1000 WHERE brand_id = 'merfee'`);
  });

  await t.test('another shopper cannot read the job', async () => {
    const owner = await createSession(harness.base, 'shopper-d');
    const created = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${owner}`,
      'idempotency-key': 'key-6'
    });
    const other = await createSession(harness.base, 'shopper-e');
    const response = await get(harness.base, `/v1/jobs/${created.body.job_id}`, {
      authorization: `Bearer ${other}`
    });
    assert.equal(response.status, 404);
  });

  await t.test('a callback with a bad signature is rejected', async () => {
    const token = await createSession(harness.base, 'shopper-f');
    const created = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-7'
    });
    const response = await callback(harness, created.body.job_id, imageResult(), {
      secret: 'wrong'.repeat(8)
    });
    assert.equal(response.status, 401);
    const { rows } = await harness.pool.query('SELECT state FROM tryon_jobs WHERE id = $1', [
      created.body.job_id
    ]);
    assert.equal(rows[0].state, 'queued');
  });

  await t.test('a valid callback marks the image ready and a duplicate changes nothing', async () => {
    const token = await createSession(harness.base, 'shopper-g');
    const created = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-8'
    });
    const first = await callback(harness, created.body.job_id, imageResult());
    assert.equal(first.status, 200);
    assert.equal(first.body.state, 'image_ready');

    const second = await callback(harness, created.body.job_id, imageResult());
    assert.equal(second.status, 200);
    assert.equal(second.body.duplicate, true);
    assert.equal(second.body.state, 'image_ready');

    const job = await harness.pool.query('SELECT image_key FROM tryon_jobs WHERE id = $1', [
      created.body.job_id
    ]);
    assert.equal(job.rows[0].image_key, 't/merfee/outputs/j/image.png');
  });

  await t.test('image+video auto-enqueues video and honours video idempotency', async () => {
    const token = await createSession(harness.base, 'shopper-h');
    const created = await post(harness.base, '/v1/tryon', jobBody({ mode: 'image+video' }), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-9'
    });
    await callback(harness, created.body.job_id, imageResult());
    const job = await harness.pool.query('SELECT state FROM tryon_jobs WHERE id = $1', [
      created.body.job_id
    ]);
    assert.equal(job.rows[0].state, 'video_queued');
    const queue = await harness.pool.query("SELECT kind FROM dispatch_queue WHERE job_id = $1", [
      created.body.job_id
    ]);
    assert.deepEqual(queue.rows.map((row) => row.kind), ['image', 'video']);
    const videos = await harness.pool.query('SELECT videos_used FROM quotas WHERE brand_id = $1', ['merfee']);
    assert.equal(videos.rows[0].videos_used, 1);
  });

  await t.test('the video endpoint is idempotent and rejects wrong states', async () => {
    const token = await createSession(harness.base, 'shopper-i');
    const created = await post(harness.base, '/v1/tryon', jobBody(), {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'key-10'
    });
    const early = await post(harness.base, `/v1/jobs/${created.body.job_id}/video`, {}, {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'vid-1'
    });
    assert.equal(early.status, 409);

    await callback(harness, created.body.job_id, imageResult({ assets: { image_key: 't/merfee/outputs/j2/image.png' } }));
    const first = await post(harness.base, `/v1/jobs/${created.body.job_id}/video`, {}, {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'vid-2'
    });
    const second = await post(harness.base, `/v1/jobs/${created.body.job_id}/video`, {}, {
      authorization: `Bearer ${token}`,
      'idempotency-key': 'vid-2'
    });
    assert.equal(first.status, 202);
    assert.equal(second.status, 200);
    assert.equal(second.body.duplicate, true);
  });
});
