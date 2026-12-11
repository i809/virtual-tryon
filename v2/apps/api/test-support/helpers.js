import crypto from 'node:crypto';
import { once } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { LocalCatalog } from '@merfee/catalog';
import pg from 'pg';

import { createApp } from '../src/app.js';
import { FixtureCompute } from '../src/dispatch.js';
import { ensureBrand, runMigrations } from '../src/migrate.js';

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

export function makeCatalogDir() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'merfee-catalog-'));
  const products = [
    { id: 1, name: 'BLACK RELAXED TROUSERS', product_type: 'trousers', front_image: 'https://cdn.example/trousers.webp' },
    { id: 2, name: 'WHITE COTTON SHIRT', product_type: 'shirt', front_image: 'https://cdn.example/shirt.webp' },
    { id: 3, name: 'NAVY WOOL TROUSERS', product_type: 'trousers', front_image: 'https://cdn.example/navy-trousers.webp' },
    { id: 4, name: 'BLACK TEXTURED OVERSHIRT', product_type: 'overshirt', front_image: 'https://cdn.example/overshirt.webp' },
    { id: 5, name: 'RED EVENING DRESS', product_type: 'dress', front_image: 'https://cdn.example/dress.webp' }
  ];
  for (const product of products) {
    fs.writeFileSync(path.join(directory, `${product.id}.json`), JSON.stringify(product));
  }
  return directory;
}

/**
 * One isolated Postgres schema per harness, so test files can run in parallel
 * against the same database. Requires TEST_DATABASE_URL.
 */
export async function createHarness() {
  if (!TEST_DATABASE_URL) throw new Error('TEST_DATABASE_URL is not set');
  const schema = `test_${process.pid}_${crypto.randomBytes(4).toString('hex')}`;

  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`CREATE SCHEMA "${schema}"`);
  await admin.end();

  const pool = new pg.Pool({
    connectionString: TEST_DATABASE_URL,
    max: 5,
    options: `-c search_path=${schema}`
  });
  await runMigrations(pool);

  const config = {
    NODE_ENV: 'test',
    PORT: 0,
    DATABASE_URL: TEST_DATABASE_URL,
    BRAND_ID: 'merfee',
    SESSION_SECRET: 's'.repeat(32),
    COMPUTE_SECRET: 'c'.repeat(32),
    GPU_MODE: 'fixtures',
    QUOTA_IMAGES: 1000,
    QUOTA_VIDEOS: 250
  };
  await ensureBrand(pool, config);

  const catalog = new LocalCatalog({ directory: makeCatalogDir() });
  const app = createApp({ config, pool, catalog, compute: new FixtureCompute() });
  const server = app.listen(0);
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;

  return {
    pool,
    app,
    config,
    catalog,
    base,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await pool.end();
    }
  };
}

export async function post(base, pathname, body, headers = {}) {
  const response = await fetch(base + pathname, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

export async function get(base, pathname, headers = {}) {
  const response = await fetch(base + pathname, { headers });
  return { status: response.status, body: await response.json().catch(() => null) };
}

export async function createSession(base, externalCustomer = 'shopper-1') {
  const { body } = await post(base, '/v1/session', { external_customer: externalCustomer });
  return body.session_token;
}

export const jobBody = (overrides = {}) => ({
  body_key: 't/merfee/inputs/body.jpg',
  garments: [
    { source: 'catalog', external_id: '1' },
    { source: 'catalog', external_id: '2' }
  ],
  mode: 'image',
  consent: { version: '2026-12-01', accepted: true },
  ...overrides
});
