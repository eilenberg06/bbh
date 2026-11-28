"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function StartForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [guide, setGuide] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/runs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, guidelineUrl: guide }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Something went wrong");
      router.push(`/runs/${j.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-3">
      <Field label="Website" value={url} onChange={setUrl} placeholder="telli.com" autoFocus required />
      <Field label="Brand guidelines" hint="optional" value={guide} onChange={setGuide} placeholder="brand.telli.com" />
      <button
        type="submit"
        disabled={busy || !url.trim()}
        className="mt-2 h-11 w-full rounded-[10px] bg-ink text-white text-[14px] font-medium tracking-[-0.005em] transition-[background,opacity] duration-150 hover:bg-[#2a2a2a] disabled:opacity-40"
      >
        {busy ? "Starting…" : "Capture brand"}
      </button>
      {err && <p className="text-[13px] text-ink-2">{err}</p>}
      <p className="label pt-1">Takes about a minute. Reads the homepage, up to five inner pages, and every page of the guidelines.</p>
    </form>
  );
}

function Field(props: { label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; required?: boolean }) {
  return (
    <label className="block">
      <span className="flex justify-between mb-1.5 text-[12px] font-medium text-ink-2">
        {props.label}
        {props.hint && <span className="text-faint font-normal">{props.hint}</span>}
      </span>
      <input
        type="text"
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        autoFocus={props.autoFocus}
        required={props.required}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        placeholder={props.placeholder}
        className="h-11 w-full rounded-[10px] bg-tile px-3.5 text-[14px] text-ink placeholder:text-faint outline-none hairline focus:shadow-[inset_0_0_0_1px_#161616] transition-shadow duration-150"
      />
    </label>
  );
}
