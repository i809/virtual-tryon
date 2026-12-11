import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { LocalCatalog, normaliseProduct } from '../src/index.js';

const products = [
  {
    id: 101,
    name: 'BLACK RELAXED TROUSERS',
    product_type: 'trousers',
    front_image: 'https://cdn.example/trousers.webp',
    size_chart: { M: { waist: 80 } },
    variants: [{ size: 'M', available: true }]
  },
  {
    id: 102,
    name: 'WHITE COTTON SHIRT',
    product_type: 'shirt',
    front_image: 'https://cdn.example/shirt.webp'
  },
  {
    id: 103,
    name: 'PURPLE TEXTURED OVERSHIRT',
    product_type: 'overshirt',
    front_image: 'https://cdn.example/overshirt.webp'
  }
];

function makeCatalogDir() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'catalog-'));
  for (const product of products) {
    const folder = path.join(directory, product.product_type);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, `${product.id}.json`), JSON.stringify(product));
  }
  fs.writeFileSync(path.join(directory, 'broken.json'), '{ not json');
  return directory;
}

test('normalises a source document', () => {
  const product = normaliseProduct(products[0]);
  assert.equal(product.externalId, '101');
  assert.equal(product.category, 'Trousers');
  assert.equal(product.color, 'black');
  assert.equal(product.pattern, 'solid');
  assert.equal(product.formality, 'smart');
  assert.deepEqual(product.sizeChart, { M: { waist: 80 } });
});

test('loads the local tree and skips malformed files', async () => {
  const catalog = new LocalCatalog({ directory: makeCatalogDir() });
  const list = await catalog.list();
  assert.equal(list.length, 3);
  assert.equal((await catalog.get('102')).category, 'Shirt');
  assert.equal(await catalog.get('missing'), null);
});

test('match suggests the missing half and excludes selected products', () => {
  const catalog = new LocalCatalog({ directory: makeCatalogDir() });
  const suggestions = catalog.match({ missing: 'top', selected: [{ externalId: '101' }] });
  assert.ok(suggestions.length > 0);
  assert.ok(suggestions.every((item) => item.category !== 'Trousers'));
});
