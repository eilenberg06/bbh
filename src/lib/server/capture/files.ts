// Links to a capture's exported Claude Design files. The calling agent downloads them before it
// publishes, so they must work without a login, but the files include the brand's font files,
// which are usually licensed: every link is signed and expires after a day.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { MCP_KEY } from "$app/env/private";

// With MCP_KEY the links survive a restart; without it they last as long as this server process.
const secret = () => MCP_KEY || fallbackSecret;
const fallbackSecret = randomBytes(32).toString("hex");
const DAY = 24 * 60 * 60;

const sign = (id: string, rel: string, exp: number) => createHmac("sha256", secret()).update(`${id}\n${rel}\n${exp}`).digest("base64url");

export function signedFileUrl(origin: string, id: string, rel: string): string {
  const exp = Math.floor(Date.now() / 1000) + DAY;
  return `${origin}/capture/files/${id}/${rel.split("/").map(encodeURIComponent).join("/")}?exp=${exp}&sig=${sign(id, rel, exp)}`;
}

export function verifyFileUrl(id: string, rel: string, exp: string | null, sig: string | null): boolean {
  const e = Number(exp);
  if (!sig || !Number.isFinite(e) || e < Date.now() / 1000) return false;
  const want = Buffer.from(sign(id, rel, e));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
