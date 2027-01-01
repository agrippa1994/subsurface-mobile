// AI-generated (Claude)
// Port of core/taxonomy.cpp: what is known of where a dive site is (country, state, ...).

import { type Taxonomy, TaxonomyCategory, type TaxonomyOrigin } from './model';

export function taxonomySetCategory(
  data: Taxonomy[],
  category: TaxonomyCategory,
  value: string,
  origin: TaxonomyOrigin,
): void {
  const index = data.findIndex((entry) => entry.category === category);
  data[index < 0 ? data.length : index] = { category, value, origin };
}
