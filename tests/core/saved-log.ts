// AI-generated (Claude)
// A log as the file it is saved to.

import type { DiveLog } from '../../modules/ssrf-core/src/core/model';
import { saveDivesBuffer } from '../../modules/ssrf-core/src/core/save-xml';

export const savedLog = (log: DiveLog): string => saveDivesBuffer(log, false, false).join('');
