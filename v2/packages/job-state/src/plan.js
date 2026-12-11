/**
 * Plan builder (PIPELINE.md §4). Pure logic: no GPU, no database, no network.
 *
 * Locked rules:
 *  - a reference look replaces every visible garment category; never mix
 *  - a one-piece garment (dress, jumpsuit) is a single pass, no companion
 *  - top + bottom is a multi-garment plan: bottoms, then top, then outer layer
 *  - a flat shirt or trousers alone needs a companion from the catalogue
 */

const LAYER = Object.freeze({
  dress: 'one_piece',
  jumpsuit: 'one_piece',
  skirt: 'bottom',
  trousers: 'bottom',
  jeans: 'bottom',
  shorts: 'bottom',
  shirt: 'top',
  't-shirt': 'top',
  tshirt: 'top',
  blouse: 'top',
  top: 'top',
  overshirt: 'outer',
  jacket: 'outer',
  coat: 'outer',
  blazer: 'outer'
});

const LAYER_ORDER = Object.freeze({ bottom: 1, one_piece: 1, top: 2, outer: 3 });
const COMPANION_CATEGORY = Object.freeze({ top: 'bottom', outer: 'bottom', bottom: 'top' });

export function layerOf(garment) {
  const key = String(garment?.productType ?? garment?.category ?? '').toLowerCase();
  return LAYER[key] ?? 'unknown';
}

function classify(garment) {
  return { ...garment, layer: layerOf(garment) };
}

function orderedPasses(garments) {
  return [...garments]
    .sort((a, b) => (LAYER_ORDER[a.layer] ?? 9) - (LAYER_ORDER[b.layer] ?? 9))
    .map((garment, index) => ({
      pass: index + 1,
      category: garment.category,
      layer: garment.layer
    }));
}

function companionSuggestions(catalog, selected, missing) {
  if (!catalog || typeof catalog.match !== 'function') return [];
  return catalog.match({ missing, selected });
}

/**
 * @param {{
 *   garments?: Array<{ category: string, productType?: string, externalId?: string }>,
 *   reference?: null | { look: boolean, categories: string[] },
 *   catalog?: null | { match(q: object): Array<object> }
 * }} input
 */
export function decidePlan({ garments = [], reference = null, catalog = null } = {}) {
  if (!Array.isArray(garments) || garments.length === 0) {
    return { kind: 'invalid', reason: 'no_garments', garments: [], passes: [] };
  }

  // 1. A reference look wins over everything else.
  if (reference?.look) {
    const categories = Array.isArray(reference.categories) ? reference.categories : [];
    if (categories.length === 0) {
      return { kind: 'invalid', reason: 'reference_without_categories', garments: [], passes: [] };
    }
    const resolved = categories.map((category) => ({ category, layer: layerOf({ category }) }));
    return {
      kind: 'reference',
      reason: 'reference_look_overrides_selection',
      garments: resolved,
      passes: orderedPasses(resolved)
    };
  }

  const classified = garments.map(classify);
  if (classified.some((garment) => garment.layer === 'unknown')) {
    return {
      kind: 'invalid',
      reason: 'unsupported_category',
      garments: classified,
      passes: []
    };
  }

  // 2. One-piece: a single pass, but it must be selected alone.
  const onePiece = classified.filter((garment) => garment.layer === 'one_piece');
  if (onePiece.length > 0) {
    if (classified.length > 1) {
      return {
        kind: 'invalid',
        reason: 'one_piece_with_other_garments',
        garments: classified,
        passes: []
      };
    }
    return {
      kind: 'one_piece',
      garments: classified,
      passes: orderedPasses(classified)
    };
  }

  // 3. Top + bottom (an outer layer counts as torso coverage) is a full look.
  const hasBottom = classified.some((garment) => garment.layer === 'bottom');
  const hasTorso = classified.some(
    (garment) => garment.layer === 'top' || garment.layer === 'outer'
  );

  if (hasBottom && hasTorso) {
    return {
      kind: 'multi',
      garments: classified,
      passes: orderedPasses(classified)
    };
  }

  // 4. Half a look: ask for the other half from the catalogue.
  const missing = hasBottom ? 'top' : 'bottom';
  const suggestions = companionSuggestions(catalog, garments, missing);
  return {
    kind: 'needs_companion',
    missing,
    garments: classified,
    passes: [],
    suggestions,
    suggestionsFromCatalogue: suggestions.length > 0
  };
}
