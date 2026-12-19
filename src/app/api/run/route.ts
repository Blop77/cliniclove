// POST /api/run  { nctId?, paper?, pastedOutcomes? }  ->  NDJSON stream of trace events.
import { runPipeline, type RunInput, type TraceEvent } from "@/lib/pipeline";
import { getModel } from "@/lib/model";
import { guard } from "@/lib/guard";

export const maxDuration = 300; // seconds; a full run takes 1-3 minutes on a hosted model

export async function POST(req: Request) {
  const blocked = guard(req, "run");
  if (blocked) return blocked;
  let input: RunInput;
  try {
    const body = (await req.json()) as RunInput;
    input = {
      nctId: body.nctId?.toString().slice(0, 40),
      paper: body.paper?.toString().slice(0, 200),
      pastedOutcomes: body.pastedOutcomes?.toString().slice(0, 20000),
    };
  } catch {
    return Response.json({ error: "Send JSON: { nctId, paper, pastedOutcomes }" }, { status: 400 });
  }
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: TraceEvent) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try {
        await runPipeline(input, getModel(), emit);
      } catch (e) {
        emit({ type: "error", message: (e as Error).message });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" } });
}
