import { readEvents } from "@/lib/runs";
import type { RunEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Server-sent events: replays what happened so far, then streams live.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (ev: RunEvent) => controller.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {}
      };
      let snap: ReturnType<typeof readEvents>;
      try {
        snap = readEvents(id);
      } catch {
        controller.enqueue(enc.encode(`data: ${JSON.stringify({ type: "error", t: 0, message: "Unknown run" })}\n\n`));
        return close();
      }
      snap.events.forEach(send);
      const finished = snap.events.some((e) => e.type === "done" || e.type === "error");
      if (finished) return close();
      if (!snap.live) {
        send({ type: "error", t: 0, message: "This capture was interrupted (the server restarted). Start it again." });
        return close();
      }
      const onEv = (ev: RunEvent) => {
        send(ev);
        if (ev.type === "done" || ev.type === "error") {
          snap.live!.emitter.off("event", onEv);
          close();
        }
      };
      snap.live.emitter.on("event", onEv);
      const ping = setInterval(() => !closed && controller.enqueue(enc.encode(": ping\n\n")), 15000);
      req.signal.addEventListener("abort", () => {
        clearInterval(ping);
        snap.live?.emitter.off("event", onEv);
        close();
      });
    },
  });
  return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" } });
}
