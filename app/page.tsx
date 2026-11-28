import Link from "next/link";
import { listRuns } from "@/lib/runs";
import { pullIndex } from "@/mcp/store";
import StartForm from "@/components/StartForm";
import Mark from "@/components/Mark";

export const dynamic = "force-dynamic";

export default async function Home() {
  await pullIndex().catch(() => {});
  const runs = listRuns().filter((r) => r.done).slice(0, 6);
  return (
    <main className="min-h-screen flex flex-col">
      <header className="h-12 px-5 flex items-center justify-between">
        <Mark />
        <span className="label">Brand Onboarding</span>
      </header>
      <section className="flex-1 flex items-center justify-center px-5 pb-24">
        <div className="w-full max-w-[440px]">
          <h1 className="text-[28px] leading-[34px] tracking-[-0.02em] font-medium text-ink">Capture a brand from its website.</h1>
          <p className="mt-2 text-[14px] leading-[21px] text-ink-2">
            An agent reads the live site and its guidelines, measures colour, type, shape and motion, and lays the brand system out on one screen.
          </p>
          <StartForm />
          {runs.length > 0 && (
            <div className="mt-14">
              <div className="label mb-2">Recent</div>
              <ul className="divide-y divide-line border-y border-line">
                {runs.map((r) => (
                  <li key={r.id}>
                    <Link href={`/runs/${r.id}`} className="flex items-center justify-between py-2.5 text-[13px] hover:text-ink text-ink-2 group">
                      <span className="truncate">
                        <span className="text-ink">{r.name || host(r.url)}</span>
                        <span className="text-muted"> · {host(r.url)}</span>
                        {r.guidelineUrl && <span className="text-muted"> + guidelines</span>}
                      </span>
                      <span className="num text-faint group-hover:text-muted">{new Date(r.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}

const host = (u: string) => {
  try {
    return new URL(u).host.replace(/^www\./, "");
  } catch {
    return u;
  }
};

