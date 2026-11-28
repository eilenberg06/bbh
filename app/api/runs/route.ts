import { NextResponse } from "next/server";
import { createRun, listRuns } from "@/lib/runs";
import { runBrand } from "@/lib/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    void runBrand(id, { url, guidelineUrl }); // runs in the background; progress via /events
    return NextResponse.json({ id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Invalid input" }, { status: 400 });
  }
}

export async function GET() {
  return NextResponse.json(listRuns());
}
