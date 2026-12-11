/**
 * Job state machine. This is the only place a job state changes.
 *
 * Invariants (ARCHITECTURE.md §5):
 *  - forward only; a duplicate transition is a no-op that still records an event
 *  - an illegal transition is a programmer error, not a silent no-op
 *  - the GPU container never writes state; it reports a result and the control
 *    plane applies the transition
 */

export const STATES = Object.freeze([
  'queued',
  'preprocessing',
  'generating',
  'qa',
  'image_ready',
  'video_queued',
  'video_generating',
  'video_qa',
  'video_ready',
  'failed',
  'video_failed'
]);

const TRANSITIONS = Object.freeze({
  queued: ['preprocessing', 'failed'],
  preprocessing: ['generating', 'failed'],
  generating: ['qa', 'failed'],
  qa: ['image_ready', 'failed'],
  image_ready: ['video_queued', 'video_failed'],
  video_queued: ['video_generating', 'failed', 'video_failed'],
  video_generating: ['video_qa', 'failed', 'video_failed'],
  video_qa: ['video_ready', 'video_failed'],
  video_ready: [],
  failed: [],
  // video_failed is terminal for the attempt. Re-opening is an explicit
  // shopper action (POST /v1/jobs/:id/video), never an automatic transition.
  video_failed: ['video_queued']
});

export const TERMINAL_STATES = Object.freeze(['video_ready', 'failed', 'video_failed']);

export class IllegalTransitionError extends Error {
  constructor(from, to) {
    super(`illegal job transition: ${from} -> ${to}`);
    this.name = 'IllegalTransitionError';
    this.from = from;
    this.to = to;
  }
}

export function canTransition(from, to) {
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function isTerminal(state) {
  return TERMINAL_STATES.includes(state);
}

/**
 * Apply a transition.
 *
 * @returns {{
 *   changed: boolean,
 *   duplicate: boolean,
 *   job: object,
 *   event: { jobId: string|undefined, fromState: string, toState: string,
 *            stage: string|undefined, reason: string|undefined,
 *            duplicate: boolean, at: string }
 * }}
 * @throws {IllegalTransitionError} when the move is not allowed
 */
export function applyTransition(job, to, meta = {}) {
  if (!job || !STATES.includes(job.state)) {
    throw new Error(`job has an unknown state: ${job?.state}`);
  }
  if (!STATES.includes(to)) {
    throw new Error(`unknown target state: ${to}`);
  }

  const at = meta.at ?? new Date().toISOString();
  const event = {
    jobId: job.id,
    fromState: job.state,
    toState: to,
    stage: meta.stage,
    reason: meta.reason,
    duplicate: job.state === to,
    at
  };

  if (job.state === to) {
    return { changed: false, duplicate: true, job, event };
  }
  if (!canTransition(job.state, to)) {
    throw new IllegalTransitionError(job.state, to);
  }

  return {
    changed: true,
    duplicate: false,
    job: { ...job, state: to, updatedAt: at },
    event
  };
}
