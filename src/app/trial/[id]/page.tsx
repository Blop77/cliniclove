import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getRun, listRuns } from "@/lib/runs";
import { Report } from "@/components/Report";

export function generateStaticParams() {
  return listRuns().map((r) => ({ id: String(r.id) }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const run = getRun((await params).id);
  return { title: run ? `${run.result.paper.title} · ClinicLove` : "ClinicLove" };
}

export default async function TrialPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const run = getRun(id);
  if (!run) notFound();
  return (
    <div className="mx-auto max-w-6xl px-5 py-10">
      <Report
        result={run.result}
        runKey={`compare-${id}`}
        compareKey={run.compareKey}
        replay
        frozen={run.frozen}
        meta={<>
          <span>COMPare trial {id}</span>
          <span title={run.set === "test" ? "Held out: not looked at while ClinicLove was tuned" : "Used while tuning ClinicLove"}>{run.set === "test" ? "held-out test trial" : "tuning trial"}</span>
          <span>recorded {run.recordedAt.slice(0, 10)} · {run.modelId.replace(/^openai:/, "")} · commit {run.commit}</span>
        </>}
      />
    </div>
  );
}
