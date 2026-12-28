// AI-generated (Claude)
import { expect, it } from 'vitest';

import { decodeEntities } from './html-entities';

it('decodes named and numeric entities', () => {
  expect(decodeEntities('&#916;N&#8322; &Delta; &lt;=')).toBe('ΔN₂ Δ <=');
  expect(decodeEntities('Samantha&#039;s Reef &amp; &quot;Liberator&quot;')).toBe(
    'Samantha\'s Reef & "Liberator"',
  );
});

it('leaves what is none', () => {
  expect(decodeEntities('Rock & Reef; &unknown; &constructor; &#99999999;')).toBe(
    'Rock & Reef; &unknown; &constructor; &#99999999;',
  );
  expect(decodeEntities('&amp;lt;')).toBe('&lt;');
});
