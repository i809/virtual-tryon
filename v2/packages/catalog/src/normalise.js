/**
 * Normalise a source catalogue document into the shape the pipeline consumes.
 *
 * Sources differ (local JSON, Shopify Admin, CSV feeds); everything downstream
 * sees only this object (STACK.md §4).
 */

const CATEGORY = Object.freeze({
  trousers: 'Trousers',
  shirt: 'Shirt',
  't-shirt': 'T-Shirt',
  tshirt: 'T-Shirt',
  overshirt: 'Overshirt',
  dress: 'Dress',
  jumpsuit: 'Jumpsuit',
  skirt: 'Skirt',
  shorts: 'Shorts',
  jacket: 'Jacket',
  coat: 'Coat',
  blazer: 'Blazer'
});

const COLOURS = Object.freeze([
  'black', 'white', 'charcoal', 'grey', 'gray', 'beige', 'cream', 'brown',
  'navy', 'blue', 'purple', 'red', 'green', 'pink', 'yellow', 'orange'
]);

const PATTERNS = Object.freeze(['textured', 'striped', 'printed', 'embroidered']);

const FORMALITY = Object.freeze({
  't-shirt': 'casual',
  shorts: 'casual',
  trousers: 'smart',
  shirt: 'smart',
  overshirt: 'smart',
  dress: 'smart',
  jumpsuit: 'smart',
  jacket: 'formal',
  coat: 'formal',
  blazer: 'formal'
});

function titleCase(value) {
  return String(value)
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(' ');
}

export function normaliseProduct(raw, { source = 'local' } = {}) {
  const name = String(raw.name ?? '').trim();
  const lower = name.toLowerCase();
  const productType = String(raw.product_type ?? raw.productType ?? '').toLowerCase();
  const color = COLOURS.find((candidate) => lower.includes(candidate)) ?? null;
  const pattern = PATTERNS.find((candidate) => lower.includes(candidate)) ?? 'solid';

  return {
    externalId: String(raw.id ?? raw.externalId ?? raw.external_id ?? ''),
    name,
    productType,
    category: CATEGORY[productType] ?? titleCase(productType),
    color,
    pattern,
    formality: FORMALITY[productType] ?? 'smart',
    images: [raw.front_image, raw.back_image, raw.hero_image].filter(Boolean),
    flatImage: raw.flat_image ?? null,
    sizeChart: raw.size_chart ?? raw.sizeChart ?? {},
    variants: raw.variants ?? [],
    source
  };
}
