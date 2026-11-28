// Usage: npx tsx scripts/capture.ts <url> [guidelineUrl]
import { createRun, readEvents } from "../lib/runs";
import { runBrand } from "../lib/run";
(async () => {
  const [url, guidelineUrl] = process.argv.slice(2);
  const id = createRun({ url, guidelineUrl });
  const { live } = readEvents(id);
  live?.emitter.on("event", (e) => {
    if (e.type === "step") console.log(`[${(e.t / 1000).toFixed(1)}s] ${e.status === "done" ? "✓" : e.status === "skipped" ? "–" : "→"} ${e.label}`);
    else if (e.type === "finding") console.log(`         ${e.text}`);
    else if (e.type === "error") console.log("ERROR", e.message);
    else if (e.type === "done") console.log(`done in ${(e.durationMs / 1000).toFixed(1)}s → data/runs/${id}/brand.json`);
  });
  await runBrand(id, { url, guidelineUrl });
})();
