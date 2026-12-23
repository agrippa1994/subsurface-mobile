// AI-generated (Claude)
import { DiveMode, type DiveSummary } from '../../src/models';

export function summary(overrides: Partial<DiveSummary> & { id: number }): DiveSummary {
  return {
    number: 0,
    when: 0,
    durationSec: 0,
    maxDepthMm: 0,
    meanDepthMm: 0,
    waterTempMkelvin: 0,
    rating: 0,
    visibility: 0,
    siteUuid: 0,
    siteName: '',
    tripId: 0,
    tripLocation: '',
    buddy: '',
    diveguide: '',
    suit: '',
    tags: [],
    cylinderDescriptions: [],
    mediaCount: 0,
    weightDescriptions: [],
    divemode: DiveMode.OC,
    dcModel: '',
    planned: false,
    invalid: false,
    ...overrides,
  };
}
