// What a capture of an existing brand streams while it runs (server and the /capture page).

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
