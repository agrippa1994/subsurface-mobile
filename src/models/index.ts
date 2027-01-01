// AI-generated (Claude)
// Domain model of the app.
//
// The shapes themselves are declared once, at the module boundary
// (modules/ssrf-core/src/types), because those files are the normative
// description of the JSON the core emits - see modules/ssrf-core/API.md.
// Re-exporting them here rather than restating them keeps a single definition:
// a field renamed in the core breaks compilation instead of silently
// drifting from a hand-copied mirror.
//
// Everything crossing the boundary is in the core's raw integer units
// (mm, mbar, mkelvin, ml, g, s, permille, microdegrees). Conversion and
// formatting live in ./units, never in the core, so the same numbers render metric
// or imperial.

export * from '../../modules/ssrf-core/src/SsrfCore.types';

export * from './units';
