import { bangkokMidnight, toDateStr } from "@/lib/date";
import { tenkoFetch } from "./auth";

// Fields used by the attendance views from GET /alf/api/report/fls.
type TenkoAlcoholRecord = {
  id: number;
  employee_code: string;
  checkin_at: string;
  alcohol: number;
  alc_state: number;
};

type TenkoReportPage = {
  current_page: number;
  last_page: number;
  data: TenkoAlcoholRecord[];
};

type ReportPage = { startDate: string; endDate: string; page: number };

const PAGE_TIMEOUT_MS = 20_000;
const PAGE_CONCURRENCY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;
const RANGE_DAYS = 7;

async function fetchPage({ startDate, endDate, page }: ReportPage, signal: AbortSignal): Promise<TenkoReportPage> {
  const url = `/alf/api/report/fls?page=${page}&startDate=${startDate}&endDate=${endDate}&per_page=100`;
  const response = await tenkoFetch(url, AbortSignal.any([signal, AbortSignal.timeout(PAGE_TIMEOUT_MS)]));
  if (!response.ok) throw new Error(`TENKO report request failed: HTTP ${response.status} (page ${page})`);

  const { data } = await response.json() as { data: TenkoReportPage };
  if (!Array.isArray(data?.data) || !Number.isInteger(data.last_page) || data.last_page < 1 || data.current_page !== page) {
    throw new Error(`TENKO returned an invalid report page (${page})`);
  }
  return data;
}

async function fetchPages(pages: ReportPage[], signal: AbortSignal) {
  const results = new Array<TenkoReportPage>(pages.length);
  let next = 0;

  async function worker() {
    while (next < pages.length) {
      const index = next++;
      results[index] = await fetchPage(pages[index], signal);
    }
  }

  await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY, pages.length) }, worker));
  return results;
}

// Shorter date windows keep TENKO's per-page latency down for full months.
// Each window is inclusive and starts the day after the previous one ends.
export async function fetchAlcoholReport(startDate: string, endDate: string): Promise<TenkoAlcoholRecord[]> {
  const end = +bangkokMidnight(endDate);
  const windows: ReportPage[] = [];
  for (let start = +bangkokMidnight(startDate); start <= end; start += RANGE_DAYS * DAY_MS) {
    windows.push({
      startDate: toDateStr(new Date(start)),
      endDate: toDateStr(new Date(Math.min(end, start + (RANGE_DAYS - 1) * DAY_MS))),
      page: 1,
    });
  }

  const controller = new AbortController();
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(50_000)]);
  try {
    const firstPages = await fetchPages(windows, signal);
    const remainingPages = firstPages.flatMap((first, index) =>
      Array.from({ length: first.last_page - 1 }, (_, offset) => ({ ...windows[index], page: offset + 2 })),
    );
    const rest = await fetchPages(remainingPages, signal);
    return [...firstPages, ...rest].flatMap(({ data }) => data);
  } finally {
    controller.abort();
  }
}
