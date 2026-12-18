// Registry reader tool: fetches a trial's current record from the public
// ClinicalTrials.gov API v2 and normalises its registered outcomes.
//
// Limitation: API v2 serves only the current version. Version history is not
// available through a public API, so we flag records that were last updated
// after the study started (outcomes may have been edited after the fact).

const API = "https://clinicaltrials.gov/api/v2/studies";
const UA = "cliniclove/0.1 (research tool)";

export type OutcomeKind = "primary" | "secondary" | "other";

export interface RegisteredOutcome {
  id: string; // e.g. "P1", "S3"
  kind: OutcomeKind;
  measure: string;
  description?: string;
  timeFrame?: string;
}

export interface RegistryRecord {
  nctId: string;
  title: string;
  officialTitle?: string;
  startDate?: string;
  firstPosted?: string;
  lastUpdatePosted?: string;
  outcomes: RegisteredOutcome[];
  references: { pmid: string; type: string; citation: string }[]; // publications linked in the record
  warnings: string[];
  sourceUrl: string;
}

export class RegistryError extends Error {
  constructor(message: string, public readonly status?: number) {
    super(message);
  }
}

const NCT_RE = /^NCT\d{8}$/;

export function normaliseNctId(input: string): string {
  const m = input.toUpperCase().match(/NCT\d{8}/);
  if (!m || !NCT_RE.test(m[0])) throw new RegistryError(`Not a ClinicalTrials.gov ID: ${input}`);
  return m[0];
}

interface RawOutcome {
  measure?: string;
  description?: string;
  timeFrame?: string;
}

// Minimal shape of the API v2 fields we read.
interface RawStudy {
  protocolSection?: {
    identificationModule?: { nctId?: string; briefTitle?: string; officialTitle?: string };
    statusModule?: {
      startDateStruct?: { date?: string };
      studyFirstPostDateStruct?: { date?: string };
      lastUpdatePostDateStruct?: { date?: string };
    };
    outcomesModule?: {
      primaryOutcomes?: RawOutcome[];
      secondaryOutcomes?: RawOutcome[];
      otherOutcomes?: RawOutcome[];
    };
    referencesModule?: { references?: { pmid?: string; type?: string; citation?: string }[] };
  };
}

export function parseStudy(raw: RawStudy, nctId: string): RegistryRecord {
  const p = raw.protocolSection ?? {};
  const status = p.statusModule ?? {};
  const om = p.outcomesModule ?? {};
  const outcomes: RegisteredOutcome[] = [];
  const add = (list: RawOutcome[] | undefined, kind: OutcomeKind, prefix: string) => {
    (list ?? []).forEach((o, i) => {
      if (!o.measure?.trim()) return;
      outcomes.push({
        id: `${prefix}${i + 1}`,
        kind,
        measure: o.measure.trim(),
        description: o.description?.trim() || undefined,
        timeFrame: o.timeFrame?.trim() || undefined,
      });
    });
  };
  add(om.primaryOutcomes, "primary", "P");
  add(om.secondaryOutcomes, "secondary", "S");
  add(om.otherOutcomes, "other", "O");

  const warnings: string[] = [];
  const start = status.startDateStruct?.date;
  const last = status.lastUpdatePostDateStruct?.date;
  if (outcomes.length === 0) warnings.push("The registry record lists no outcomes.");
  if (start && last && last > start) {
    warnings.push(
      `The record was last updated on ${last}, after the study start (${start}). ` +
        "This is the current version: outcomes may differ from those registered before the trial began.",
    );
  }

  return {
    nctId: p.identificationModule?.nctId ?? nctId,
    title: p.identificationModule?.briefTitle ?? "",
    officialTitle: p.identificationModule?.officialTitle,
    startDate: start,
    firstPosted: status.studyFirstPostDateStruct?.date,
    lastUpdatePosted: last,
    outcomes,
    references: (p.referencesModule?.references ?? [])
      .filter((r) => r.pmid)
      .map((r) => ({ pmid: r.pmid!, type: r.type ?? "", citation: r.citation ?? "" })),
    warnings,
    sourceUrl: `https://clinicaltrials.gov/study/${nctId}`,
  };
}

export async function fetchRegistry(input: string, fetchImpl: typeof fetch = fetch): Promise<RegistryRecord> {
  const nctId = normaliseNctId(input);
  const fields = [
    "protocolSection.identificationModule",
    "protocolSection.statusModule",
    "protocolSection.outcomesModule",
    "protocolSection.referencesModule",
  ].join(",");
  const res = await fetchImpl(`${API}/${nctId}?fields=${fields}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (res.status === 404) throw new RegistryError(`${nctId} was not found on ClinicalTrials.gov`, 404);
  if (!res.ok) throw new RegistryError(`ClinicalTrials.gov returned HTTP ${res.status}`, res.status);
  return parseStudy((await res.json()) as RawStudy, nctId);
}
