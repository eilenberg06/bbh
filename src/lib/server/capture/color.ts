// Colour parsing and perceptual maths (OKLab / OKLCh).

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseColor(input: string): RGBA | null {
  const s = input.trim().toLowerCase();
  if (!s || s === "transparent" || s === "none") return null;
  let m = s.match(/^#([0-9a-f]{3,8})$/);
  if (m) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { r, g, b, a };
  }
  m = s.match(/^rgba?\(([^)]+)\)$/);
  if (m) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean);
    const num = (p: string, max: number) => (p.endsWith("%") ? (parseFloat(p) / 100) * max : parseFloat(p));
    const [r, g, b] = parts.slice(0, 3).map((p) => num(p, 255));
    const a = parts[3] !== undefined ? num(parts[3], 1) : 1;
    if ([r, g, b, a].some((v) => Number.isNaN(v))) return null;
    return { r, g, b, a };
  }
  // color(srgb r g b / a)
  m = s.match(/^color\(srgb\s+([^)]+)\)$/);
  if (m) {
    const parts = m[1].split(/[\s/]+/).filter(Boolean).map(parseFloat);
    return { r: parts[0] * 255, g: parts[1] * 255, b: parts[2] * 255, a: parts[3] ?? 1 };
  }
  m = s.match(/^okl(ch|ab)\(([^)]+)\)$/);
  if (m) {
    const parts = m[2].split(/[\s/]+/).filter(Boolean);
    let L = parts[0].endsWith("%") ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
    let A: number, B: number;
    if (m[1] === "ch") {
      const C = parseFloat(parts[1]);
      const H = (parseFloat(parts[2]) * Math.PI) / 180;
      A = C * Math.cos(H);
      B = C * Math.sin(H);
    } else {
      A = parseFloat(parts[1]);
      B = parseFloat(parts[2]);
    }
    if ([L, A, B].some((v) => Number.isNaN(v))) return null;
    L = Math.max(0, Math.min(1, L));
    const a = parts[3] ? (parts[3].endsWith("%") ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])) : 1;
    return { ...fromOklab(L, A, B), a };
  }
  m = s.match(/^hsla?\(([^)]+)\)$/);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    const h = parseFloat(p[0]) / 360, sat = parseFloat(p[1]) / 100, l = parseFloat(p[2]) / 100;
    const a = p[3] ? (p[3].endsWith("%") ? parseFloat(p[3]) / 100 : parseFloat(p[3])) : 1;
    const f = (n: number) => {
      const k = (n + h * 12) % 12;
      return l - sat * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    };
    return { r: f(0) * 255, g: f(8) * 255, b: f(4) * 255, a };
  }
  return null;
}

function fromOklab(L: number, A: number, B: number): { r: number; g: number; b: number } {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const enc = (v: number) => {
    v = Math.max(0, Math.min(1, v));
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  };
  return { r: enc(r), g: enc(g), b: enc(b) };
}

/** "37,37,37,1" (the in-page key format) -> RGBA */
export function fromKey(k: string): RGBA {
  const [r, g, b, a] = k.split(",").map(Number);
  return { r, g, b, a: a ?? 1 };
}

export function toHex({ r, g, b }: RGBA): string {
  const h = (v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

/** Composite a translucent colour over a background colour. */
export function flatten(c: RGBA, over: RGBA = { r: 255, g: 255, b: 255, a: 1 }): RGBA {
  return {
    r: c.r * c.a + over.r * (1 - c.a),
    g: c.g * c.a + over.g * (1 - c.a),
    b: c.b * c.a + over.b * (1 - c.a),
    a: 1,
  };
}

const lin = (v: number) => {
  v /= 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};

export function toOklab({ r, g, b }: RGBA): [number, number, number] {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function toOklch(c: RGBA): { L: number; C: number; H: number } {
  const [L, a, b] = toOklab(c);
  const C = Math.sqrt(a * a + b * b);
  let H = (Math.atan2(b, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return { L, C, H };
}

export function deltaE(a: RGBA, b: RGBA): number {
  const x = toOklab(a), y = toOklab(b);
  return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2);
}

export function hexDelta(a: string, b: string): number {
  const ca = parseColor(a), cb = parseColor(b);
  if (!ca || !cb) return 1;
  return deltaE(ca, cb);
}

export function isChromatic(c: RGBA): boolean {
  return toOklch(c).C >= 0.045;
}

/** Plain-language hue family. */
export function hueFamily(c: RGBA): string {
  const { L, C, H } = toOklch(c);
  if (C < 0.045) {
    if (L > 0.93) return "white";
    if (L < 0.3) return "black";
    if (L > 0.8) return "light neutral";
    return "grey";
  }
  if (H < 20 || H >= 350) return "pink";
  if (H < 45) return "red";
  if (H < 75) return L < 0.6 && C < 0.16 ? "brown" : "orange";
  if (H < 110) return "yellow";
  if (H < 165) return "green";
  if (H < 215) return "teal";
  if (H < 275) return "blue";
  if (H < 320) return "purple";
  return "pink";
}

export function luminance(c: RGBA): number {
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

export function isDark(hex: string): boolean {
  const c = parseColor(hex);
  return c ? luminance(c) < 0.3 : false;
}

export function contrastText(hex: string): string {
  return isDark(hex) ? "#FFFFFF" : "#111111";
}

export function plural(n: number, word: string): string {
  if (n === 1) return `1 ${word}`;
  const p = word.endsWith("y") && !/[aeiou]y$/.test(word) ? word.slice(0, -1) + "ies" : word.endsWith("ss") ? word + "es" : word.endsWith("s") ? word : word + "s";
  return `${n} ${p}`;
}
