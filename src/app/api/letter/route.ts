// POST /api/letter: redraft the letter from reviewed verdicts (writer agent only).
import { runWriter } from "@/agents/writer";
import { getModel } from "@/lib/model";
import { guard } from "@/lib/guard";

export const maxDuration = 60;

export async function POST(req: Request) {
  const blocked = guard(req, "letter");
  if (blocked) return blocked;
  try {
    const body = await req.json();
    if (JSON.stringify(body).length > 400_000) return Response.json({ error: "Request too large" }, { status: 413 });
    const out = await runWriter({
      title: String(body.title ?? ""), source: String(body.source ?? ""), paper: String(body.paper ?? ""),
      prespecified: body.prespecified, reported: body.reported, comparison: body.comparison,
    }, getModel());
    return Response.json(out);
  } catch (e) {
    return Response.json({ error: (e as Error).message }, { status: 500 });
  }
}
