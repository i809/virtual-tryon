import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyTransition,
  canTransition,
  isTerminal,
  IllegalTransitionError
} from '../src/state.js';

const job = (state = 'queued') => ({ id: 'j1', state });

test('walks the happy path forward', () => {
  const path = ['preprocessing', 'generating', 'qa', 'image_ready'];
  let current = job();
  for (const to of path) {
    const result = applyTransition(current, to, { stage: to, at: '2026-12-08T00:00:00Z' });
    assert.equal(result.changed, true);
    assert.equal(result.duplicate, false);
    assert.equal(result.job.state, to);
    assert.equal(result.event.fromState, current.state);
    assert.equal(result.event.toState, to);
    current = result.job;
  }
  assert.equal(current.state, 'image_ready');
});

test('a duplicate is a no-op that still records an event', () => {
  const current = job('qa');
  const result = applyTransition(current, 'qa');
  assert.equal(result.changed, false);
  assert.equal(result.duplicate, true);
  assert.equal(result.job, current);
  assert.equal(result.event.duplicate, true);
});

test('moving backwards throws', () => {
  assert.throws(() => applyTransition(job('qa'), 'generating'), IllegalTransitionError);
});

test('skipping a stage throws', () => {
  assert.throws(() => applyTransition(job('queued'), 'image_ready'), IllegalTransitionError);
});

test('video failure keeps the image artifact', () => {
  const result = applyTransition(job('image_ready'), 'video_failed', { reason: 'temporal_drift' });
  assert.equal(result.job.state, 'video_failed');
  assert.equal(result.event.reason, 'temporal_drift');
  assert.equal(isTerminal('video_failed'), true);
});

test('terminal states do not move', () => {
  for (const state of ['video_ready', 'failed', 'video_failed']) {
    assert.equal(isTerminal(state), true);
    assert.equal(canTransition(state, 'queued'), false);
  }
});

test('video failure can be re-opened only by an explicit retry', () => {
  assert.equal(canTransition('video_failed', 'video_queued'), true);
  assert.equal(canTransition('video_failed', 'video_ready'), false);
});

test('an unknown target state is rejected', () => {
  assert.throws(() => applyTransition(job(), 'almost_ready'), /unknown target state/);
});
