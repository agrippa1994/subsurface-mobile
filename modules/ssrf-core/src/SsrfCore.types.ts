// AI-generated (Claude)
// Shared types for the ssrf-core module boundary, by subject in types/.
//
// The JSI boundary format is JSON: TypeScript sends a method name plus a JSON
// argument object and gets a JSON envelope back. The native module owns the
// in-memory divelog; nothing is cached here.
//
// Units are the core's own integer units - millimetres, millibar, millikelvin,
// millilitres, grams, seconds, permille, microdegrees. No conversion or
// formatting happens in the core, so the same numbers can be rendered metric or
// imperial. The key mapping is documented in modules/ssrf-core/API.md.
//
// Nothing here imports the native module, so the app's models and the Node tests use it too.

export * from './types/core';
export * from './types/dive';
export * from './types/profile';
export * from './types/statistics';
export * from './types/stats-chart';
export * from './types/planner';
export * from './types/logbook';
export * from './types/download';
export * from './types/history';
