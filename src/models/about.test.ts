// AI-generated (Claude)
// Tests for the About section.
//
// The licence wording is checked because it is a GPL-2.0 obligation rather than
// a piece of copy: the app links the Subsurface core, so it has to name the
// licence and point at the source.

import { describe, expect, it } from 'vitest';

import { t } from '@/i18n';

import { aboutRows, type AboutInfo } from './about';

const INFO: AboutInfo = {
  appVersion: '1.0.0',
  buildNumber: '7',
  coreCommit: 'e6ebf3c5e',
  coreVersion: '6.0.5873',
  sourceUrl: 'https://github.com/agrippa1994/subsurface-mobile',
};

describe('aboutRows', () => {
  it('names the app build and the core it was built against', () => {
    expect(aboutRows(INFO)).toEqual([
      { label: 'Version', value: '1.0.0 (7)' },
      { label: 'Subsurface core', value: '6.0.5873' },
      { label: 'Core commit', value: 'e6ebf3c5e' },
    ]);
  });

  it('leaves out the build number when there is none, rather than showing ()', () => {
    expect(aboutRows({ ...INFO, buildNumber: '' })[0].value).toBe('1.0.0');
  });
});

describe('the notices', () => {
  it('names the licence and disclaims warranty', () => {
    expect(t('about.license')).toContain('GNU General Public License version 2');
    expect(t('about.license')).toContain('no warranty');
  });

  it('states that nothing is sent anywhere', () => {
    expect(t('about.privacy')).toContain('sends nothing anywhere');
    expect(t('about.privacy')).toContain('no analytics');
  });
});
