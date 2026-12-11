import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LocalCatalog } from '@merfee/catalog';

import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { createDispatcher, FixtureCompute } from './dispatch.js';
import { createJobsService } from './jobs.js';
import { log } from './log.js';
import { sleep } from './util.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');

const config = loadConfig();

if (config.GPU_MODE === 'modal') {
  throw new Error(
    'GPU_MODE=modal is not wired yet: R2 presigning is not implemented in this slice'
  );
}

const pool = createPool(config.DATABASE_URL);
const catalog = new LocalCatalog({
  directory: config.CATALOG_DIR ?? path.join(REPO_ROOT, 'collection_merfee'),
  brandId: config.BRAND_ID
});
const service = createJobsService({ pool, catalog, brandId: config.BRAND_ID });
const dispatcher = createDispatcher({ pool, compute: new FixtureCompute(), service });

let running = true;
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => {
    running = false;
  });
}

log.info({ brand: config.BRAND_ID }, 'worker started');
while (running) {
  const item = await dispatcher.dispatchOnce();
  if (!item) await sleep(500);
}
await pool.end();
log.info({}, 'worker stopped');
