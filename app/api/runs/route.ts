import { NextResponse, after } from "next/server";
import { createRun, listRuns } from "@/lib/runs";
import { runBrand } from "@/lib/run";
import { pushRun, mirrorEvents, pullIndex } from "@/mcp/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The capture continues after the response (after()); on Vercel it must finish within this.
export const maxDuration = 300;

function normalise(u: unknown): string | undefined {
  if (typeof u !== "string" || !u.trim()) return undefined;
  let s = u.trim();
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  const url = new URL(s);
  if (!/^https?:$/.test(url.protocol)) throw new Error("Only http(s) URLs");
  return url.href;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const url = normalise(body.url);
    if (!url) return NextResponse.json({ error: "Enter a website URL" }, { status: 400 });
    const guidelineUrl = normalise(body.guidelineUrl);
    const id = createRun({ url, guidelineUrl });
    await pushRun(id, "input.json");
    // Runs after the response; progress via /events. On Vercel the function stays alive for it,
    // and the progress log is mirrored to Blob so /events served by another instance can follow.
    after(async () => {
      const stop = mirrorEvents(id);
      try {
        await runBrand(id, { url, guidelineUrl });
      } finally {
        await stop();
        await pushRun(id).catch((e) => console.error("saving run to Blob failed", e));
      }
    });
    return NextResponse.json({ id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid input" }, { status: 400 });
  }
}

export async function GET() {
  await pullIndex();
  return NextResponse.json(listRuns());
}
