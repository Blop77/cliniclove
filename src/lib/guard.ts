// Best-effort spending guard for the endpoints that call a paid model.
// Serverless instances do not share memory, so these limits are per instance;
// the firm limit is the monthly budget set on the model provider's project.

const hits = new Map<string, number[]>();
let day = "";
let dayCount = 0;

const LIMITS = {
  run: { perHour: Number(process.env.CLINICLOVE_RUNS_PER_HOUR ?? 6) },
  letter: { perHour: Number(process.env.CLINICLOVE_LETTERS_PER_HOUR ?? 20) },
};
const DAILY_CAP = Number(process.env.CLINICLOVE_DAILY_CAP ?? 300); // all paid calls, per instance

export function guard(req: Request, kind: keyof typeof LIMITS): Response | null {
  if (process.env.CLINICLOVE_LIVE === "off") {
    return Response.json({ error: "Live runs are paused right now. The recorded runs on the home page show the full pipeline." }, { status: 503 });
  }
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; dayCount = 0; }
  if (dayCount >= DAILY_CAP) return Response.json({ error: "Today's limit for live runs is used up. Please try again tomorrow, or watch a recorded run." }, { status: 429 });

  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const key = `${kind}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 3_600_000);
  if (recent.length >= LIMITS[kind].perHour) {
    return Response.json({ error: `You have reached the limit of ${LIMITS[kind].perHour} per hour. Please try again later.` }, { status: 429 });
  }
  recent.push(now);
  hits.set(key, recent);
  dayCount += 1;
  if (hits.size > 5000) hits.clear(); // keep memory bounded
  return null;
}
