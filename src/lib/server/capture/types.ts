// The capture's data model is the shared brand.json format (src/lib/brand-json.ts); this file adds
// only the progress events a capture streams while it runs.
export type * from '#lib/brand-json.ts';

// Streaming progress events
export type RunEvent =
  | { t: number; type: "step"; id: string; label: string; status: "active" | "done" | "skipped" }
  | {
      t: number;
      type: "finding";
      step: string;
      text: string;
      swatches?: string[];
      font?: { family: string; css?: string };
      image?: string;
    }
  | { t: number; type: "page"; url: string; title: string; kind: "site" | "guideline"; thumb: string }
  | { t: number; type: "done"; durationMs: number }
  | { t: number; type: "error"; message: string };

export interface RunInput {
  url: string;
  guidelineUrl?: string;
}
