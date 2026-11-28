import fs from "fs";
import path from "path";
import { NextResponse } from "next/server";
import { runDir } from "@/lib/runs";
import { pullRun } from "@/mcp/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const f = path.join(runDir(id), "brand.json");
    await pullRun(id);
    if (!fs.existsSync(f)) return NextResponse.json({ error: "not ready" }, { status: 404 });
    return new NextResponse(fs.readFileSync(f), { headers: { "content-type": "application/json" } });
  } catch {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
}
