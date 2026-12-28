// AI-generated (Claude)
// The compiler only looks at the iOS file for a screen, so that Android has the same header
// is held here, as for native-rows.test.ts.
import { expectTypeOf, it } from 'vitest';

it('has the same header on both platforms', () => {
  expectTypeOf<typeof import('./header-action.android')>().toEqualTypeOf<
    typeof import('./header-action')
  >();
});
