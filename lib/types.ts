// The brand.json data model. Every captured fact is an Entry with provenance.

export type Source = "declared" | "observed" | "both";

export interface Evidence {
  page: string; // page URL
  where: string; // human-readable location, e.g. "button background", "Colors page · Primary blues"
  count?: number; // how often it was seen
  share?: number; // 0..1 share of screen area / text, when meaningful
}

export interface Entry<T> {
  id: string;
  value: T;
  role: string;
  label?: string;
  source: Source;
  confidence: number; // 0..1
  evidence: Evidence[];
}

export interface ColorValue {
  hex: string;
  share: number; // share of observed screen area (0 when declared only)
  name?: string; // declared name, e.g. "Hero blue"
  group?: string; // declared group, e.g. "Primary blues"
  family: string; // hue family: blue, orange, neutral …
  usage: { background: number; text: number; border: number; graphic: number };
  cssVars?: string[];
}

export interface FontFaceFile {
  file: string; // relative path inside the run folder
  weight: string;
  style: string;
}

export interface FontFamilyValue {
  family: string; // as named on the site / guideline
  cssFamily?: string; // family name we register locally for rendering
  weights: number[];
  files: FontFaceFile[];
  usage: string; // "headings", "body & UI" …
  share: number; // share of observed text
  foundry?: string;
}

export interface TextStyleValue {
  family: string;
  cssFamily?: string;
  size: number; // px
  weight: number;
  lineHeight: number | null; // px
  letterSpacing: number; // em
  transform: string;
  color?: string;
  sample: string;
}

export interface ScaleValue {
  sizes: number[];
  base: number;
  ratio: number;
  ratioName: string;
}

export interface ButtonValue {
  text: string;
  background: string | null;
  color: string;
  borderColor: string | null;
  borderWidth: number;
  radius: number;
  paddingX: number;
  paddingY: number;
  height: number;
  family: string;
  cssFamily?: string;
  size: number;
  weight: number;
  letterSpacing: number;
  transform: string;
  shadow: string | null;
}

export interface CardValue {
  background: string | null;
  borderColor: string | null;
  borderWidth: number;
  radius: number;
  shadow: string | null;
  padding: number;
  canvas: string; // the colour behind the card
}

export interface MotionValue {
  value: string; // "300ms" or "cubic-bezier(...)"
  ms?: number;
  name?: string;
}

export interface ImageValue {
  file: string; // relative path in run folder
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface LogoValue {
  svg?: string;
  file?: string;
  src: string;
  kind: "wordmark" | "mark" | "favicon";
  onDark?: boolean;
}

export interface QuoteValue {
  text: string;
  page: string;
}

export interface VoiceTrait {
  trait: string;
  description: string;
  quotes: QuoteValue[];
}

export interface ImageryValue {
  summary: string;
  attributes: string[];
}

export interface SignatureMove {
  title: string;
  description: string;
}

export interface Conflict {
  id: string;
  question: string;
  topic: "colour" | "type" | "logo" | "shape" | "other";
  declared?: string;
  observed?: string;
  related: string[]; // entry ids
  evidence: Evidence[];
}

export interface PageRecord {
  url: string;
  title: string;
  kind: "site" | "guideline";
  screenshot: string; // relative path
  thumb: string;
}

export interface Brand {
  meta: {
    id: string;
    name: string;
    url: string;
    guidelineUrl?: string;
    createdAt: string;
    durationMs: number;
    pages: PageRecord[];
    analysis: { by: "claude" | "heuristics"; model?: string; note?: string };
  };
  logos: Entry<LogoValue>[];
  colors: Entry<ColorValue>[];
  cssVariables: { name: string; value: string; page: string }[];
  typography: {
    families: Entry<FontFamilyValue>[];
    styles: Entry<TextStyleValue>[];
    scale: Entry<ScaleValue> | null;
  };
  shape: {
    radii: Entry<{ px: number; label: string }>[];
    shadows: Entry<string>[];
    spacing: Entry<{ px: number }>[];
    baseUnit: number | null;
  };
  motion: {
    durations: Entry<MotionValue>[];
    easings: Entry<MotionValue>[];
  };
  components: {
    buttons: Entry<ButtonValue>[];
    card: Entry<CardValue> | null;
  };
  assets: {
    favicon: string | null;
    images: Entry<ImageValue>[];
  };
  copy: {
    headlines: Entry<string>[];
    buttons: Entry<string>[];
    body: Entry<string>[];
  };
  voice: Entry<VoiceTrait>[];
  imagery: Entry<ImageryValue> | null;
  signatureMoves: Entry<SignatureMove>[];
  /** Usage rules the guideline site states in words ("Never stretch the logo"). */
  guidelineRules?: { text: string; page: string }[];
  conflicts: Conflict[];
}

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
