import express from 'express';

import { createJobsRoutes, createJobsService, ResultRequest } from './jobs.js';
import { ApiError, errorHandler, requireSession } from './http.js';
import { verifyCallbackSignature } from './security.js';
import { asyncHandler } from './util.js';

export function createApp({ config, pool, catalog, compute }) {
  const service = createJobsService({ pool, catalog, brandId: config.BRAND_ID });
  const sessionAuth = requireSession({
    secret: config.SESSION_SECRET,
    brandId: config.BRAND_ID
  });

  const app = express();
  app.disable('x-powered-by');

  // Modal callback first: it needs the raw body, before the JSON parser.
  // HMAC is over timestamp + exact bytes.
  app.post(
    '/internal/jobs/:id/result',
    express.raw({ type: 'application/json', limit: '1mb' }),
    asyncHandler(async (req, res) => {
      const timestamp = req.get('x-merfee-timestamp');
      const signature = req.get('x-merfee-signature');
      const valid = verifyCallbackSignature({
        secret: config.COMPUTE_SECRET,
        timestamp,
        signature,
        body: req.body
      });
      if (!valid) throw new ApiError(401, 'unauthorized');

      const result = ResultRequest.parse(JSON.parse(req.body.toString('utf8')));
      const outcome = await service.applyResult({ jobId: req.params.id, result });
      res.status(200).json({
        ok: true,
        duplicate: outcome.duplicate,
        state: outcome.job.state
      });
    })
  );

  app.use(express.json({ limit: '1mb' }));

  app.use('/v1', createJobsRoutes({ service, config, sessionAuth }));

  app.get(
    '/healthz',
    asyncHandler(async (_req, res) => {
      await pool.query('SELECT 1');
      res.status(200).json({ ok: true });
    })
  );

  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));
  app.use(errorHandler);

  app.locals.service = service;
  app.locals.compute = compute;
  return app;
}
