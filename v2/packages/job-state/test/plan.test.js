import test from 'node:test';
import assert from 'node:assert/strict';
import { decidePlan } from '../src/plan.js';

const shirt = { category: 'Shirt', productType: 'shirt', externalId: 's1' };
const trousers = { category: 'Trousers', productType: 'trousers', externalId: 't1' };
const overshirt = { category: 'Overshirt', productType: 'overshirt', externalId: 'o1' };
const dress = { category: 'Dress', productType: 'dress', externalId: 'd1' };
const hat = { category: 'Hat', productType: 'hat', externalId: 'h1' };

const catalog = {
  match({ missing }) {
    return missing === 'bottom'
      ? [{ externalId: 't1', category: 'Trousers' }]
      : [{ externalId: 's1', category: 'Shirt' }];
  }
};

// The ten cases required by ROADMAP.md Phase 3.

test('1. single garment asks for the other half', () => {
  const plan = decidePlan({ garments: [shirt], catalog });
  assert.equal(plan.kind, 'needs_companion');
  assert.equal(plan.missing, 'bottom');
  assert.equal(plan.suggestions.length, 1);
});

test('2. two garments produce a multi-garment plan', () => {
  const plan = decidePlan({ garments: [shirt, trousers] });
  assert.equal(plan.kind, 'multi');
  assert.equal(plan.passes.length, 2);
});

test('3. a dress is a single pass with no companion', () => {
  const plan = decidePlan({ garments: [dress], catalog });
  assert.equal(plan.kind, 'one_piece');
  assert.equal(plan.passes.length, 1);
});

test('4. a reference look replaces the selected categories', () => {
  const plan = decidePlan({
    garments: [shirt],
    reference: { look: true, categories: ['Shirt', 'Trousers', 'Shoes'] }
  });
  assert.equal(plan.kind, 'reference');
  assert.equal(plan.reason, 'reference_look_overrides_selection');
  assert.deepEqual(plan.garments.map((g) => g.category), ['Shirt', 'Trousers', 'Shoes']);
});

test('5. a flat shirt without companion is prompted', () => {
  const plan = decidePlan({ garments: [shirt] });
  assert.equal(plan.kind, 'needs_companion');
  assert.equal(plan.missing, 'bottom');
  assert.deepEqual(plan.suggestions, []);
});

test('6. flat trousers without companion is prompted', () => {
  const plan = decidePlan({ garments: [trousers], catalog });
  assert.equal(plan.kind, 'needs_companion');
  assert.equal(plan.missing, 'top');
});

test('7. outer wear is applied last', () => {
  const plan = decidePlan({ garments: [overshirt, trousers, shirt] });
  assert.equal(plan.kind, 'multi');
  assert.deepEqual(plan.passes.map((p) => p.layer), ['bottom', 'top', 'outer']);
});

test('8. bottoms come before tops', () => {
  const plan = decidePlan({ garments: [shirt, trousers] });
  assert.deepEqual(plan.passes.map((p) => p.category), ['Trousers', 'Shirt']);
});

test('9. reference wins over an explicit product selection', () => {
  const withReference = decidePlan({
    garments: [dress],
    reference: { look: true, categories: ['Shirt', 'Trousers'] }
  });
  assert.equal(withReference.kind, 'reference');
  assert.deepEqual(withReference.garments.map((g) => g.category), ['Shirt', 'Trousers']);
});

test('10. an unknown category is rejected', () => {
  const plan = decidePlan({ garments: [hat] });
  assert.equal(plan.kind, 'invalid');
  assert.equal(plan.reason, 'unsupported_category');
});

test('a one-piece mixed with other garments is rejected', () => {
  const plan = decidePlan({ garments: [dress, shirt] });
  assert.equal(plan.kind, 'invalid');
  assert.equal(plan.reason, 'one_piece_with_other_garments');
});

test('an empty selection is rejected', () => {
  const plan = decidePlan({ garments: [] });
  assert.equal(plan.kind, 'invalid');
  assert.equal(plan.reason, 'no_garments');
});
