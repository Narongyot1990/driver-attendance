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

// Pulls every alcohol-check record for one calendar day, following
// pagination. One call = one day, matching how the sync job runs.
export async function fetchAlcoholReport(date: string): Promise<TenkoAlcoholRecord[]> {
  const all: TenkoAlcoholRecord[] = [];
  let page = 1;

  while (true) {
    const url = `/alf/api/report/fls?page=${page}&startDate=${date}&endDate=${date}&per_page=100`;
    const res = await tenkoFetch(url);
    if (!res.ok) {
      throw new Error(`TENKO report request failed: HTTP ${res.status}`);
    }

    const body = (await res.json()) as TenkoReportResponse;
    all.push(...body.data.data);

    if (body.data.current_page >= body.data.last_page) break;
    page++;
  }

  return all;
}
