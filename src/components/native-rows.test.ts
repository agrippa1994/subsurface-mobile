// AI-generated (Claude)
// A screen is written once, against native-rows. The compiler only looks at the iOS file for
// it, so that Android draws the same rows from the same props is held here - by `tsc`: there is
// nothing left of these types when the test runs.
import { expectTypeOf, it } from 'vitest';

it('has the same rows on both platforms', () => {
  expectTypeOf<typeof import('./native-rows.android')>().toEqualTypeOf<typeof import('./native-rows')>();
});
