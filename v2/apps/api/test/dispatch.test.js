import test from 'node:test';
import assert from 'node:assert/strict';

import { createDispatcher, FixtureCompute } from '../src/dispatch.js';
import { createHarness, createSession, jobBody, post } from '../test-support/helpers.js';

async function createJob(harness, key, overrides = {}) {
  const token = await createSession(harness.base, 'dispatch-shopper');
  const response = await post(harness.base, '/v1/tryon', jobBody(overrides), {
    authorization: `Bearer ${token}`,
    'idempotency-key': key
  });
  return response.body.job_id;
}

class FailingCompute {
  async submit() {
    throw new Error('gpu unavailable');
  }
}

test('dispatcher', async (t) => {
  const harness = await createHarness();
  t.after(() => harness.close());
  const service = harness.app.locals.service;

  await t.test('claims a job and completes the image', async () => {
    const jobId = await createJob(harness, 'd1');
    const dispatcher = createDispatcher({ pool: harness.pool, compute: new FixtureCompute(), service });
    const item = await dispatcher.dispatchOnce();
    assert.ok(item);
    const { rows } = await harness.pool.query(
      'SELECT state, image_key FROM tryon_jobs WHERE id = $1',
      [jobId]
    );
    assert.equal(rows[0].state, 'image_ready');
    assert.ok(rows[0].image_key);
    const queue = await harness.pool.query(
      'SELECT status FROM dispatch_queue WHERE job_id = $1',
      [jobId]
    );
    assert.equal(queue.rows[0].status, 'done');
  });

  await t.test('image+video needs two dispatches', async () => {
    const jobId = await createJob(harness, 'd2', { mode: 'image+video' });
    const dispatcher = createDispatcher({ pool: harness.pool, compute: new FixtureCompute(), service });
    await dispatcher.dispatchOnce();
    let { rows } = await harness.pool.query('SELECT state FROM tryon_jobs WHERE id = $1', [jobId]);
    assert.equal(rows[0].state, 'video_queued');
    await dispatcher.dispatchOnce();
    ({ rows } = await harness.pool.query(
      'SELECT state, video_key FROM tryon_jobs WHERE id = $1',
      [jobId]
    ));
    assert.equal(rows[0].state, 'video_ready');
    assert.ok(rows[0].video_key);
  });

  await t.test('two dispatchers never claim the same row', async () => {
    const first = await createJob(harness, 'd3');
    const second = await createJob(harness, 'd4');
    const d1 = createDispatcher({ pool: harness.pool, compute: new FixtureCompute(), service });
    const d2 = createDispatcher({ pool: harness.pool, compute: new FixtureCompute(), service });
    const [a, b] = await Promise.all([d1.dispatchOnce(), d2.dispatchOnce()]);
    assert.ok(a && b);
    assert.notEqual(a.id, b.id);
    const { rows } = await harness.pool.query(
      "SELECT id FROM tryon_jobs WHERE id = ANY($1) AND state = 'image_ready'",
      [[first, second]]
    );
    assert.equal(rows.length, 2);
  });

  await t.test('repeated compute failure dead-letters, fails the job and refunds', async () => {
    const jobId = await createJob(harness, 'd5');
    const before = await harness.pool.query('SELECT images_used FROM quotas');
    const dispatcher = createDispatcher({
      pool: harness.pool,
      compute: new FailingCompute(),
      service,
      retryDelaySeconds: 0
    });
    for (let attempt = 0; attempt < 3; attempt += 1) await dispatcher.dispatchOnce();

    const { rows } = await harness.pool.query(
      'SELECT state, failure_reason FROM tryon_jobs WHERE id = $1',
      [jobId]
    );
    assert.equal(rows[0].state, 'failed');
    assert.equal(rows[0].failure_reason, 'dispatch_failed');

    const queue = await harness.pool.query(
      'SELECT status, attempts FROM dispatch_queue WHERE job_id = $1',
      [jobId]
    );
    assert.equal(queue.rows[0].status, 'dead');
    assert.equal(queue.rows[0].attempts, 3);

    const after = await harness.pool.query('SELECT images_used FROM quotas');
    assert.equal(after.rows[0].images_used, before.rows[0].images_used - 1);

    const refund = await harness.pool.query(
      "SELECT count(*)::int AS n FROM job_events WHERE job_id = $1 AND reason = 'quota_refund'",
      [jobId]
    );
    assert.equal(refund.rows[0].n, 1);
  });
});
