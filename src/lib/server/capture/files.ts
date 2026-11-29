// Links to a capture's exported Claude Design files. The calling agent downloads them before it
// publishes, so they must work without a login, but the files include the brand's font files,
// which are usually licensed: every link is signed and expires after a day. The signature names
// the brand as well, so a link made for one brand opens nothing under another brand's address.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { MCP_KEY } from "$app/env/private";
import { currentBrand } from "../brands/context.ts";
import { brandUrl } from "../links.ts";

// With MCP_KEY the links survive a restart; without it they last as long as this server process.
const secret = () => MCP_KEY || fallbackSecret;
const fallbackSecret = randomBytes(32).toString("hex");
const DAY = 24 * 60 * 60;

// The brand's id, not its slug: the id never changes, so a link survives a new slug (the old one leads on).
const sign = (brand: string, id: string, rel: string, exp: number) =>
  createHmac("sha256", secret()).update(`capture-file\n${brand}\n${id}\n${rel}\n${exp}`).digest("base64url");

/** The signed address of a file of a capture of the current brand, under the brand's prefix. */
export function signedFileUrl(origin: string, id: string, rel: string): string {
  const exp = Math.floor(Date.now() / 1000) + DAY;
  const brand = currentBrand().brand.id;
  return `${brandUrl(origin, `/capture/files/${id}/${rel.split("/").map(encodeURIComponent).join("/")}`)}?exp=${exp}&sig=${sign(brand, id, rel, exp)}`;
}

/** Whether a link was signed by this server for this file of a capture of the current brand, and has not expired. */
export function verifyFileUrl(id: string, rel: string, exp: string | null, sig: string | null): boolean {
  const e = Number(exp);
  if (!sig || !Number.isFinite(e) || e < Date.now() / 1000) return false;
  const want = Buffer.from(sign(currentBrand().brand.id, id, rel, e));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
