/**
 * Local catalogue for development: `v2/catalog/collection_merfee/` on disk.
 *
 * `list`/`get` are async so other providers can be I/O-bound; `match` is sync
 * because plan decisions are pure and run over an in-memory index.
 */

import fs from 'node:fs';
import path from 'node:path';

import { normaliseProduct } from './normalise.js';

function walkJson(directory) {
  const files = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walkJson(full));
    else if (entry.isFile() && entry.name.endsWith('.json')) files.push(full);
  }
  return files;
}

export class LocalCatalog {
  constructor({ directory, brandId = 'merfee' } = {}) {
    if (!directory) throw new Error('LocalCatalog needs a directory');
    this.directory = directory;
    this.brandId = brandId;
    this._products = null;
  }

  _load() {
    if (this._products) return this._products;
    const products = [];
    for (const file of walkJson(this.directory)) {
      try {
        const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
        const product = normaliseProduct(raw, { source: 'local' });
        if (product.externalId) products.push(product);
      } catch {
        // A malformed catalogue file is skipped, not fatal: one bad product
        // must not take the storefront down. The sync job reports counts.
      }
    }
    this._products = products;
    return products;
  }

  async list() {
    return this._load();
  }

  async get(externalId) {
    return this._load().find((product) => product.externalId === String(externalId)) ?? null;
  }

  /** Synchronous companion lookup used by the plan builder. */
  match({ missing, selected = [] } = {}) {
    const targets =
      missing === 'top'
        ? ['Shirt', 'T-Shirt', 'Overshirt']
        : ['Trousers', 'Skirt', 'Shorts'];
    const chosen = new Set(
      selected.map((item) => String(item.externalId ?? item.external_id ?? ''))
    );
    const formality = selected[0]?.formality;

    return this._load()
      .filter((product) => targets.includes(product.category) && !chosen.has(product.externalId))
      .map((product) => ({
        product,
        score:
          (product.formality === formality ? 2 : 0) +
          (product.pattern === 'solid' ? 1 : 0) +
          (product.color ? 1 : 0)
      }))
      .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name))
      .slice(0, 4)
      .map((entry) => entry.product);
  }
}
