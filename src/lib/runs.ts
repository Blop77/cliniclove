// Recorded runs on the 12 COMPare trials (written by scripts/record-replays.mts).
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import type { RunResult } from "./pipeline";

export interface RecordedRun {
  compareId: number;
  frozen?: { agree: number; total: number; commit: string }; // one-time scored test result for this trial
  registryId?: string;
  set: "tuning" | "test";
  modelId: string;
  commit: string;
  recordedAt: string;
  compareKey: { id: string; kind: string; verdict: string | null }[];
  result: RunResult;
}

export interface RunIndexItem {
  id: number; registryId?: string; set: string; title: string; journal?: string; published?: string;
  tally: RunResult["tally"];
}

const dir = path.join(process.cwd(), "public", "runs");

export function listRuns(): RunIndexItem[] {
  const f = path.join(dir, "index.json");
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : [];
}

export function getRun(id: string): RecordedRun | null {
  if (!/^\d+$/.test(id)) return null;
  const f = path.join(dir, `${id}.json`);
  return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
}
