"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import type { RunResult, TraceEvent } from "@/lib/pipeline";
import { Pipeline, StepDetail, stepStates } from "@/components/Pipeline";
import { Report } from "@/components/Report";

type StepEvent = Extract<TraceEvent, { type: "step" }>;

function LiveRun() {
  const q = useSearchParams();
  const [events, setEvents] = useState<StepEvent[]>([]);
  const [result, setResult] = useState<RunResult | null>(null);
  const [error, setError] = useState("");
  const [step, setStep] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const body = {
      nctId: q.get("nct") ?? undefined,
      paper: q.get("paper") ?? undefined,
      pastedOutcomes: q.get("pasted") ? sessionStorage.getItem("pastedOutcomes") ?? undefined : undefined,
    };
    const t0 = Date.now();
    const tick = setInterval(() => setElapsed(Math.round((Date.now() - t0) / 1000)), 1000);
    (async () => {
      try {
        const res = await fetch("/api/run", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
        if (!res.ok || !res.body) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`);
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split("\n");
          buf = lines.pop()!;
          for (const line of lines) {
            if (!line.trim()) continue;
            const e = JSON.parse(line) as TraceEvent;
            if (e.type === "step") setEvents((xs) => [...xs, e]);
            else if (e.type === "result") setResult(e.data);
            else if (e.type === "error") setError(e.message);
          }
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        clearInterval(tick);
      }
    })();
  }, [q]);

  if (result) {
    return <Report result={result} runKey={`live-${result.paper.pmcid}-${result.trial.nctId ?? ""}`} live meta={<span>live run</span>} />;
  }
  const states = stepStates(events);
  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs uppercase tracking-wider text-muted">Live run · {q.get("nct") ?? "pasted outcomes"} · {elapsed} s</p>
        <h1 className="font-serif text-3xl font-semibold mt-2">{error ? "The run stopped" : "The agents are working…"}</h1>
        <p className="text-sm text-muted mt-2">Each card lights up as its agent runs. Click a finished card to see what it produced.</p>
      </header>
      <p className="sr-only" aria-live="polite">
        {events.length ? `${events[events.length - 1].agent}: ${events[events.length - 1].status === "start" ? "working. " : ""}${events[events.length - 1].message}` : ""}
      </p>
      <Pipeline events={events} selected={step} onSelect={(a) => setStep(step === a ? null : a)} />
      {step && <StepDetail agent={step} state={states[step]} onClose={() => setStep(null)} />}
      {error && (
        <div className="rounded-xl p-4 text-sm" style={{ background: "var(--v-missing-bg)", color: "var(--v-missing)" }} role="alert">
          <p className="font-medium">{error}</p>
          <p className="mt-2">Try another trial, give the paper&apos;s PMCID, or <Link href="/trial/24" className="underline">watch a recorded run</Link>.</p>
        </div>
      )}
    </div>
  );
}

export default function RunPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <Suspense><LiveRun /></Suspense>
    </div>
  );
}
