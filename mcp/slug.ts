// Small naming helpers shared by the exporter.

/** Token / style name the Design System page accepts: ^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$ */
export function tokenName(s: string): string {
  const n = s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, "-")
    .replace(/^[^a-z0-9]+/, "")
    .replace(/-+$/, "")
    .slice(0, 64);
  return n || "token";
}

export const TOKEN_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

/** A JS global for the bundle namespace (also used as the index's `namespace`). */
export function namespaceOf(title: string): string {
  const words = title.normalize("NFKD").replace(/[^A-Za-z0-9 ]+/g, " ").trim().split(/\s+/).filter(Boolean);
  let ns = words.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  if (!ns || /^[0-9]/.test(ns)) ns = "Brand" + ns;
  return ns.slice(0, 48);
}

/** File name safe for `project/assets/<Group>/<file>` and asset-record keys. */
export function fileName(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^[-.]+|-+$/g, "")
      .slice(0, 80) || "file"
  );
}

/** Pick a name not in `taken`, adding -2, -3 … */
export function unique(base: string, taken: Set<string>): string {
  let n = base;
  let i = 2;
  while (taken.has(n)) n = `${base.slice(0, 60)}-${i++}`;
  taken.add(n);
  return n;
}
