import fs from "fs";
import path from "path";
import { readEvents, runDir } from "@/lib/runs";
import { blobEnabled, pullFile } from "@/mcp/store";
import type { RunEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const isEnd = (e: RunEvent) => e.type === "done" || e.type === "error";

// Server-sent events: replays what happened so far, then streams live.
// Same instance as the capture: follows its in-memory emitter. Another instance (serverless):
// follows the progress log the capture mirrors to Blob.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enc = new TextEncoder();
  let snap: ReturnType<typeof readEvents> | null = null;
  try {
    runDir(id);
    if (!readEvents(id).live) await pullFile(id, "events.jsonl", true);
    snap = readEvents(id);
  } catch {}
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (ev: RunEvent) => !closed && controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
      const timers: ReturnType<typeof setInterval>[] = [];
      const close = () => {
        if (closed) return;
        closed = true;
        timers.forEach(clearInterval);
        try {
          controller.close();
        } catch {}
      };
      req.signal.addEventListener("abort", close);
      if (!snap) {
        send({ type: "error", t: 0, message: "Unknown run" });
        return close();
      }
      snap.events.forEach(send);
      if (snap.events.some(isEnd)) return close();
      timers.push(setInterval(() => !closed && controller.enqueue(enc.encode(": ping\n\n")), 15000));

      if (snap.live) {
        const live = snap.live;
        const onEv = (ev: RunEvent) => {
          send(ev);
          if (isEnd(ev)) {
            live.emitter.off("event", onEv);
            close();
          }
        };
        live.emitter.on("event", onEv);
        req.signal.addEventListener("abort", () => live.emitter.off("event", onEv));
        return;
      }
      if (!blobEnabled()) {
        send({ type: "error", t: 0, message: "This capture was interrupted (the server restarted). Start it again." });
        return close();
      }
      // Follow the mirrored log. A log that stops growing for 2 minutes means the capture died.
      let seen = snap.events.length;
      let lastGrowth = Date.now();
      let polling = false;
      const f = path.join(runDir(id), "events.jsonl");
      timers.push(
        setInterval(async () => {
          if (closed || polling) return;
          polling = true;
          try {
            await pullFile(id, "events.jsonl", true);
            const lines = fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(Boolean) : [];
            if (lines.length > seen) lastGrowth = Date.now();
            for (const l of lines.slice(seen)) {
              const ev = JSON.parse(l) as RunEvent;
              send(ev);
              if (isEnd(ev)) return close();
            }
            seen = Math.max(seen, lines.length);
            if (Date.now() - lastGrowth > 120_000) {
              send({ type: "error", t: 0, message: "This capture stopped responding. Start it again." });
              close();
            }
          } catch {
          } finally {
            polling = false;
          }
        }, 1500),
      );
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
