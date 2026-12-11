import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { LocalCatalog } from '@merfee/catalog';

import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { FixtureCompute } from './dispatch.js';
import { log } from './log.js';
import { ensureBrand, runMigrations } from './migrate.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');

const config = loadConfig();

if (config.GPU_MODE === 'modal') {
  throw new Error(
    'GPU_MODE=modal is not wired yet: R2 presigning is not implemented in this slice'
  );
}

const pool = createPool(config.DATABASE_URL);
await runMigrations(pool);
await ensureBrand(pool, config);

const catalog = new LocalCatalog({
  directory: config.CATALOG_DIR ?? path.join(REPO_ROOT, 'collection_merfee'),
  brandId: config.BRAND_ID
});

const app = createApp({ config, pool, catalog, compute: new FixtureCompute() });
const server = app.listen(config.PORT, () => {
  log.info({ port: config.PORT, brand: config.BRAND_ID }, 'api listening');
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, async () => {
    log.info({ signal }, 'shutting down');
    server.close();
    await pool.end();
    process.exit(0);
  });
}
