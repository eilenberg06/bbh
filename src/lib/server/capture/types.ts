// The capture's data model is the shared brand.json format (src/lib/brand-json.ts), plus the
// progress events a capture streams while it runs (src/lib/capture-events.ts, shared with the page).
export type * from '#lib/brand-json.ts';
export type * from '#lib/capture-events.ts';
