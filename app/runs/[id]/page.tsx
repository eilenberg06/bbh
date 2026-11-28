import fs from "fs";
import path from "path";
import { notFound } from "next/navigation";
import { runDir } from "@/lib/runs";
import type { Brand } from "@/lib/types";
import RunView from "@/components/RunView";

export const dynamic = "force-dynamic";

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let dir: string;
  try {
    dir = runDir(id);
  } catch {
    notFound();
  }
  if (!fs.existsSync(path.join(dir, "input.json"))) notFound();
  const input = JSON.parse(fs.readFileSync(path.join(dir, "input.json"), "utf8"));
  const f = path.join(dir, "brand.json");
  const brand: Brand | null = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
  return <RunView id={id} url={input.url} guidelineUrl={input.guidelineUrl} initialBrand={brand} />;
}
