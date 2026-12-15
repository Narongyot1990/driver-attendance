import { tenkoFetch } from "./auth";

// Raw shape of one row from GET /alf/api/report/fls — kept loose on purpose
// (see AlcoholTest.raw in prisma/schema.prisma); only fields we actually
// use downstream are typed below.
export type TenkoAlcoholRecord = {
  id: number;
  employee_code: string;
  checkin_at: string;
  alcohol: number;
  alc_state: number;
  note_pass: number | null;
  compare_status: string | null;
  compare_score: string | number | null; // TENKO sends this as a numeric string, e.g. "94.6000"
  device_id: string | null;
  branch_id: number | null;
  [key: string]: unknown;
};

type TenkoReportResponse = {
  data: {
    current_page: number;
    last_page: number;
    data: TenkoAlcoholRecord[];
  };
};

const PAGE_TIMEOUT_MS = 20_000;
const PAGE_CONCURRENCY = 5;

async function fetchPage(startDate: string, endDate: string, page: number): Promise<TenkoReportResponse["data"]> {
  const url = `/alf/api/report/fls?page=${page}&startDate=${startDate}&endDate=${endDate}&per_page=100`;
  const res = await tenkoFetch(url, { signal: AbortSignal.timeout(PAGE_TIMEOUT_MS) });
  if (!res.ok) {
    throw new Error(`TENKO report request failed: HTTP ${res.status} (page ${page})`);
  }
  const body = (await res.json()) as TenkoReportResponse;
  return body.data;
}

// Pulls every alcohol-check record in [startDate, endDate] (inclusive,
// "YYYY-MM-DD") — TENKO accepts a wide range in one call, it's not limited
// to a single day. Page 1 tells us how many pages exist; the rest are
// fetched a few at a time in parallel instead of one-by-one, since a
// month can be 20+ pages and TENKO's own per-page latency adds up fast.
export async function fetchAlcoholReport(startDate: string, endDate: string = startDate): Promise<TenkoAlcoholRecord[]> {
  const first = await fetchPage(startDate, endDate, 1);
  const all = [...first.data];

  const remainingPages = [];
  for (let p = 2; p <= first.last_page; p++) remainingPages.push(p);

  for (let i = 0; i < remainingPages.length; i += PAGE_CONCURRENCY) {
    const batch = remainingPages.slice(i, i + PAGE_CONCURRENCY);
    const results = await Promise.all(batch.map((p) => fetchPage(startDate, endDate, p)));
    for (const r of results) all.push(...r.data);
  }

  return all;
}
