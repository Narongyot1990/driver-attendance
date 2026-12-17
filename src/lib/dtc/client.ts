const DTC_API_BASE_URL = process.env.DTC_API_BASE_URL ?? "https://gps.dtc.co.th:8099";
const DTC_API_TOKEN_KEY = process.env.DTC_API_TOKEN_KEY;

async function dtcPost<T>(path: string, body: Record<string, unknown>, timeout = 120_000): Promise<T> {
  if (!DTC_API_TOKEN_KEY) throw new Error("DTC_API_TOKEN_KEY is not set");

  const res = await fetch(`${DTC_API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({ api_token_key: DTC_API_TOKEN_KEY, ...body }),
    // DTC's own latency varies a lot run to run, not just with request
    // size — 60s still wasn't enough for a single day at 51 drivers.
    // Generous on purpose: the retry/backoff in sync/dtc.ts handles
    // genuine failures, this just avoids aborting calls that were about
    // to succeed.
    signal: AbortSignal.timeout(timeout),
  });

  if (!res.ok) {
    throw new Error(`DTC ${path} failed: HTTP ${res.status} ${await res.text().catch(() => "")}`);
  }

  const data = (await res.json()) as { error: boolean; message: string; data: T };
  if (data.error) throw new Error(`DTC ${path} returned an error: ${data.message}`);
  return data.data;
}

export function getVehicleSnapshot() {
  return dtcPost<Record<string, unknown>[]>("/getRealtimeData", { gps_list: [] }, 45_000);
}

export function getDtcNoCardReport(gpsIds: string[], start: string, end: string) {
  return dtcPost<Record<string, unknown>[]>("/getDLTReport", {
    report_code: "04",
    gps_list: gpsIds,
    start_period: start,
    end_period: end,
  }, 45_000);
}

// Raw shape of one row from POST /getDriverTransactionReport — a single
// "card in the reader" session, keyed by driver (not by vehicle). See
// GpsDriverSession in prisma/schema.prisma for where this lands.
export type DtcDriverTransaction = {
  driver_card_id: string;
  driver_full_name_th: string;
  driver_full_name_en: string;
  driver_personalcard: string;
  gps_id: string;
  truck_name: string;
  truck_license: string;
  start_time: string;
  end_time: string;
};

// driverCardIds must be non-empty: DTC's own docs say `[]` means "every
// driver", but in practice the account used here returns 0 rows for an
// empty list — always pass the explicit card ids we know about.
export async function getDriverTransactionReport(
  driverCardIds: string[],
  startPeriod: string,
  endPeriod: string,
): Promise<DtcDriverTransaction[]> {
  if (driverCardIds.length === 0) return [];
  return dtcPost<DtcDriverTransaction[]>("/getDriverTransactionReport", {
    driver_list: driverCardIds,
    start_period: startPeriod,
    end_period: endPeriod,
  });
}
